-- Richer gift-profile fields for Find gifts from a saved person.
alter table people add column if not exists birthday text not null default '';
alter table people add column if not exists budget_range text not null default '';
alter table people add column if not exists dislikes text not null default '';
alter table people add column if not exists sizes text not null default '';
alter table people add column if not exists hobbies text not null default '';
