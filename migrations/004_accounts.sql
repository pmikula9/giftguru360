-- App accounts (email + password) and server-side sessions.
-- Saved people keep using owner_sub + stage. New rows use the account id
-- and stage 'account', so one account cannot read another's profiles.

create table if not exists accounts (
  id text primary key,
  email text not null,
  password_hash text not null,
  name text not null default '',
  created_at timestamptz not null default now()
);

create unique index if not exists accounts_email_uidx on accounts (email);

create table if not exists sessions (
  token_hash text primary key,
  account_id text not null references accounts (id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists sessions_account_idx on sessions (account_id);
create index if not exists sessions_expires_idx on sessions (expires_at);
