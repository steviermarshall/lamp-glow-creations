-- Call attempt count and grade on leads (Stevie's items 5 and 6).
-- Every logged call is a row in lead_calls; the count on the lead is kept from those rows.
-- Safe to run twice. Undo with 99_rollback.sql.

begin;

alter table public.engine_leads
  add column if not exists call_count int not null default 0,
  add column if not exists last_called_at timestamptz,
  add column if not exists calls_at_least boolean not null default false,
  add column if not exists grade text;
alter table public.leads
  add column if not exists call_count int not null default 0,
  add column if not exists last_called_at timestamptz,
  add column if not exists calls_at_least boolean not null default false,
  add column if not exists grade text;
alter table public.engine_leads drop constraint if exists engine_leads_grade_ok;
alter table public.engine_leads add constraint engine_leads_grade_ok check (grade in ('A','B','C','D'));
alter table public.leads drop constraint if exists leads_grade_ok;
alter table public.leads add constraint leads_grade_ok check (grade in ('A','B','C','D'));

create table if not exists public.lead_calls (
  id bigint generated always as identity primary key,
  engine_lead_id bigint references public.engine_leads (id) on delete cascade,
  lead_id uuid references public.leads (id) on delete cascade,
  result text not null check (result in ('called','no_answer','voicemail','talked','wrong_number')),
  by_user uuid default auth.uid(),
  rep_slug text references public.reps (slug) on delete set null,
  called_at timestamptz not null default now(),
  check (num_nonnulls(engine_lead_id, lead_id) = 1)
);
create index if not exists lead_calls_engine_idx on public.lead_calls (engine_lead_id, called_at desc);
create index if not exists lead_calls_lead_idx on public.lead_calls (lead_id, called_at desc);
alter table public.lead_calls enable row level security;
revoke all on public.lead_calls from public, anon, authenticated;
grant select, insert (engine_lead_id, lead_id, result) on public.lead_calls to authenticated;
grant all on public.lead_calls to service_role;

-- A call is as visible as its lead: the inner selects run under the lead tables' own rules.
drop policy if exists "Calls follow the lead" on public.lead_calls;
create policy "Calls follow the lead" on public.lead_calls for select to authenticated using (
  (engine_lead_id is not null and exists (select 1 from public.engine_leads e where e.id = engine_lead_id))
  or (lead_id is not null and exists (select 1 from public.leads l where l.id = lead_id)));

drop policy if exists "Log calls on leads you can open" on public.lead_calls;
create policy "Log calls on leads you can open" on public.lead_calls for insert to authenticated with check (
  by_user = auth.uid() and (
  (engine_lead_id is not null and exists (select 1 from public.engine_leads e where e.id = engine_lead_id))
  or (lead_id is not null and exists (select 1 from public.leads l where l.id = lead_id))));

create or replace function public.lead_calls_stamp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.rep_slug := coalesce(new.rep_slug, (select slug from public.reps where user_id = auth.uid() limit 1));
  return new;
end; $$;
revoke all on function public.lead_calls_stamp() from public, anon, authenticated;
drop trigger if exists lead_calls_stamp on public.lead_calls;
create trigger lead_calls_stamp before insert on public.lead_calls
  for each row execute function public.lead_calls_stamp();

-- Browsers can't type a count in.
create or replace function public.lead_count_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user = 'authenticated' then
    new.call_count := old.call_count;
    new.last_called_at := old.last_called_at;
    new.calls_at_least := old.calls_at_least;
  end if;
  return new;
end; $$;
revoke all on function public.lead_count_guard() from public, anon;
drop trigger if exists lead_count_guard on public.engine_leads;
create trigger lead_count_guard before update on public.engine_leads
  for each row execute function public.lead_count_guard();
drop trigger if exists lead_count_guard on public.leads;
create trigger lead_count_guard before update on public.leads
  for each row execute function public.lead_count_guard();

create or replace function public.lead_calls_count() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.engine_lead_id is not null then
    update public.engine_leads set call_count = call_count + 1,
      last_called_at = greatest(coalesce(last_called_at, new.called_at), new.called_at)
      where id = new.engine_lead_id;
  else
    update public.leads set call_count = call_count + 1,
      last_called_at = greatest(coalesce(last_called_at, new.called_at), new.called_at)
      where id = new.lead_id;
  end if;
  return null;
end; $$;
revoke all on function public.lead_calls_count() from public, anon, authenticated;
drop trigger if exists lead_calls_count on public.lead_calls;
create trigger lead_calls_count after insert on public.lead_calls
  for each row execute function public.lead_calls_count();

-- New to Called or No answer counts one call, unless log_call already counted it.
create or replace function public.engine_leads_status_call() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and old.status = 'new' and new.status in ('called', 'no_answer')
     and coalesce(current_setting('lamp.logging_call', true), '') <> 'on' then
    insert into public.lead_calls (engine_lead_id, result) values (new.id, new.status);
  end if;
  return null;
end; $$;
revoke all on function public.engine_leads_status_call() from public, anon, authenticated;
drop trigger if exists engine_leads_status_call on public.engine_leads;
create trigger engine_leads_status_call after update of status on public.engine_leads
  for each row execute function public.engine_leads_status_call();

-- The Log a call button. Runs as the caller, so the lead's own rules decide.
create or replace function public.log_call(_result text, _engine_lead bigint default null, _lead uuid default null)
returns int language plpgsql set search_path = public as $$
declare n int;
begin
  if _result not in ('no_answer', 'voicemail', 'talked', 'wrong_number') then
    raise exception 'unknown call result' using errcode = 'invalid_parameter_value';
  end if;
  insert into public.lead_calls (engine_lead_id, lead_id, result) values (_engine_lead, _lead, _result);
  if _engine_lead is not null then
    perform set_config('lamp.logging_call', 'on', true);
    update public.engine_leads set worked_at = now(),
      status = case when _result <> 'wrong_number' and status in ('new', 'called', 'no_answer')
                    then case when _result = 'talked' then 'called' else 'no_answer' end
                    else status end
      where id = _engine_lead;
    perform set_config('lamp.logging_call', '', true);
    select call_count into n from public.engine_leads where id = _engine_lead;
  else
    select call_count into n from public.leads where id = _lead;
  end if;
  return n;
end; $$;
revoke all on function public.log_call(text, bigint, uuid) from public, anon;
grant execute on function public.log_call(text, bigint, uuid) to authenticated;

-- Leads already worked: at least one call, at the time on record. Runs once per lead.
update public.engine_leads set call_count = 1, calls_at_least = true, last_called_at = worked_at
  where call_count = 0 and worked_at is not null
    and status in ('called', 'no_answer', 'callback', 'qualified', 'submitted', 'funded');

create index if not exists engine_leads_calls_idx on public.engine_leads (rep_slug, call_count, last_called_at);
create index if not exists engine_leads_grade_idx on public.engine_leads (rep_slug, grade);

commit;
