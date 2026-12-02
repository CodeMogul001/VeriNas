-- Operator-enabled free mode (VERINAS_FIXED_PRICE_USDT0=0). Set only by the server at creation time.
ALTER TYPE payment_status ADD VALUE IF NOT EXISTS 'waived';
