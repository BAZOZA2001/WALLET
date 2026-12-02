const fs = require('fs');
const path = require('path');

function toSafeInteger(value, field) {
  const number = Number(value);
  if (!Number.isSafeInteger(number)) {
    throw new Error(`Database ${field} is outside the supported integer range`);
  }
  return number;
}

function mapWallet(row) {
  return {
    id: row.id,
    balance: toSafeInteger(row.balance, 'wallet balance'),
    currency: row.currency,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function mapUser(row) {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function mapTransaction(row) {
  return {
    id: row.id,
    walletId: row.wallet_id,
    type: row.type,
    amount: toSafeInteger(row.amount, 'transaction amount'),
    balanceAfter: toSafeInteger(row.balance_after, 'transaction balance'),
    createdAt: new Date(row.created_at).toISOString(),
  };
}

const ACCOUNT_SELECT = `
  SELECT u.id AS user_id, u.email, u.name, u.role,
         u.created_at AS user_created_at,
         w.id AS wallet_id, w.balance, w.currency,
         w.created_at AS wallet_created_at
  FROM users u
  JOIN wallets w ON w.owner_id = u.id`;

function mapJoinedAccount(row) {
  return {
    user: {
      id: row.user_id,
      email: row.email,
      name: row.name,
      role: row.role,
      createdAt: new Date(row.user_created_at).toISOString(),
    },
    account: {
      id: row.wallet_id,
      balance: toSafeInteger(row.balance, 'wallet balance'),
      currency: row.currency,
      createdAt: new Date(row.wallet_created_at).toISOString(),
    },
  };
}

function createPostgresStore(pool) {
  return {
    async initialize() {
      const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
      await pool.query(schema);
    },

    async ensureAdmin(user) {
      const result = await pool.query(
        `INSERT INTO users (id, email, name, password_hash, role, created_at)
         VALUES ($1, $2, $3, $4, 'admin', $5)
         ON CONFLICT (email) DO UPDATE
           SET name = EXCLUDED.name,
               password_hash = EXCLUDED.password_hash,
               role = 'admin'
         RETURNING id, email, name, password_hash, role, created_at`,
        [user.id, user.email, user.name, user.passwordHash, user.createdAt],
      );
      return {
        ...mapUser(result.rows[0]),
        passwordHash: result.rows[0].password_hash,
      };
    },

    async createCustomerAccount(user, wallet) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `INSERT INTO users (id, email, name, password_hash, role, created_at)
           VALUES ($1, $2, $3, $4, 'customer', $5)`,
          [user.id, user.email, user.name, user.passwordHash, user.createdAt],
        );
        await client.query(
          `INSERT INTO wallets (id, owner_id, balance, currency, created_at)
           VALUES ($1, $2, $3, $4, $5)`,
          [wallet.id, user.id, wallet.balance, wallet.currency, wallet.createdAt],
        );
        await client.query('COMMIT');
        return {
          user: {
            id: user.id,
            email: user.email,
            name: user.name,
            role: 'customer',
            createdAt: user.createdAt,
          },
          account: {
            id: wallet.id,
            balance: wallet.balance,
            currency: wallet.currency,
            createdAt: wallet.createdAt,
          },
        };
      } catch (error) {
        try {
          await client.query('ROLLBACK');
        } catch (rollbackError) {
          throw new AggregateError(
            [error, rollbackError],
            'Account creation failed and could not be rolled back',
          );
        }
        throw error;
      } finally {
        client.release();
      }
    },

    async findUserByEmail(email) {
      const result = await pool.query(
        `SELECT id, email, name, password_hash, role, created_at
         FROM users WHERE email = $1`,
        [email],
      );
      if (!result.rows[0]) return null;
      const row = result.rows[0];
      return {
        ...mapUser(row),
        passwordHash: row.password_hash,
      };
    },

    async getAccountForUser(userId) {
      const result = await pool.query(
        `${ACCOUNT_SELECT} WHERE u.id = $1 AND u.role = 'customer'`,
        [userId],
      );
      return result.rows[0] ? mapJoinedAccount(result.rows[0]) : null;
    },

    async listCustomerAccounts() {
      const result = await pool.query(
        `${ACCOUNT_SELECT} WHERE u.role = 'customer' ORDER BY u.created_at`,
      );
      return result.rows.map(mapJoinedAccount);
    },

    async getWallet(id, ownerId) {
      const result = await pool.query(
        `SELECT id, balance, currency, created_at
         FROM wallets WHERE id = $1 AND owner_id = $2`,
        [id, ownerId],
      );
      return result.rows[0] ? mapWallet(result.rows[0]) : null;
    },

    async getWalletForOwner(ownerId) {
      const result = await pool.query(
        `SELECT id, balance, currency, created_at
         FROM wallets WHERE owner_id = $1`,
        [ownerId],
      );
      return result.rows[0] ? mapWallet(result.rows[0]) : null;
    },

    async withWalletTransaction(id, ownerId, update) {
      const client = await pool.connect();
      let transactionStarted = false;
      try {
        await client.query('BEGIN');
        transactionStarted = true;
        const selected = await client.query(
          `SELECT id, balance, currency, created_at
           FROM wallets WHERE id = $1 AND owner_id = $2 FOR UPDATE`,
          [id, ownerId],
        );
        if (!selected.rows[0]) {
          await client.query('ROLLBACK');
          transactionStarted = false;
          return null;
        }

        const wallet = mapWallet(selected.rows[0]);
        const { balance, transaction } = update(wallet);
        const updated = await client.query(
          `UPDATE wallets SET balance = $1 WHERE id = $2 AND owner_id = $3
           RETURNING id, balance, currency, created_at`,
          [balance, id, ownerId],
        );
        await client.query(
          `INSERT INTO wallet_transactions
             (id, wallet_id, type, amount, balance_after, created_at)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            transaction.id,
            transaction.walletId,
            transaction.type,
            transaction.amount,
            transaction.balanceAfter,
            transaction.createdAt,
          ],
        );
        await client.query('COMMIT');
        transactionStarted = false;
        return mapWallet(updated.rows[0]);
      } catch (error) {
        if (transactionStarted) {
          try {
            await client.query('ROLLBACK');
          } catch (rollbackError) {
            throw new AggregateError(
              [error, rollbackError],
              'Wallet transaction failed and could not be rolled back',
            );
          }
        }
        throw error;
      } finally {
        client.release();
      }
    },

    async getTransactions(id, ownerId) {
      const wallet = await pool.query(
        'SELECT 1 FROM wallets WHERE id = $1 AND owner_id = $2',
        [id, ownerId],
      );
      if (!wallet.rows[0]) return null;
      const result = await pool.query(
        `SELECT t.id, t.wallet_id, t.type, t.amount, t.balance_after, t.created_at
         FROM wallet_transactions t
         JOIN wallets w ON w.id = t.wallet_id
         WHERE t.wallet_id = $1 AND w.owner_id = $2
         ORDER BY t.sequence_id`,
        [id, ownerId],
      );
      return result.rows.map(mapTransaction);
    },

    async getTransactionsForOwner(ownerId) {
      const wallet = await pool.query(
        'SELECT 1 FROM wallets WHERE owner_id = $1',
        [ownerId],
      );
      if (!wallet.rows[0]) return null;
      const result = await pool.query(
        `SELECT t.id, t.wallet_id, t.type, t.amount, t.balance_after, t.created_at
         FROM wallet_transactions t
         JOIN wallets w ON w.id = t.wallet_id
         WHERE w.owner_id = $1
         ORDER BY t.sequence_id`,
        [ownerId],
      );
      return result.rows.map(mapTransaction);
    },
  };
}

module.exports = { createPostgresStore };
