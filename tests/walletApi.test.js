const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { createApp } = require('../src/app');
const { createStore } = require('../src/store/memoryStore');

const JWT_SECRET = 'test-secret-that-is-long-enough-for-jwt-signing';
const ADMIN_ID = crypto.randomUUID();

let app;
let store;
let adminToken;

beforeEach(async () => {
  store = createStore();
  await store.ensureAdmin({
    id: ADMIN_ID,
    email: 'admin@example.com',
    name: 'Test Admin',
    passwordHash: 'not-used-by-token-tests',
    createdAt: new Date().toISOString(),
  });
  app = createApp(store, JWT_SECRET);
  adminToken = jwt.sign({ role: 'admin' }, JWT_SECRET, { subject: ADMIN_ID });
});

async function createCustomer(overrides = {}) {
  const response = await request(app)
    .post('/admin/accounts')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      email: `customer-${crypto.randomUUID()}@example.com`,
      name: 'Test Customer',
      password: 'customer-password-123',
      ...overrides,
    });
  expect(response.status).toBe(201);
  const token = jwt.sign(
    { role: 'customer' },
    JWT_SECRET,
    { subject: response.body.user.id },
  );
  return { ...response.body, token };
}

describe('admin accounts', () => {
  test('admin creates an account and user without exposing password data', async () => {
    const response = await request(app)
      .post('/admin/accounts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: 'new-customer@example.com',
        name: 'New Customer',
        password: 'customer-password-123',
      });

    expect(response.status).toBe(201);
    expect(response.body.user).toMatchObject({
      email: 'new-customer@example.com',
      name: 'New Customer',
      role: 'customer',
    });
    expect(response.body.account).toMatchObject({ balance: 0, currency: 'RWF' });
    expect(response.body.account.ownerId).toBeUndefined();
    expect(response.body.user.passwordHash).toBeUndefined();
  });

  test('only an admin can create or list customer accounts', async () => {
    const unauthenticated = await request(app).get('/admin/accounts');
    expect(unauthenticated.status).toBe(401);

    const customer = await createCustomer();
    const deniedCreate = await request(app)
      .post('/admin/accounts')
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ email: 'other@example.com', name: 'Other', password: 'long-password' });
    expect(deniedCreate.status).toBe(403);
    const deniedList = await request(app)
      .get('/admin/accounts')
      .set('Authorization', `Bearer ${customer.token}`);
    expect(deniedList.status).toBe(403);

    const list = await request(app)
      .get('/admin/accounts')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].user.email).toBe(customer.user.email);
    expect(JSON.stringify(list.body)).not.toContain('passwordHash');
  });

  test('rejects duplicate email addresses', async () => {
    await createCustomer({ email: 'duplicate@example.com' });
    const response = await request(app)
      .post('/admin/accounts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        email: 'duplicate@example.com',
        name: 'Duplicate',
        password: 'customer-password-123',
      });
    expect(response.status).toBe(409);
  });
});

describe('authentication and customer account', () => {
  test('customer can log in and view their own account', async () => {
    const customer = await createCustomer({
      email: 'login@example.com',
      password: 'customer-password-123',
    });
    const login = await request(app)
      .post('/auth/login')
      .send({ email: customer.user.email, password: 'customer-password-123' });

    expect(login.status).toBe(200);
    expect(login.body.token).toBeDefined();
    const mine = await request(app)
      .get('/accounts/me')
      .set('Authorization', `Bearer ${login.body.token}`);
    expect(mine.status).toBe(200);
    expect(mine.body.user.email).toBe(customer.user.email);
    expect(mine.body.account.id).toBe(customer.account.id);
  });

  test('rejects bad credentials and unauthenticated wallet access', async () => {
    const customer = await createCustomer();
    const login = await request(app)
      .post('/auth/login')
      .send({ email: customer.user.email, password: 'wrong-password' });
    expect(login.status).toBe(401);

    const wallet = await request(app).get(`/wallets/${customer.account.id}`);
    expect(wallet.status).toBe(401);
  });

  test('admin cannot read customer account through customer endpoints', async () => {
    const response = await request(app)
      .get('/accounts/me')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(response.status).toBe(403);
  });
});

describe('customer wallet endpoints', () => {
  test('customer can view, deposit, withdraw, and query transaction history', async () => {
    const customer = await createCustomer();
    const auth = { Authorization: `Bearer ${customer.token}` };

    const start = await request(app)
      .get(`/wallets/${customer.account.id}`)
      .set(auth);
    expect(start.status).toBe(200);
    expect(start.body.balance).toBe(0);

    const deposit = await request(app)
      .post(`/wallets/${customer.account.id}/deposit`)
      .set(auth)
      .send({ amount: 5000 });
    expect(deposit.status).toBe(200);
    expect(deposit.body.balance).toBe(5000);

    const withdraw = await request(app)
      .post(`/wallets/${customer.account.id}/withdraw`)
      .set(auth)
      .send({ amount: 2000 });
    expect(withdraw.status).toBe(200);
    expect(withdraw.body.balance).toBe(3000);

    const finalWallet = await request(app)
      .get(`/wallets/${customer.account.id}`)
      .set(auth);
    expect(finalWallet.body.balance).toBe(3000);

    const transactions = await request(app)
      .get(`/wallets/${customer.account.id}/transactions`)
      .set(auth);
    expect(transactions.status).toBe(200);
    expect(transactions.body.map((item) => item.type)).toEqual(['deposit', 'withdrawal']);

    const mine = await request(app)
      .get('/accounts/me/transactions')
      .set(auth);
    expect(mine.status).toBe(200);
    expect(mine.body).toHaveLength(2);
  });

  test('customer cannot access or transact on another customer account', async () => {
    const owner = await createCustomer();
    const other = await createCustomer();
    const auth = { Authorization: `Bearer ${other.token}` };

    const get = await request(app)
      .get(`/wallets/${owner.account.id}`)
      .set(auth);
    expect(get.status).toBe(404);

    const deposit = await request(app)
      .post(`/wallets/${owner.account.id}/deposit`)
      .set(auth)
      .send({ amount: 500 });
    expect(deposit.status).toBe(404);

    const history = await request(app)
      .get(`/wallets/${owner.account.id}/transactions`)
      .set(auth);
    expect(history.status).toBe(404);
  });

  test('admin cannot transact on behalf of a customer', async () => {
    const customer = await createCustomer();
    const response = await request(app)
      .post(`/wallets/${customer.account.id}/deposit`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ amount: 500 });
    expect(response.status).toBe(403);
  });

  test('rejects invalid amounts and overdrafts without changing history', async () => {
    const customer = await createCustomer();
    const auth = { Authorization: `Bearer ${customer.token}` };

    const badAmount = await request(app)
      .post(`/wallets/${customer.account.id}/deposit`)
      .set(auth)
      .send({ amount: -1 });
    expect(badAmount.status).toBe(400);

    const overdraft = await request(app)
      .post(`/wallets/${customer.account.id}/withdraw`)
      .set(auth)
      .send({ amount: 1 });
    expect(overdraft.status).toBe(422);

    const history = await request(app)
      .get('/accounts/me/transactions')
      .set(auth);
    expect(history.body).toHaveLength(0);
  });

  test('returns 400 for malformed JSON and JSON for unknown routes', async () => {
    const customer = await createCustomer();
    const malformed = await request(app)
      .post(`/wallets/${customer.account.id}/deposit`)
      .set('Authorization', `Bearer ${customer.token}`)
      .set('Content-Type', 'application/json')
      .send('{bad json');
    expect(malformed.status).toBe(400);
    expect(malformed.body).toEqual({ error: 'Invalid JSON body' });

    const unknown = await request(app).get('/nothing');
    expect(unknown.status).toBe(404);
  });
});
