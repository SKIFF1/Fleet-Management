-- Fleet day plan, confirmations, faults, washing and document log.
-- Database: fleet-manager-pro (arhieqaltybkubwrajvl), public schema.
-- Additive only: new tables, three new nullable columns, no existing data is changed.

alter table public.assets add column if not exists truck_kind text check (truck_kind in ('Rigid', 'Horse'));
alter table public.faults add column if not exists severity text not null default 'Minor' check (severity in ('Minor', 'Major'));
alter table public.faults add column if not exists closed_note text not null default '';
alter table public.faults add column if not exists reported_name text not null default '';

create table if not exists public.day_plan (
  id integer generated always as identity primary key,
  plan_date text not null,
  category text not null default 'Other assignment'
    check (category in ('Trip', 'Depot logistics', 'Other assignment', 'Reserved', 'Workshop / check', 'Support')),
  vehicle_id uuid references public.assets(id) on delete set null,
  trailer_id uuid references public.assets(id) on delete set null,
  driver_ds_id uuid references public.drivers(id) on delete set null,
  driver_ns_id uuid references public.drivers(id) on delete set null,
  activity text not null default '',
  origin text not null default '',
  destination text not null default '',
  km numeric,
  status text not null default 'Planned' check (status in ('Planned', 'Confirmed')),
  request_ref text not null default '',
  requested_by text not null default '',
  notes text not null default '',
  created_by text not null default '',
  created_at text
);
create index if not exists day_plan_date_idx on public.day_plan (plan_date);

create table if not exists public.day_absence (
  id integer generated always as identity primary key,
  plan_date text not null,
  driver_id uuid not null references public.drivers(id) on delete cascade,
  status text not null check (status in ('Off', 'Sick', 'Absent', 'Leave')),
  note text not null default '',
  unique (plan_date, driver_id)
);

create table if not exists public.vehicle_checks (
  id integer generated always as identity primary key,
  vehicle_id uuid not null references public.assets(id) on delete cascade,
  check_date text not null,
  results jsonb not null default '{}'::jsonb,
  fails integer not null default 0,
  checked_by text not null default '',
  unique (vehicle_id, check_date)
);

create table if not exists public.wash_plan (
  vehicle_id uuid primary key references public.assets(id) on delete cascade,
  every_days integer not null default 7 check (every_days > 0),
  last_washed text,
  note text not null default ''
);

create table if not exists public.doc_log (
  id integer generated always as identity primary key,
  vehicle_id uuid not null references public.assets(id) on delete cascade,
  doc text not null,
  action text not null check (action in ('Given out', 'Returned', 'Updated')),
  person text not null default '',
  log_date text not null,
  expiry text not null default '',
  note text not null default '',
  created_by text not null default ''
);
create index if not exists doc_log_veh_idx on public.doc_log (vehicle_id, log_date);

-- =====================================================================
-- OPEN ACCESS (no login). The app is used without signing in, so the public
-- anon key may read and write these tables, and read/add assets, drivers and faults.
-- WARNING: anyone with the app link can read and edit this data.
-- To switch off later, run the commented block at the end.
-- =====================================================================
alter table public.day_plan enable row level security;
alter table public.day_absence enable row level security;
alter table public.vehicle_checks enable row level security;
alter table public.wash_plan enable row level security;
alter table public.doc_log enable row level security;

do $$ declare t text; begin
  foreach t in array array['day_plan','day_absence','vehicle_checks','wash_plan','doc_log'] loop
    execute format('drop policy if exists open_all on public.%I', t);
    execute format('create policy open_all on public.%I for all to anon, authenticated using (true) with check (true)', t);
    execute format('grant select, insert, update, delete on public.%I to anon, authenticated', t);
  end loop;
end $$;

grant select, insert, update on public.assets to anon;
grant select, insert on public.drivers to anon;
grant select, insert, update, delete on public.faults to anon;
drop policy if exists open_dp on public.assets;  create policy open_dp on public.assets for select to anon using (true);
drop policy if exists open_dp_ins on public.assets; create policy open_dp_ins on public.assets for insert to anon with check (true);
drop policy if exists open_dp_upd on public.assets; create policy open_dp_upd on public.assets for update to anon using (true) with check (true);
drop policy if exists open_dp on public.drivers; create policy open_dp on public.drivers for select to anon using (true);
drop policy if exists open_dp_ins on public.drivers; create policy open_dp_ins on public.drivers for insert to anon with check (true);
drop policy if exists open_dp on public.faults;  create policy open_dp on public.faults for all to anon using (true) with check (true);

-- TURN OPEN ACCESS OFF (later, when login is back):
-- drop policy open_all on public.day_plan; (same for day_absence, vehicle_checks, wash_plan, doc_log)
-- drop policy open_dp on public.assets; drop policy open_dp_ins on public.assets; drop policy open_dp_upd on public.assets;
-- drop policy open_dp on public.drivers; drop policy open_dp_ins on public.drivers; drop policy open_dp on public.faults;
-- revoke all on public.assets, public.drivers, public.faults, public.day_plan, public.day_absence, public.vehicle_checks, public.wash_plan, public.doc_log from anon;

-- ---- Applied second: maintenance (breakdowns), incidents (with photos), document expiry access ----
create table if not exists public.breakdowns (
  id integer generated always as identity primary key,
  vehicle_id uuid not null references public.assets(id) on delete cascade,
  bd_date text not null, location text not null default '', driver_name text not null default '',
  description text not null default '', action_taken text not null default '',
  status text not null default 'Reported' check (status in ('Reported', 'In workshop', 'Fixed')),
  fixed_date text, created_by text not null default ''
);
create table if not exists public.incidents (
  id integer generated always as identity primary key,
  inc_date text not null,
  kind text not null default 'Asset damaged' check (kind in ('Property damage', 'Asset damaged')),
  vehicle_id uuid references public.assets(id) on delete set null,
  property_text text not null default '', driver_name text not null default '', description text not null default '',
  photos jsonb not null default '[]'::jsonb, action_taken text not null default '',
  repair_status text not null default 'Not repaired' check (repair_status in ('Repaired', 'Not repaired')),
  repaired_date text, created_by text not null default ''
);
-- RLS open_all policies for both, anon read/update on asset_documents, read on document_types,
-- and a public storage bucket 'incident-photos' with anon upload were also applied (see migration fleet_maintenance_incidents_open_access).

-- Incidents report fields (applied): what_happened, reported_by, est_cost, submitted_to
alter table public.incidents add column if not exists what_happened text not null default '';
alter table public.incidents add column if not exists reported_by text not null default '';
alter table public.incidents add column if not exists est_cost numeric;
alter table public.incidents add column if not exists submitted_to text not null default '';

-- ===== Later migrations (already applied to fleet-manager-pro) =====
-- assets_photo_url: alter table assets add column if not exists photo_url text;
-- activity_log (append-only: select + insert only), sightings(asset_id, seen_on, source, by_name),
-- action_items(title, detail, vehicle, driver, due_date, status Open/In progress/Done, outcome),
-- safety_equipment(asset_id, item, present, expiry, unique(asset_id,item)).
-- All use open_all policies for anon + authenticated, like the tables above.
-- TO LOCK DOWN after login is confirmed: drop the anon policies and revoke anon grants on
-- every table listed here, plus assets, drivers, faults, asset_documents, document_types;
-- keep Storage insert/select on bucket incident-photos for authenticated only.

-- wash_log (applied): one row per vehicle per day washed, so every wash is kept.
-- create table public.wash_log (id bigint generated always as identity primary key, vehicle_id uuid not null references public.assets(id) on delete cascade, wash_date date not null, washed_by text default '', note text default '', created_at timestamptz not null default now(), unique (vehicle_id, wash_date));
-- open_all policy for anon + authenticated, same as the other tables; revoke with them when locking down.

-- wash_plan.per_week (applied): washes a week, 1-7. Applied as 2 for every Truck and Light vehicle.
-- alter table public.wash_plan add column per_week integer check (per_week between 1 and 7);

-- doc_handover (applied; signed-in users only, no anon access): one row per trailer documents handover
--   trailer_id, horse_id, driver_name, docs_given jsonb, docs_not_given jsonb, photos jsonb, status Out/Returned/Returned incomplete, returned_date, docs_returned, return_photos, received_by
-- faults (applied): cause_type (Mechanical/Human error/Accident), action, accountable, due_date, incident_id -> incidents(id)

-- 31 Dec 2026: Reserved category for the schedule (applied to live database)
alter table public.day_plan drop constraint if exists day_plan_category_check;
alter table public.day_plan add constraint day_plan_category_check check (category in ('Trip','Depot logistics','Other assignment','Reserved','Workshop / check','Support'));

-- 31 Dec 2026: the asset register (asset_register) feeds assets automatically. Adding, editing or deleting a register
-- asset adds, updates or hides (assets.on_register = false) the matching asset. History and photos are kept.
-- Applied to the live database as migration register_to_assets_sync (column assets.register_id, trigger asset_register_sync).
-- 31 Dec 2026: two-way sync. Changes to assets (status, GCF, plate, internal no, description, category, department, custodian)
-- and new assets (for example added from Dispatch, Add vehicles) are written back to asset_register, so the register shows them
-- on its next sync. Applied as migration assets_to_register_sync (trigger assets_sync_register).
-- 2 Jan 2027: personal tasks in action items (applied to live database)
alter table public.action_items add column if not exists kind text not null default 'Driver', add column if not exists category text not null default '', add column if not exists updates jsonb not null default '[]'::jsonb;

-- Dispatch sections: Truck dispatch vs LV dispatch
alter table day_plan add column if not exists section text not null default 'Trucks';
update day_plan set section='Light vehicles' where vehicle_id in (select id from assets where category ilike '%light%' or category ilike '%LV%') and section='Trucks';
alter table drivers add column if not exists section text not null default 'Both';
