-- App-wide daily paid-API spend ledger (UTC day). Caps total Grok/shopping
-- spend for the whole app — not per visitor.

create table if not exists api_daily_spend (
  day_utc date primary key,
  spent_micros bigint not null default 0 check (spent_micros >= 0),
  reserved_micros bigint not null default 0 check (reserved_micros >= 0),
  updated_at timestamptz not null default now()
);
