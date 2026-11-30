# Mini Wallet API

A small REST API to create wallets, deposit, withdraw, and view transaction history.
Built with **Node.js + Express + PostgreSQL**.

## Setup

Requires Node.js 18+ and a running PostgreSQL server. Create the database once:

```bash
createdb mini_wallet
```

Set the connection string to match your local PostgreSQL username and password, then install and start:
```bash
export DATABASE_URL="postgresql://postgres:YOUR_PASSWORD@localhost:5432/mini_wallet"
npm install
npm start
```

The app creates the `wallets` and `wallet_transactions` tables automatically on startup. Set `PORT` to change the default API port (`3000`).

## Run the tests

```bash
npm test
```

The API and service tests use an isolated in-memory test store; the running server uses PostgreSQL.

## Endpoints

| Method | Endpoint                     | Description                     |
|--------|------------------------------|---------------------------------|
| POST   | `/wallets`                   | Create a wallet (optional `{ "currency": "RWF" }`) |
| GET    | `/wallets/:id`               | Wallet details and balance      |
| POST   | `/wallets/:id/deposit`       | Body: `{ "amount": 5000 }`      |
| POST   | `/wallets/:id/withdraw`      | Body: `{ "amount": 2000 }`      |
| GET    | `/wallets/:id/transactions`  | Transaction history             |

### Status codes
- `200` success, `201` wallet created
- `400` invalid input (amount not a positive whole number, bad JSON, bad currency)
- `404` wallet not found
- `422` insufficient funds

All errors look like: `{ "error": "message" }`. Stack traces are never returned.

### Quick try (curl)
```bash
curl -X POST localhost:3000/wallets
curl -X POST localhost:3000/wallets/<id>/deposit  -H "Content-Type: application/json" -d '{"amount":5000}'
curl -X POST localhost:3000/wallets/<id>/withdraw -H "Content-Type: application/json" -d '{"amount":2000}'
curl localhost:3000/wallets/<id>/transactions
```

## Live evaluator demo

Start the API in one terminal:
```bash
npm start
```

In a second terminal, create a wallet:
```bash
curl -i -X POST http://localhost:3000/wallets \
  -H "Content-Type: application/json" -d '{}'
```

Copy the `id` from the response and replace `<id>` below:
```bash
# Show wallet details and starting balance (0)
curl -i http://localhost:3000/wallets/<id>

# Deposit 5000
curl -i -X POST http://localhost:3000/wallets/<id>/deposit \
  -H "Content-Type: application/json" -d '{"amount":5000}'

# Withdraw 2000
curl -i -X POST http://localhost:3000/wallets/<id>/withdraw \
  -H "Content-Type: application/json" -d '{"amount":2000}'

# Show the final balance (3000)
curl -i http://localhost:3000/wallets/<id>

# Show the deposit and withdrawal entries
curl -i http://localhost:3000/wallets/<id>/transactions
```

The running API writes to PostgreSQL. To show the actual database records, open another terminal and run:
```bash
psql "$DATABASE_URL"
```

Then query the tables:
```sql
SELECT id, balance, currency, created_at FROM wallets;
SELECT id, wallet_id, type, amount, balance_after, created_at
FROM wallet_transactions
ORDER BY sequence_id;
```

The wallet row should show a balance of `3000`; the transaction table should show a `deposit` of `5000` and a `withdrawal` of `2000`. The schema is in `src/store/schema.sql`. The in-memory store is only used to isolate automated tests.

## Project structure

```
src/
  server.js              starts the server
  app.js                 wires everything together
  routes/                URL -> controller
  controllers/           HTTP in/out only
  services/              ALL business rules
  store/                 PostgreSQL adapter and SQL schema
  middleware/            consistent error handling
tests/
  walletService.test.js  unit tests
  walletApi.test.js      integration tests (Supertest)
```

## Design decisions

- **Money as integers (minor units).** Avoids floating-point bugs. Amounts must be whole numbers; RWF has no decimal part. Decimals like `10.5` are rejected.
- **Validate first, change data last.** In the service, every check happens before the balance or history is modified, so a failed request can never leave partial changes.
- **Layers.** Routes -> controllers -> service -> store. Business rules are only in the service, so they are easy to test and to explain.
- **Unique IDs** via `crypto.randomUUID()`.
- **Concurrency.** Deposits and withdrawals use a PostgreSQL transaction and lock the wallet row with `SELECT ... FOR UPDATE`, preventing concurrent withdrawals from overdrawing it.
- **Persistence.** Wallets and transaction history are stored in PostgreSQL and remain available after the server restarts.
