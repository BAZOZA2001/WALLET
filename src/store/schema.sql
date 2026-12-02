CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY,
  email VARCHAR(320) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  password_hash TEXT NOT NULL,
  role VARCHAR(10) NOT NULL CHECK (role IN ('admin', 'customer')),
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS wallets (
  id UUID PRIMARY KEY,
  owner_id UUID NOT NULL REFERENCES users(id),
  balance BIGINT NOT NULL DEFAULT 0
    CHECK (balance >= 0 AND balance <= 9007199254740991),
  currency VARCHAR(3) NOT NULL
    CHECK (currency ~ '^[A-Z]{3}$'),
  created_at TIMESTAMPTZ NOT NULL
);

ALTER TABLE wallets
  ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES users(id);

CREATE UNIQUE INDEX IF NOT EXISTS wallets_one_per_owner_idx
  ON wallets (owner_id)
  WHERE owner_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS wallet_transactions (
  sequence_id BIGSERIAL PRIMARY KEY,
  id UUID NOT NULL UNIQUE,
  wallet_id UUID NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
  type VARCHAR(10) NOT NULL CHECK (type IN ('deposit', 'withdrawal')),
  amount BIGINT NOT NULL CHECK (amount > 0 AND amount <= 9007199254740991),
  balance_after BIGINT NOT NULL
    CHECK (balance_after >= 0 AND balance_after <= 9007199254740991),
  created_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS wallet_transactions_wallet_id_sequence_id_idx
  ON wallet_transactions (wallet_id, sequence_id);
