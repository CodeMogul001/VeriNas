CREATE TABLE IF NOT EXISTS users (
  address TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS auth_nonces (
  nonce TEXT PRIMARY KEY,
  address TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used BOOLEAN NOT NULL DEFAULT false
);

CREATE TYPE investigation_status AS ENUM
  ('awaiting_payment','payment_confirmed','queued','processing','completed','failed');
CREATE TYPE payment_status AS ENUM ('none','pending','verified','failed');

CREATE TABLE IF NOT EXISTS investigations (
  id UUID PRIMARY KEY,
  owner TEXT NOT NULL REFERENCES users(address),
  type TEXT NOT NULL,
  subject_address TEXT,
  subject_tx_hash TEXT,
  objective TEXT,
  max_depth INT NOT NULL DEFAULT 2,
  price_units NUMERIC(78,0) NOT NULL,          -- price locked at creation, in token base units
  status investigation_status NOT NULL DEFAULT 'awaiting_payment',
  payment_status payment_status NOT NULL DEFAULT 'none',
  payment_tx_hash TEXT UNIQUE,                  -- one tx can pay for only one investigation
  payment_failure TEXT,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  payment_verified_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS investigations_owner_idx ON investigations(owner, created_at DESC);
CREATE INDEX IF NOT EXISTS investigations_status_idx ON investigations(status);

CREATE TABLE IF NOT EXISTS reports (
  id UUID PRIMARY KEY,
  investigation_id UUID NOT NULL UNIQUE REFERENCES investigations(id),
  body JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_log (
  id BIGSERIAL PRIMARY KEY,
  at TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor TEXT,
  action TEXT NOT NULL,
  investigation_id UUID,
  detail JSONB
);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  count INT NOT NULL DEFAULT 1,
  PRIMARY KEY (key, window_start)
);
