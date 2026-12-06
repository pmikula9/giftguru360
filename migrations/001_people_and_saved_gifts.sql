create table if not exists people (
  id text primary key,
  owner_sub text not null,
  stage text not null default 'production',
  name text not null,
  relationship text not null default '',
  notes text not null default '',
  occasions text not null default '',
  interests text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists people_owner_stage_idx
  on people (owner_sub, stage);

create table if not exists saved_gifts (
  id text primary key,
  owner_sub text not null,
  stage text not null default 'production',
  person_id text not null references people (id) on delete cascade,
  title text not null,
  image_url text,
  buy_url text,
  price_approx double precision,
  notes text not null default '',
  store_name text,
  source_gift_id text,
  created_at timestamptz not null default now()
);

create index if not exists saved_gifts_person_idx
  on saved_gifts (person_id);

create index if not exists saved_gifts_owner_stage_idx
  on saved_gifts (owner_sub, stage);
