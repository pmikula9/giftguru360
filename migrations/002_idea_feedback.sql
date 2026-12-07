-- Thumbs up/down on gift ideas, remembered per saved person (and owner).
-- Stores reusable title/brand/category/angle signals because AI ideas are
-- invented fresh each search (ids alone are not enough).

create table if not exists idea_feedback (
  id text primary key,
  owner_sub text not null,
  stage text not null default 'production',
  person_id text not null references people (id) on delete cascade,
  title text not null,
  title_key text not null,
  brand text not null default '',
  category text not null default '',
  primary_angle text not null default '',
  why_snippet text not null default '',
  source_gift_id text,
  vote text not null check (vote in ('up', 'down')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idea_feedback_person_title_uidx
  on idea_feedback (owner_sub, stage, person_id, title_key);

create index if not exists idea_feedback_person_idx
  on idea_feedback (person_id);

create index if not exists idea_feedback_owner_stage_idx
  on idea_feedback (owner_sub, stage);
