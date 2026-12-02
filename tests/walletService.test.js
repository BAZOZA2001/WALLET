const { createStore } = require('../src/store/memoryStore');
const { createAccountService } = require('../src/services/accountService');
const { createWalletService } = require('../src/services/walletService');

let store;
let accounts;
let wallets;
let user;
let account;

beforeEach(async () => {
  store = createStore();
  accounts = createAccountService(store);
  wallets = createWalletService(store);
  const result = await accounts.createCustomerAccount({
    email: 'customer@example.com',
    name: 'Test Customer',
    password: 'customer-password-123',
  });
  user = result.user;
  account = result.account;
});

describe('accountService', () => {
  test('creates an account with zero balance and normalized email', async () => {
    expect(account.balance).toBe(0);
    expect(account.currency).toBe('RWF');
    expect(user.email).toBe('customer@example.com');
  });

  test('rejects invalid account details and duplicate emails', async () => {
    await expect(accounts.createCustomerAccount({
      email: 'not-an-email',
      name: 'Bad Email',
      password: 'customer-password-123',
    })).rejects.toThrow('valid email');

    await expect(accounts.createCustomerAccount({
      email: 'other@example.com',
      name: 'Short Password',
      password: 'short',
    })).rejects.toThrow('at least 8 characters');

    await expect(accounts.createCustomerAccount({
      email: 'customer@example.com',
      name: 'Duplicate',
      password: 'customer-password-123',
    })).rejects.toThrow('already exists');
  });

  test('customer can only get their own account', async () => {
    const mine = await accounts.getMyAccount(user.id);
    expect(mine.account.id).toBe(account.id);
    await expect(accounts.getMyAccount('unknown-user')).rejects.toThrow('Account not found');
  });
});

describe('walletService', () => {
  test('deposit increases balance and records a transaction', async () => {
    await wallets.deposit(account.id, 5000, user.id);
    expect((await wallets.getWallet(account.id, user.id)).balance).toBe(5000);
    const transactions = await wallets.getTransactions(account.id, user.id);
    expect(transactions).toHaveLength(1);
    expect(transactions[0]).toMatchObject({
      type: 'deposit',
      amount: 5000,
      balanceAfter: 5000,
    });
  });

  test('withdraw within balance decreases balance', async () => {
    await wallets.deposit(account.id, 5000, user.id);
    await wallets.withdraw(account.id, 2000, user.id);
    expect((await wallets.getWallet(account.id, user.id)).balance).toBe(3000);
  });

  test('withdraw more than balance is rejected', async () => {
    await wallets.deposit(account.id, 1000, user.id);
    await expect(wallets.withdraw(account.id, 1001, user.id))
      .rejects.toThrow('Insufficient funds');
  });

  test.each([0, -5, 1.5, '100', null, undefined, NaN])(
    'rejects invalid amount %p',
    async (bad) => {
      await expect(wallets.deposit(account.id, bad, user.id)).rejects.toThrow();
      await expect(wallets.withdraw(account.id, bad, user.id)).rejects.toThrow();
    },
  );

  test('failed operations leave balance and history unchanged', async () => {
    await wallets.deposit(account.id, 1000, user.id);

    await expect(wallets.withdraw(account.id, 5000, user.id)).rejects.toThrow();
    await expect(wallets.deposit(account.id, -1, user.id)).rejects.toThrow();
    await expect(wallets.withdraw(account.id, 0, user.id)).rejects.toThrow();

    expect((await wallets.getWallet(account.id, user.id)).balance).toBe(1000);
    expect(await wallets.getTransactions(account.id, user.id)).toHaveLength(1);
  });

  test('a customer cannot access another customer wallet', async () => {
    const other = await accounts.createCustomerAccount({
      email: 'other@example.com',
      name: 'Other Customer',
      password: 'customer-password-123',
    });
    await expect(wallets.getWallet(other.account.id, user.id))
      .rejects.toThrow('Wallet not found');
  });

  test('rejects invalid wallet IDs as not found', async () => {
    await expect(wallets.getWallet('nope', user.id)).rejects.toThrow('Wallet not found');
  });
});
