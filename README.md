# Mini Wallet API

A Node.js REST API with Express and PostgreSQL. An admin creates customer accounts; customers authenticate and can only view and transact on their own wallet.

## Setup

Requires Node.js 18+ and PostgreSQL.

1. Create the database and app user if you have not already:

   ```bash
   sudo -u postgres psql
   ```

   At the PostgreSQL prompt:

   ```sql
   CREATE ROLE wallet_app LOGIN;
   \password wallet_app
   CREATE DATABASE mini_wallet OWNER wallet_app;
   \q
   ```

2. In the project folder, install packages and create your local environment file:

   ```bash
   npm install
   cp .env.example .env
   ```

3. Edit `.env` and set `DATABASE_URL`, `PGPASSWORD`, `JWT_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`.
   Set `ADMIN_PASSWORD` to at least 12 characters. Generate a JWT secret, for example:

   ```bash
   openssl rand -hex 32
   ```

   Keep `.env` private; it is excluded from Git. `PGPASSWORD` lets you use your database password without placing it in the connection URL.

4. Start the server:

   ```bash
   npm start
   ```

The app creates the database tables and ensures the environment-configured admin exists. It listens at `http://localhost:3000` by default; set `PORT` to change this. On startup, the configured admin email, name, and password are upserted, so changing `ADMIN_PASSWORD` in `.env` resets the admin login on the next start.

## Roles and access

- **Admin:** logs in with the configured admin credentials; can create customer accounts and list all customer accounts. Admin tokens cannot access customer wallet operations.
- **Customer:** the admin creates the customer and initial password. The customer logs in, can view their account, transact only on their own wallet, and query their own transactions.
- One wallet account is created per customer. Passwords are stored as bcrypt hashes. Login returns a signed JWT that expires after one hour. Send it as `Authorization: Bearer <token>`.

## Endpoints

All request bodies below use JSON.

| Method | Endpoint | Access | Description |
|---|---|---|---|
| POST | `/auth/login` | Public | Log in with email and password; receive a JWT |
| POST | `/admin/accounts` | Admin | Create a customer login and wallet |
| GET | `/admin/accounts` | Admin | List customer accounts and balances |
| GET | `/accounts/me` | Customer | View your own account |
| GET | `/accounts/me/transactions` | Customer | View your own transaction history |
| GET | `/wallets/:id` | Owning customer | View your wallet balance |
| POST | `/wallets/:id/deposit` | Owning customer | Deposit money |
| POST | `/wallets/:id/withdraw` | Owning customer | Withdraw money |
| GET | `/wallets/:id/transactions` | Owning customer | View wallet transaction history |

### Example request bodies

Create a customer account as admin:

```json
{
  "email": "customer@example.com",
  "name": "Example Customer",
  "password": "customer-initial-password",
  "currency": "RWF"
}
```

Log in:

```json
{
  "email": "customer@example.com",
  "password": "customer-initial-password"
}
```

Deposit or withdraw:

```json
{ "amount": 5000 }
```

Amounts must be positive whole numbers. Successful account creation returns `201`; successful reads and transactions return `200`. Invalid input returns `400`, missing or inaccessible accounts return `404`, unauthenticated requests return `401`, role violations return `403`, duplicate email returns `409`, and insufficient funds returns `422`. Error responses use `{ "error": "message" }`.

## Postman walkthrough

Set `baseUrl` to `http://localhost:3000`.

1. **Log in as admin:** `POST {{baseUrl}}/auth/login`, body with the `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `.env`. Copy `token` from the response.
2. **Create customer:** `POST {{baseUrl}}/admin/accounts`, set header `Authorization: Bearer <admin-token>`, and send the create-account JSON above. Save `user.id` and `account.id` from the response. The response never includes the password hash.
3. **List accounts:** `GET {{baseUrl}}/admin/accounts` with the admin token. This shows customer identities and account balances. Trying a wallet deposit with the admin token should return `403`.
4. **Log in as customer:** `POST {{baseUrl}}/auth/login` with the customer's email and initial password. Copy the returned customer token.
5. **View own account:** `GET {{baseUrl}}/accounts/me` with `Authorization: Bearer <customer-token>`. The response contains the wallet ID.
6. **Deposit:** `POST {{baseUrl}}/wallets/{{accountId}}/deposit` with the customer token and `{ "amount": 5000 }`.
7. **Withdraw:** `POST {{baseUrl}}/wallets/{{accountId}}/withdraw` with the customer token and `{ "amount": 2000 }`.
8. **Verify:** `GET {{baseUrl}}/wallets/{{accountId}}` should show balance `3000`; `GET {{baseUrl}}/accounts/me/transactions` should show the deposit and withdrawal. A different customer's token should not be able to access this account.

For every protected request, add the header `Authorization: Bearer <token>`. For JSON POST requests, select **Body → raw → JSON** in Postman.

## Verify PostgreSQL records

Connect using the same database URL from `.env`:

```bash
psql "$DATABASE_URL"
```

Inspect the tables:

```text
\dt
```

See customers and wallets:

```sql
SELECT u.email, u.name, u.role, w.id AS wallet_id, w.balance, w.currency
FROM users u
JOIN wallets w ON w.owner_id = u.id;
```

See transaction history:

```sql
SELECT wallet_id, type, amount, balance_after, created_at
FROM wallet_transactions
ORDER BY sequence_id;
```

The schema is in `src/store/schema.sql`. Existing wallet rows created before customer accounts were added have no owner and are not accessible through the authenticated wallet endpoints.

## Tests

```bash
npm test
```

Automated tests cover login, admin/customer permissions, account ownership, wallet operations, and transactions. They use an isolated in-memory test store; the running API uses PostgreSQL.

## Project structure

```text
src/
  server.js              loads configuration and starts PostgreSQL-backed API
  app.js                 wires routes, controllers, services, and middleware
  routes/                URL -> controller
  controllers/           HTTP requests and responses
  services/              account, authentication, and wallet rules
  store/                 PostgreSQL adapter, schema, and test store
  middleware/            authentication and error handling
tests/
  walletApi.test.js      API and permission integration tests
  walletService.test.js  account and wallet service tests
```

## Important implementation choices

- Money is stored as integer amounts; RWF does not use a decimal fraction.
- The database stores a bcrypt hash, never the customer's original password.
- Customers are associated with one wallet through `wallets.owner_id`; queries and updates check that owner.
- Deposits and withdrawals use a PostgreSQL transaction and lock the wallet row with `SELECT ... FOR UPDATE`, keeping the balance and history consistent even if requests arrive concurrently.
