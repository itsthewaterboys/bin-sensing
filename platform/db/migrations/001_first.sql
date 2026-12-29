-- The server is the only thing that reads or writes this database.
-- Row level security is on with no policies, so a public key could read nothing.

create table haulers (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  stop_weight_lb float8 not null check (stop_weight_lb > 0)
);

create table buildings (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Za-z0-9-]{1,12}$'),
  city text not null,
  area text not null,
  homes int not null check (homes > 0),
  timezone text not null,
  made_up boolean not null,
  hauler_id uuid references haulers,
  created_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  delete_after timestamptz
);

create table consents (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references buildings on delete cascade,
  granted_on date not null,
  ended_on date,
  share_city boolean not null default false,
  share_nano boolean not null default false,
  note text not null default ''
);
create unique index one_open_consent on consents (building_id) where ended_on is null;

create table people (
  id uuid primary key default gen_random_uuid(),
  sign_in text not null unique check (sign_in ~ '^[a-z0-9-]{2,32}$'),
  label text not null,
  role text not null check (role in ('operator', 'staff', 'hauler')),
  hauler_id uuid references haulers,
  password_hash text,
  invite_hash text unique,
  invite_until timestamptz,
  demo boolean not null default false,
  off_at timestamptz,
  check ((role = 'hauler') = (hauler_id is not null))
);
create table person_buildings (
  person_id uuid not null references people on delete cascade,
  building_id uuid not null references buildings on delete cascade,
  primary key (person_id, building_id)
);
create table sessions (
  token_hash text primary key,
  person_id uuid not null references people on delete cascade,
  expires_at timestamptz not null
);
create table sign_in_tries (key text not null, at timestamptz not null default now());
create index on sign_in_tries (key, at);

create table devices (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references buildings on delete cascade,
  name text not null,
  type text not null check (type in ('camera', 'button', 'scale', 'package_log')),
  place text check (place in ('bin', 'chute')),
  simulated boolean not null,
  key_hash text not null unique,
  installed_at timestamptz not null default now(),
  retired_at timestamptz,
  last_seen_at timestamptz,
  waiting int not null default 0,
  check ((type = 'camera') = (place is not null))
);
-- Two cameras on one bin would count every item twice.
create unique index one_camera_per_place on devices (building_id, place, simulated)
  where type = 'camera' and retired_at is null;

create table records (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references buildings on delete cascade,
  device_id uuid references devices on delete cascade,
  person_id uuid references people on delete set null,
  line_id text not null,
  source text not null check (source in ('camera', 'staff_tap', 'pickup', 'package_tally')),
  place text check (place in ('bin', 'chute')),
  kind text,
  count int not null check (count >= 0),
  hour timestamptz not null check (date_trunc('hour', hour) = hour),
  confidence float8,
  size text,
  model text,
  weight_lb float8,
  simulated boolean not null,
  received_at timestamptz not null default now(),
  undone_at timestamptz,
  check ((source = 'camera') = (kind is not null and place is not null)),
  check ((source = 'pickup') = (weight_lb is not null)),
  unique nulls not distinct (building_id, device_id, line_id)
);
create index on records (building_id, hour);
create index on records (device_id, received_at);

create table health (
  device_id uuid not null references devices on delete cascade,
  hour timestamptz not null check (date_trunc('hour', hour) = hour),
  view text not null check (view in ('clear', 'blocked', 'dark')),
  primary key (device_id, hour)
);

create table material_sets (
  id int generated always as identity primary key,
  created_at timestamptz not null default now(),
  changed_by text not null,
  note text not null,
  materials jsonb not null
);

create table reports (
  building_id uuid not null references buildings on delete cascade,
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  revision int not null,
  data jsonb not null,
  changes jsonb not null default '{}',
  created_at timestamptz not null default now(),
  primary key (building_id, month, revision)
);

create table hand_checks (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references buildings on delete cascade,
  from_hour timestamptz not null,
  to_hour timestamptz not null,
  guess int not null check (guess >= 0),
  status text not null default 'open' check (status in ('open', 'done', 'cancelled')),
  round int not null default 1,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  result jsonb,
  check (from_hour <= to_hour)
);
create unique index one_open_check on hand_checks (building_id) where status = 'open';
create table hand_counts (
  check_id uuid not null references hand_checks on delete cascade,
  round int not null,
  person_id uuid not null references people on delete cascade,
  counts jsonb not null,
  primary key (check_id, round, person_id)
);

create table changes (
  id int generated always as identity primary key,
  at timestamptz not null default now(),
  building_id uuid references buildings on delete cascade,
  by_whom text not null,
  what text not null
);
create table jobs (name text primary key, ran_at timestamptz not null);

-- Simulated stays simulated for good.
create function keep_simulated() returns trigger language plpgsql as $$
begin
  if new.simulated is distinct from old.simulated then
    raise exception 'The simulated mark cannot be changed';
  end if;
  return new;
end $$;
create trigger keep_simulated before update on devices for each row execute function keep_simulated();
create trigger keep_simulated before update on records for each row execute function keep_simulated();

do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = current_schema() loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;
