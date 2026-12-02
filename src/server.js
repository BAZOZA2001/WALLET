require('dotenv').config();

const { Pool } = require('pg');
const { createApp } = require('./app');
const { createPostgresStore } = require('./store/postgresStore');
const { createAccountService } = require('./services/accountService');

const PORT = process.env.PORT || 3000;
const DATABASE_URL = process.env.DATABASE_URL;
const JWT_SECRET = process.env.JWT_SECRET;
const ADMIN_EMAIL = process.env.ADMIN_EMAIL;
const ADMIN_NAME = process.env.ADMIN_NAME || 'Wallet Admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

if (!DATABASE_URL) {
  throw new Error('DATABASE_URL must be set to connect to PostgreSQL');
}
if (!JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET must be set and at least 32 characters long');
}
if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
  throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD must be set to bootstrap the admin');
}

const pool = new Pool({ connectionString: DATABASE_URL });
const store = createPostgresStore(pool);
const accountService = createAccountService(store);

async function start() {
  await store.initialize();
  await accountService.initializeAdmin({
    email: ADMIN_EMAIL,
    name: ADMIN_NAME,
    password: ADMIN_PASSWORD,
  });
  const server = createApp(store, JWT_SECRET).listen(PORT, () => {
    console.log(`Wallet API running on http://localhost:${PORT}`);
  });

  const shutdown = async () => {
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

start().catch(async (error) => {
  console.error('Failed to start wallet API:', error);
  await pool.end();
  process.exitCode = 1;
});
