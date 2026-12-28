-- Facts a file is reported on (Stevie's items 8 and 9): where it came from, how many advances are
-- open, what each lender still needs (stips), which lenders' rules it met when it went out (the
-- box), and why it was declined, from one fixed list.
--
--   * file_facts: one staff-only row per file. Merchants can read their own applications row, so
--     nothing here goes on it.
--   * file_stips: a row per paper a lender asks for before funding.
--   * file_boxes: the matching result kept each time a file goes to a lender. Until now it was
--     worked out on screen and lost.
--   * a file or a lender can't be marked declined without a reason, whoever is saving.
-- Run once in the SQL editor, before the site's code that uses it is published. Running it again is
-- safe. It tells nobody and changes no "last updated" date.

begin;

-- ---------- one row per file ----------
create table if not exists public.file_facts (
  application_id uuid primary key references public.applications (id) on delete cascade,
  source_tag text not null default 'unknown',
  positions_count int check (positions_count between 0 and 30),
  positions_note text check (positions_note is null or char_length(positions_note) <= 300),
  positions_by_name text,
  positions_at timestamptz,
  decline_code text,
  decline_note text check (decline_note is null or char_length(decline_note) <= 500),
  decline_by_name text,
  declined_at timestamptz,
  constraint file_facts_correction_says_why
    check (positions_count is null or nullif(btrim(positions_note), '') is not null)
);
alter table public.leads add column if not exists source_tag text;
alter table public.deals add column if not exists source_tag text;
alter table public.submissions add column if not exists decline_code text;

do $$ declare t text; begin
  foreach t in array array['file_facts', 'leads', 'deals'] loop
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_source_tag_ok');
    execute format($f$alter table public.%I add constraint %I check (source_tag in
      ('lead_engine','sent_link','public_link','website_application','website_form','sheet_import','unknown'))$f$,
      t, t || '_source_tag_ok');
  end loop;
  foreach t in array array['file_facts', 'submissions'] loop
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_decline_code_ok');
    execute format($f$alter table public.%I add constraint %I check (decline_code in
      ('positions','revenue','time_in_business','credit','negative_days','industry','state','default_judgment','missing_documents','merchant_backed_out','other'))$f$,
      t, t || '_decline_code_ok');
  end loop;
end $$;

alter table public.file_facts enable row level security;
revoke all on public.file_facts from public, anon, authenticated;
grant select on public.file_facts to authenticated;
grant update (positions_count, positions_note, decline_code, decline_note) on public.file_facts to authenticated;
grant all on public.file_facts to service_role;
drop policy if exists "Staff read file facts" on public.file_facts;
create policy "Staff read file facts" on public.file_facts for select to authenticated using (
  (select public.has_role('admin'))
  or ((select public.is_staff()) and public.rep_can_see_application(application_id)));
drop policy if exists "Staff change file facts" on public.file_facts;
create policy "Staff change file facts" on public.file_facts for update to authenticated
  using ((select public.has_role('admin'))
    or ((select public.is_staff()) and public.rep_can_work_application(application_id)))
  with check ((select public.has_role('admin'))
    or ((select public.is_staff()) and public.rep_can_work_application(application_id)));

/* who is saving, for the stamps: their rep name, else their profile's */
create or replace function public.staff_label() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select r.name from reps r where r.user_id = auth.uid() limit 1),
                  (select p.full_name from profiles p where p.id = auth.uid() limit 1)) $$;
revoke all on function public.staff_label() from public, anon, authenticated;

-- ---------- where it came from ----------
-- The same reading as "How it came in" on the file (came-in.tsx). Nothing on record is "unknown".
create or replace function public.file_source_tag(_invite uuid, _utm jsonb, _user uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when _invite is not null then
      case when exists (select 1 from application_invites i where i.id = _invite and i.engine_lead_id is not null)
           then 'lead_engine' else 'sent_link' end
    when _utm ->> 'source' = 'application_link' then 'public_link'
    when _utm ->> 'source' in ('website_application', 'sheet_import') then _utm ->> 'source'
    when _user is not null or _utm ? 'ref' then 'website_form'
    else 'unknown' end $$;
create or replace function public.lead_source_tag(_answers jsonb, _rep text) returns text
language sql immutable set search_path = public as $$
  select case when _answers ->> 'source' = 'application_link'
              then case when _rep is null then 'website_application' else 'public_link' end
              else 'website_form' end $$;
revoke all on function public.file_source_tag(uuid, jsonb, uuid) from public, anon, authenticated;
revoke all on function public.lead_source_tag(jsonb, text) from public, anon, authenticated;

create or replace function public.file_facts_start() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into file_facts (application_id, source_tag)
  values (new.id, file_source_tag(new.invite_id, new.utm, new.user_id))
  on conflict (application_id) do nothing;
  return null;
end; $$;
create or replace function public.lead_source_set() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.source_tag := lead_source_tag(new.answers, new.rep_slug);
  return new;
end; $$;
create or replace function public.deal_source_set() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.source_tag := coalesce((select f.source_tag from file_facts f where f.application_id = new.application_id), 'unknown');
  return new;
end; $$;
-- runs as whoever is saving, so a browser can't move a lead's or a deal's tag
create or replace function public.source_tag_keep() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user = 'authenticated' then new.source_tag := old.source_tag; end if;
  return new;
end; $$;
revoke all on function public.file_facts_start() from public, anon, authenticated;
revoke all on function public.lead_source_set() from public, anon, authenticated;
revoke all on function public.deal_source_set() from public, anon, authenticated;
revoke all on function public.source_tag_keep() from public, anon;

drop trigger if exists file_facts_start on public.applications;
create trigger file_facts_start after insert on public.applications
  for each row execute function public.file_facts_start();
drop trigger if exists lead_source_set on public.leads;
create trigger lead_source_set before insert on public.leads
  for each row execute function public.lead_source_set();
drop trigger if exists deal_source_set on public.deals;
create trigger deal_source_set before insert on public.deals
  for each row execute function public.deal_source_set();
drop trigger if exists source_tag_keep on public.leads;
create trigger source_tag_keep before update of source_tag on public.leads
  for each row execute function public.source_tag_keep();
drop trigger if exists source_tag_keep on public.deals;
create trigger source_tag_keep before update of source_tag on public.deals
  for each row execute function public.source_tag_keep();

-- An admin's correction, on the file and its funded deal together.
create or replace function public.set_source_tag(_application_id uuid, _tag text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role('admin') then
    raise exception 'Only an admin can change where a file came from.' using errcode = 'insufficient_privilege';
  end if;
  update file_facts set source_tag = _tag where application_id = _application_id;
  update deals set source_tag = _tag where application_id = _application_id;
end; $$;
revoke all on function public.set_source_tag(uuid, text) from public, anon;
grant execute on function public.set_source_tag(uuid, text) to authenticated;

-- ---------- stips ----------
create table if not exists public.file_stips (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  funder_id uuid references public.funders (id) on delete set null,
  kind text not null check (kind in ('voided_check','photo_id','bank_statements','ownership_proof','tax_return',
    'lease','payoff_letter','signed_contract','other')),
  detail text check (detail is null or char_length(detail) <= 200),
  asked_on date not null default current_date,
  received_on date,
  document_id uuid references public.documents (id) on delete set null,
  created_by_name text,
  created_at timestamptz not null default now(),
  constraint file_stips_other_says_what check (kind <> 'other' or nullif(btrim(detail), '') is not null)
);
create index if not exists file_stips_file_idx on public.file_stips (application_id, asked_on);
alter table public.file_stips enable row level security;
revoke all on public.file_stips from public, anon, authenticated;
grant select, delete on public.file_stips to authenticated;
grant insert (application_id, funder_id, kind, detail, asked_on, received_on, document_id) on public.file_stips to authenticated;
grant update (funder_id, detail, asked_on, received_on, document_id) on public.file_stips to authenticated;
grant all on public.file_stips to service_role;
drop policy if exists "Staff read stips" on public.file_stips;
create policy "Staff read stips" on public.file_stips for select to authenticated using (
  (select public.has_role('admin'))
  or ((select public.is_staff()) and public.rep_can_see_application(application_id)));
do $$ declare v text; rule text := '((select public.has_role(''admin'')) or ((select public.is_staff()) and public.rep_can_work_application(application_id)))';
begin
  foreach v in array array['insert', 'update', 'delete'] loop
    execute format('drop policy if exists "Staff %s stips" on public.file_stips', v);
    execute format('create policy "Staff %s stips" on public.file_stips for %s to authenticated %s', v, v,
      case v when 'insert' then 'with check ' || rule when 'delete' then 'using ' || rule
             else 'using ' || rule || ' with check ' || rule end);
  end loop;
end $$;

create or replace function public.file_stips_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.created_by_name := coalesce(public.staff_label(), new.created_by_name); end if;
  if new.document_id is not null then
    if not exists (select 1 from documents d where d.id = new.document_id and d.application_id = new.application_id) then
      raise exception 'That document is on another file.' using errcode = 'check_violation';
    end if;
    new.received_on := coalesce(new.received_on, current_date);
  end if;
  return new;
end; $$;
revoke all on function public.file_stips_before() from public, anon, authenticated;
drop trigger if exists file_stips_before on public.file_stips;
create trigger file_stips_before before insert or update on public.file_stips
  for each row execute function public.file_stips_before();

-- ---------- the box, kept when a file goes out ----------
create table if not exists public.file_boxes (
  submission_id uuid primary key references public.submissions (id) on delete cascade,
  application_id uuid not null references public.applications (id) on delete cascade,
  in_box boolean,
  misses text[] not null default '{}',
  to_check text[] not null default '{}',
  fits text[] not null default '{}',
  lenders int not null default 0,
  made_at timestamptz not null default now()
);
create index if not exists file_boxes_file_idx on public.file_boxes (application_id);
alter table public.file_boxes enable row level security;
revoke all on public.file_boxes from public, anon, authenticated;
grant select on public.file_boxes to authenticated;
grant all on public.file_boxes to service_role;
-- the reasons say things like "credit under 600": the same people who may match the file
drop policy if exists "Who may match a file reads its box" on public.file_boxes;
create policy "Who may match a file reads its box" on public.file_boxes for select to authenticated
  using (public.can_see_application_details(application_id));

create or replace function public.file_boxes_keep() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- a funder with no submission email isn't outside its box: that's our set-up, not its rules
  with m as (
    select funder_id, funder_name, checks,
      array_remove(blockers, 'no submission email on the funder') as misses
    from _funder_matches(new.application_id)
  )
  insert into file_boxes (submission_id, application_id, in_box, misses, to_check, fits, lenders)
  select new.id, new.application_id,
    (select own.misses = '{}' from m own where own.funder_id = new.funder_id),
    coalesce((select own.misses from m own where own.funder_id = new.funder_id), '{}'),
    coalesce((select own.checks from m own where own.funder_id = new.funder_id), '{}'),
    coalesce(array_agg(m.funder_name order by m.funder_name) filter (where m.misses = '{}'), '{}'),
    count(*)
  from m
  on conflict (submission_id) do nothing;
  return null;
exception when others then
  return null; -- a record that can't be made never stops a file going out
end; $$;
revoke all on function public.file_boxes_keep() from public, anon, authenticated;
drop trigger if exists file_boxes_keep on public.submissions;
create trigger file_boxes_keep after insert on public.submissions
  for each row execute function public.file_boxes_keep();

-- ---------- declines need a reason ----------
create or replace function public.decline_reason_ok(_code text, _note text) returns void
language plpgsql immutable set search_path = public as $$
begin
  if _code is null then
    raise exception 'Pick the decline reason first.' using errcode = 'check_violation';
  elsif _code = 'other' and nullif(btrim(_note), '') is null then
    raise exception 'Say what the reason was.' using errcode = 'check_violation';
  end if;
end; $$;
revoke all on function public.decline_reason_ok(text, text) from public, anon, authenticated;

create or replace function public.submissions_decline() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status <> 'declined' then
    new.decline_code := null;
  elsif tg_op = 'INSERT' or old.status <> 'declined' or old.decline_code is not null then
    -- a row declined before this existed stays "Not recorded" and can still be edited
    perform decline_reason_ok(new.decline_code, new.decline_reason);
  end if;
  return new;
end; $$;
revoke all on function public.submissions_decline() from public, anon, authenticated;
drop trigger if exists submissions_decline on public.submissions;
create trigger submissions_decline before insert or update on public.submissions
  for each row execute function public.submissions_decline();

create or replace function public.file_facts_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.positions_count is null then new.positions_note := null; end if;
  if (new.positions_count, new.positions_note) is distinct from (old.positions_count, old.positions_note) then
    new.positions_by_name := case when new.positions_count is not null then staff_label() end;
    new.positions_at := case when new.positions_count is not null then now() end;
  end if;
  if (new.decline_code, new.decline_note) is distinct from (old.decline_code, old.decline_note) then
    if new.decline_code is null then
      if exists (select 1 from applications a where a.id = new.application_id and a.status = 'declined') then
        raise exception 'A declined file keeps a reason. Pick another one instead.' using errcode = 'check_violation';
      end if;
      new.decline_note := null; new.decline_by_name := null; new.declined_at := null;
    else
      perform decline_reason_ok(new.decline_code, new.decline_note);
      new.decline_by_name := staff_label();
      new.declined_at := coalesce(old.declined_at, now());
    end if;
  end if;
  return new;
end; $$;
revoke all on function public.file_facts_before() from public, anon, authenticated;
drop trigger if exists file_facts_before on public.file_facts;
create trigger file_facts_before before update on public.file_facts
  for each row execute function public.file_facts_before();

create or replace function public.applications_decline() returns trigger
language plpgsql security definer set search_path = public as $$
declare f file_facts;
begin
  if new.status = 'declined' and old.status <> 'declined' then
    select * into f from file_facts where application_id = new.id;
    perform decline_reason_ok(f.decline_code, f.decline_note);
  end if;
  return new;
end; $$;
create or replace function public.applications_undecline() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update file_facts set decline_code = null where application_id = new.id and decline_code is not null;
  return null;
end; $$;
revoke all on function public.applications_decline() from public, anon, authenticated;
revoke all on function public.applications_undecline() from public, anon, authenticated;
drop trigger if exists applications_decline on public.applications;
create trigger applications_decline before update of status on public.applications
  for each row execute function public.applications_decline();
drop trigger if exists applications_undecline on public.applications;
create trigger applications_undecline after update of status on public.applications
  for each row when (old.status = 'declined' and new.status <> 'declined')
  execute function public.applications_undecline();

-- Reason and stage in one step. Runs as the caller, so the file's own rules decide.
create or replace function public.decline_file(_application_id uuid, _code text, _note text default null)
returns void language plpgsql set search_path = public as $$
begin
  update file_facts set decline_code = _code, decline_note = nullif(btrim(_note), '')
    where application_id = _application_id;
  update applications set status = 'declined' where id = _application_id;
  if not found then
    raise exception 'That file isn''t one you can change.' using errcode = 'insufficient_privilege';
  end if;
end; $$;
revoke all on function public.decline_file(uuid, text, text) from public, anon;
grant execute on function public.decline_file(uuid, text, text) to authenticated;

-- ---------- reports, admins only ----------
create or replace function public.decline_report(_from date, _to date)
returns table (scope text, lender text, code text, n bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role('admin') then
    raise exception 'Reports are for admins.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select 'lender', f.name, s.decline_code, count(*)
  from submissions s join funders f on f.id = s.funder_id
  where s.status = 'declined'
    and (coalesce(s.decided_at, s.submitted_at) at time zone 'America/New_York')::date between _from and _to
  group by f.name, s.decline_code
  union all
  select 'file', null, ff.decline_code, count(*)
  from applications a left join file_facts ff on ff.application_id = a.id
  where a.status = 'declined'
    and (coalesce(ff.declined_at, a.closed_at, a.created_at) at time zone 'America/New_York')::date between _from and _to
  group by ff.decline_code;
end; $$;
create or replace function public.source_report(_from date, _to date)
returns table (source_tag text, files bigint, funded bigint, funded_amount numeric, declined bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_role('admin') then
    raise exception 'Reports are for admins.' using errcode = 'insufficient_privilege';
  end if;
  return query
  select coalesce(ff.source_tag, 'unknown'), count(*), count(d.id), coalesce(sum(d.funded_amount), 0),
         count(*) filter (where a.status = 'declined')
  from applications a
  left join file_facts ff on ff.application_id = a.id
  left join deals d on d.application_id = a.id
  where (a.created_at at time zone 'America/New_York')::date between _from and _to
  group by 1;
end; $$;
revoke all on function public.decline_report(date, date) from public, anon;
revoke all on function public.source_report(date, date) from public, anon;
grant execute on function public.decline_report(date, date) to authenticated;
grant execute on function public.source_report(date, date) to authenticated;

-- ---------- what's already there, from what it already says ----------
insert into public.file_facts (application_id, source_tag)
  select a.id, public.file_source_tag(a.invite_id, a.utm, a.user_id) from public.applications a
  on conflict (application_id) do nothing;
update public.leads set source_tag = public.lead_source_tag(answers, rep_slug) where source_tag is null;
alter table public.deals disable trigger update_deals_updated_at;
update public.deals d set source_tag = f.source_tag
  from public.file_facts f where f.application_id = d.application_id and d.source_tag is null;
alter table public.deals enable trigger update_deals_updated_at;

notify pgrst, 'reload schema';
commit;
