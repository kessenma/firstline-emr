-- Spike 001 tables, in their own schema so they never mix with the app's.
drop schema if exists pp cascade;
create schema pp;

create table pp.signin_links (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,          -- sha256 hex; the token itself is never stored
  patient_id uuid not null,
  chat_id text not null,                    -- the Telegram chat the link was sent to
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  revoked_at timestamptz
);
create index on pp.signin_links (patient_id) where used_at is null and revoked_at is null;

create table pp.sessions (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  patient_id uuid not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null,
  ended_at timestamptz
);
create index on pp.sessions (patient_id) where ended_at is null;

create table pp.pairings (
  id uuid primary key default gen_random_uuid(),
  code char(6) not null,
  browser_secret_hash text not null,
  user_agent text,
  status text not null default 'pending',   -- pending, claimed, approved, denied, done
  chat_id text,
  patient_id uuid,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
-- A code can be live only once at a time. (Expired rows keep their code until cleanup:
-- fine for a spike; the real table would sweep them or include expiry in the check.)
create unique index pairings_live_code on pp.pairings (code) where status in ('pending', 'claimed');

create table pp.bad_codes (
  chat_id text not null,
  at timestamptz not null default now()
);
