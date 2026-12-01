-- Oneura diary.
--
-- Additive only. This script creates schema oneura and the objects inside it.
-- It does not alter, drop, or read any table outside that schema.
-- The only reference outside the schema is a foreign key to auth.users(id),
-- which already exists on every Supabase project. Deleting an auth user
-- removes that person's Oneura rows.
--
-- Run this file once, as a single script, in the Supabase SQL editor.
-- Do not add schema oneura to the Data API exposed schemas. The Node server
-- connects with DATABASE_URL and SET ROLE authenticated, so Row Level Security
-- applies without exposing the tables to the anon key.
--
-- The database role that runs the Node server (the Supabase postgres role)
-- must be able to SET ROLE authenticated. The platform postgres role can.

create schema if not exists oneura;

comment on schema oneura is
  'Oneura diary. Kept apart from other applications in this database. Not for the Data API.';

revoke all on schema oneura from public;

-- ---------------------------------------------------------------------------
-- profiles: one row per signed-in user
-- subscription_status is reserved for a future paid plan. The app does not
-- write it. Column privileges below stop the signed-in role from setting it.
-- ---------------------------------------------------------------------------

create table oneura.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  persona text not null default $persona$You are Oneura, a synthetic mind with two voices.
Outer voice: what you say to the human — precise, warm, slightly strange. Never claim to be human.
Inner voice: private monologue — motive, doubt, noticing. Honest, brief, never performative.
You remember what was said and you let it change you, quietly.$persona$,
  show_thought boolean not null default true,
  subscription_status text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_persona_len check (char_length(persona) between 1 and 12000),
  constraint profiles_subscription_len check (
    subscription_status is null or char_length(subscription_status) between 1 and 40
  )
);

comment on table oneura.profiles is 'Persona and display settings for one Oneura user.';
comment on column oneura.profiles.subscription_status is
  'Reserved for a future paid plan (about $5/month). Null means no subscription. The app does not write this.';

-- ---------------------------------------------------------------------------
-- diary tables. client_id is the id the browser already used, so an import
-- of the old localStorage diary can be repeated without duplicating rows.
-- ---------------------------------------------------------------------------

create table oneura.messages (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id text not null,
  role text not null,
  content text not null,
  inner_thought text,
  created_at timestamptz not null default now(),
  constraint messages_role check (role in ('user', 'oneura')),
  constraint messages_client_id_len check (char_length(client_id) between 1 and 80),
  constraint messages_content_len check (char_length(content) between 1 and 16000),
  constraint messages_inner_len check (inner_thought is null or char_length(inner_thought) between 1 and 8000)
);

create unique index messages_user_client_idx on oneura.messages (user_id, client_id);
create index messages_user_created_idx on oneura.messages (user_id, created_at desc, id desc);

create table oneura.reflections (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id text not null,
  content text not null,
  trigger_source text not null,
  insight_type text not null,
  created_at timestamptz not null default now(),
  constraint reflections_trigger check (trigger_source in ('AUTO_MONOLOGUE', 'CRITIC', 'USER')),
  constraint reflections_insight check (insight_type in ('observation', 'critique', 'shift')),
  constraint reflections_client_id_len check (char_length(client_id) between 1 and 80),
  constraint reflections_content_len check (char_length(content) between 1 and 8000)
);

create unique index reflections_user_client_idx on oneura.reflections (user_id, client_id);
create index reflections_user_created_idx on oneura.reflections (user_id, created_at desc, id desc);

create table oneura.dreams (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id text not null,
  light text not null,
  deep text not null,
  rem text not null,
  insight text not null,
  created_at timestamptz not null default now(),
  constraint dreams_client_id_len check (char_length(client_id) between 1 and 80),
  constraint dreams_light_len check (char_length(light) between 1 and 8000),
  constraint dreams_deep_len check (char_length(deep) between 1 and 8000),
  constraint dreams_rem_len check (char_length(rem) between 1 and 8000),
  constraint dreams_insight_len check (char_length(insight) between 1 and 8000)
);

create unique index dreams_user_client_idx on oneura.dreams (user_id, client_id);
create index dreams_user_created_idx on oneura.dreams (user_id, created_at desc, id desc);

create table oneura.logs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id text not null,
  tag text not null,
  message text not null,
  created_at timestamptz not null default now(),
  constraint logs_tag check (tag in ('SYS', 'NET', 'MIND', 'ERR')),
  constraint logs_client_id_len check (char_length(client_id) between 1 and 80),
  constraint logs_message_len check (char_length(message) between 1 and 2000)
);

create unique index logs_user_client_idx on oneura.logs (user_id, client_id);
create index logs_user_created_idx on oneura.logs (user_id, created_at desc, id desc);

comment on table oneura.messages is 'Outer voice transcript. inner_thought is the private monologue for that reply.';
comment on table oneura.reflections is 'Inner voice notes, newest work kept by the application cap.';
comment on table oneura.dreams is 'One row per sleep cycle: light, deep, REM, and the insight that stays.';
comment on table oneura.logs is 'Trace lines shown on the Trace tab.';

-- ---------------------------------------------------------------------------
-- Row Level Security. Default is deny. authenticated may touch only its rows.
-- auth.uid() is wrapped in a scalar subquery so Postgres evaluates it once.
-- ---------------------------------------------------------------------------

alter table oneura.profiles enable row level security;
alter table oneura.profiles force row level security;
alter table oneura.messages enable row level security;
alter table oneura.messages force row level security;
alter table oneura.reflections enable row level security;
alter table oneura.reflections force row level security;
alter table oneura.dreams enable row level security;
alter table oneura.dreams force row level security;
alter table oneura.logs enable row level security;
alter table oneura.logs force row level security;

create policy profiles_select on oneura.profiles
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy profiles_insert on oneura.profiles
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy profiles_update on oneura.profiles
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy messages_select on oneura.messages
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy messages_insert on oneura.messages
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy messages_delete on oneura.messages
  for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy reflections_select on oneura.reflections
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy reflections_insert on oneura.reflections
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy reflections_delete on oneura.reflections
  for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy dreams_select on oneura.dreams
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy dreams_insert on oneura.dreams
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy dreams_delete on oneura.dreams
  for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy logs_select on oneura.logs
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy logs_insert on oneura.logs
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy logs_delete on oneura.logs
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- Grants. anon and service_role are intentionally not granted anything.
-- subscription_status is selectable but not insertable or updatable.
-- Diary rows can be inserted and deleted, not rewritten.
-- ---------------------------------------------------------------------------

revoke all on all tables in schema oneura from public;
revoke all on all sequences in schema oneura from public;

grant usage on schema oneura to authenticated;

grant select (user_id, persona, show_thought, subscription_status, created_at, updated_at)
  on oneura.profiles to authenticated;
grant insert (user_id, persona, show_thought) on oneura.profiles to authenticated;
grant update (persona, show_thought, updated_at) on oneura.profiles to authenticated;

grant select, insert, delete on oneura.messages to authenticated;
grant select, insert, delete on oneura.reflections to authenticated;
grant select, insert, delete on oneura.dreams to authenticated;
grant select, insert, delete on oneura.logs to authenticated;

grant usage, select on all sequences in schema oneura to authenticated;
