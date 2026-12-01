-- Phase 1: trailer coupling, document checks and the pre-dispatch gate.
-- Additive only: new tables and new functions in the fleet schema. Nothing existing is changed.
-- Paste into Supabase, SQL Editor, and run once.

create table fleet.dispatch_couplings (
  id integer generated always as identity primary key,
  dispatch_id integer not null references fleet.dispatches(id) on delete cascade,
  trailer_id integer not null references fleet.vehicles(id),
  position integer not null default 1,
  unique (dispatch_id, trailer_id)
);

create table fleet.dispatch_doc_checks (
  id integer generated always as identity primary key,
  dispatch_id integer not null references fleet.dispatches(id) on delete cascade,
  subject_type text not null check (subject_type in ('Horse','Trailer','Driver')),
  subject_id integer not null,
  subject_label text not null default '',
  item text not null,
  status text not null default 'Not checked' check (status in ('Pass','Fail','N/A','Not checked')),
  expiry_date text,
  notes text not null default '',
  checked_by text not null default '',
  checked_at text,
  unique (dispatch_id, subject_type, subject_id, item)
);

alter table fleet.dispatch_couplings enable row level security;
alter table fleet.dispatch_doc_checks enable row level security;
create policy office_all on fleet.dispatch_couplings for all to authenticated using (fleet.is_office()) with check (fleet.is_office());
create policy office_all on fleet.dispatch_doc_checks for all to authenticated using (fleet.is_office()) with check (fleet.is_office());
grant select, insert, update, delete on fleet.dispatch_couplings, fleet.dispatch_doc_checks to authenticated;

create or replace function fleet.ensure_doc_checks(p_dispatch integer) returns void
language plpgsql set search_path = fleet, public as $$
declare d fleet.dispatches; t record; dr fleet.drivers; trn text;
begin
  perform fleet.require_office();
  select * into d from fleet.dispatches where id = p_dispatch;
  if d.id is null then raise exception 'Dispatch not found'; end if;
  for t in
    select 'Horse'::text as st, v.id, v.reg, v.insurance_expiry, v.cof_expiry, v.licence_expiry from fleet.vehicles v where v.id = d.vehicle_id
    union all
    select 'Trailer'::text, v.id, v.reg, v.insurance_expiry, v.cof_expiry, v.licence_expiry
      from fleet.vehicles v join fleet.dispatch_couplings c on c.trailer_id = v.id where c.dispatch_id = p_dispatch
  loop
    insert into fleet.dispatch_doc_checks (dispatch_id, subject_type, subject_id, subject_label, item, expiry_date)
    select p_dispatch, t.st, t.id, t.reg, x.item, x.exp
      from (values ('Registration (carte grise)', null::text), ('Insurance', t.insurance_expiry),
                   ('Control technique (CT)', t.cof_expiry), ('Road licence / tax', t.licence_expiry)) as x(item, exp)
    on conflict (dispatch_id, subject_type, subject_id, item) do nothing;
  end loop;
  select * into dr from fleet.drivers where id = d.driver_id;
  select min(next_due_date) into trn from fleet.driver_training where driver_id = d.driver_id and next_due_date is not null;
  insert into fleet.dispatch_doc_checks (dispatch_id, subject_type, subject_id, subject_label, item, expiry_date)
  select p_dispatch, 'Driver', dr.id, dr.name, x.item, x.exp
    from (values ('Driving licence', dr.licence_expiry), ('Medical fitness', dr.medical_expiry), ('Training current', trn)) as x(item, exp)
  on conflict (dispatch_id, subject_type, subject_id, item) do nothing;
end $$;

create or replace function fleet.set_doc_check(p_id integer, p_status text, p_expiry text, p_note text, p_at text) returns void
language plpgsql set search_path = fleet, public as $$
declare c fleet.dispatch_doc_checks; v_exp text;
begin
  perform fleet.require_office();
  if p_status not in ('Pass','Fail','N/A','Not checked') then raise exception 'Unknown check result %', p_status; end if;
  select * into c from fleet.dispatch_doc_checks where id = p_id;
  if c.id is null then raise exception 'Document check not found'; end if;
  if p_status = 'Fail' and coalesce(trim(p_note),'') = '' then raise exception 'Describe the problem in the note'; end if;
  v_exp := coalesce(nullif(p_expiry,''), c.expiry_date);
  if p_status = 'Pass' and c.item <> 'Registration (carte grise)' and v_exp is null then
    raise exception 'Enter the expiry date of the % before passing it', lower(c.item);
  end if;
  if p_status = 'Pass' and v_exp is not null and v_exp < substr(p_at, 1, 10) then
    raise exception 'The % expired on %. It cannot pass.', lower(c.item), v_exp;
  end if;
  update fleet.dispatch_doc_checks set status = p_status, expiry_date = v_exp, notes = coalesce(p_note,''),
         checked_by = case when p_status = 'Not checked' then '' else fleet.actor() end,
         checked_at = case when p_status = 'Not checked' then null else p_at end
   where id = p_id;
end $$;

create or replace function fleet.start_trip_checked(p_id integer, p_at text) returns void
language plpgsql set search_path = fleet, public as $$
begin
  perform fleet.require_office();
  perform fleet.ensure_doc_checks(p_id);
  if exists (select 1 from fleet.dispatch_doc_checks where dispatch_id = p_id and status not in ('Pass','N/A')) then
    raise exception 'Verify every horse, trailer and driver document (all must be Pass or N/A) before starting the trip';
  end if;
  if exists (select 1 from fleet.dispatch_doc_checks where dispatch_id = p_id and status = 'Pass'
             and expiry_date is not null and expiry_date < substr(p_at, 1, 10)) then
    raise exception 'A verified document expires before this dispatch time. Recheck the documents.';
  end if;
  perform fleet.start_trip(p_id, p_at);  -- existing gate: 21 vehicle checks passed and driver countersigned
end $$;

create or replace function fleet.delete_dispatch(p_id integer) returns void
language plpgsql set search_path = fleet, public as $$
begin
  perform fleet.require_office();
  delete from fleet.trip_activities where trip_sheet_id in (select id from fleet.trip_sheets where dispatch_id = p_id);
  delete from fleet.trip_sheets where dispatch_id = p_id;
  delete from fleet.dispatches where id = p_id;
  if not found then raise exception 'Dispatch not found'; end if;
end $$;

revoke all on function fleet.ensure_doc_checks(integer), fleet.set_doc_check(integer,text,text,text,text), fleet.start_trip_checked(integer,text), fleet.delete_dispatch(integer) from public, anon;
grant execute on function fleet.ensure_doc_checks(integer), fleet.set_doc_check(integer,text,text,text,text), fleet.start_trip_checked(integer,text), fleet.delete_dispatch(integer) to authenticated;
