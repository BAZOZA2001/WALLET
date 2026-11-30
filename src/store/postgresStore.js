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

function createPostgresStore(pool) {
  return {
    async initialize() {
      const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
      await pool.query(schema);
    },

    async createWallet(wallet) {
      const result = await pool.query(
        `INSERT INTO wallets (id, balance, currency, created_at)
         VALUES ($1, $2, $3, $4)
         RETURNING id, balance, currency, created_at`,
        [wallet.id, wallet.balance, wallet.currency, wallet.createdAt],
      );
      return mapWallet(result.rows[0]);
    },

    async getWallet(id) {
      const result = await pool.query(
        'SELECT id, balance, currency, created_at FROM wallets WHERE id = $1',
        [id],
      );
      return result.rows[0] ? mapWallet(result.rows[0]) : null;
    },

    async withWalletTransaction(id, update) {
      const client = await pool.connect();
      let transactionStarted = false;
      try {
        await client.query('BEGIN');
        transactionStarted = true;
        const selected = await client.query(
          `SELECT id, balance, currency, created_at
           FROM wallets WHERE id = $1 FOR UPDATE`,
          [id],
        );
        if (!selected.rows[0]) {
          await client.query('ROLLBACK');
          transactionStarted = false;
          return null;
        }

        const wallet = mapWallet(selected.rows[0]);
        const { balance, transaction } = update(wallet);
        const updated = await client.query(
          `UPDATE wallets SET balance = $1 WHERE id = $2
           RETURNING id, balance, currency, created_at`,
          [balance, id],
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

    async getTransactions(id) {
      const result = await pool.query(
        `SELECT id, wallet_id, type, amount, balance_after, created_at
         FROM wallet_transactions WHERE wallet_id = $1 ORDER BY sequence_id`,
        [id],
      );
      return result.rows.map(mapTransaction);
    },
  };
}

module.exports = { createPostgresStore };
