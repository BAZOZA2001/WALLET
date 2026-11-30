const { Pool } = require('pg');
const { createApp } = require('./app');
const { createPostgresStore } = require('./store/postgresStore');

const PORT = process.env.PORT || 3000;
const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
  throw new Error('DATABASE_URL must be set to connect to PostgreSQL');
}

const pool = new Pool({ connectionString: DATABASE_URL });
const store = createPostgresStore(pool);

async function start() {
  await store.initialize();
  const server = createApp(store).listen(PORT, () => {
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
