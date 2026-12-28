-- The first call form (Stevie's item 4): what a rep learns on the first real call, as fields, one row
-- per lead. A lead is an engine lead or a website lead, exactly one.
--
--   * who may read or change it follows the lead's own rules, so a private rep book stays private;
--   * no SSN and no date of birth: free text that looks like an SSN is refused;
--   * permission to text is stored with when and who recorded it. Nothing here sends anything;
--   * lender matching reads it only where the file has no answer of its own. With no call form,
--     every match comes out exactly as before.
-- Run after 20261229130000_file_facts.sql. Running it again is safe. It tells nobody.

begin;

create table if not exists public.call_forms (
  id bigint generated always as identity primary key,
  engine_lead_id bigint unique references public.engine_leads (id) on delete cascade,
  lead_id uuid unique references public.leads (id) on delete cascade,
  amount text check (amount in ('lt-25k','25-50k','50-100k','100-250k','250k-plus')),
  purpose text check (purpose in ('cash-flow','payroll','inventory','equipment','expansion','other')),
  revenue text check (revenue in ('lt-20k','20-50k','50-100k','100-250k','250k-plus')),
  tib text check (tib in ('lt-6m','6-12m','1-2y','2-5y','5y-plus')),
  credit text check (credit in ('lt-550','550-649','650-699','700-plus','unsure')),
  industry text check (industry in ('restaurant','trucking','construction','retail','beauty','auto','medical','other')),
  timeline text check (timeline in ('asap','month','exploring')),
  position_count int check (position_count between 0 and 30),
  positions jsonb not null default '[]' check (jsonb_typeof(positions) = 'array' and jsonb_array_length(positions) <= 10
    and pg_column_size(positions) <= 8000),
  ownership_pct numeric(5, 2) check (ownership_pct between 0 and 100),
  state text check (state ~ '^[A-Z]{2}$'),
  defaults text check (defaults in ('yes','no','unsure')),
  liens text check (liens in ('yes','no','unsure')),
  decides text check (decides in ('owner','partner','manager','other')),
  text_ok boolean,
  text_ok_at timestamptz,
  text_ok_by_name text,
  best_time text check (char_length(best_time) <= 120),
  objection text check (char_length(objection) <= 500),
  updated_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(engine_lead_id, lead_id) = 1)
);
alter table public.call_forms enable row level security;
revoke all on public.call_forms from public, anon, authenticated;
grant select on public.call_forms to authenticated;
grant insert (engine_lead_id, lead_id, amount, purpose, revenue, tib, credit, industry, timeline, position_count,
  positions, ownership_pct, state, defaults, liens, decides, text_ok, best_time, objection) on public.call_forms to authenticated;
grant update (amount, purpose, revenue, tib, credit, industry, timeline, position_count,
  positions, ownership_pct, state, defaults, liens, decides, text_ok, best_time, objection) on public.call_forms to authenticated;
grant all on public.call_forms to service_role;

do $$ declare v text; rule text := '((engine_lead_id is not null and exists (select 1 from public.engine_leads e where e.id = engine_lead_id))
  or (lead_id is not null and exists (select 1 from public.leads l where l.id = lead_id)))';
begin
  foreach v in array array['select', 'insert', 'update'] loop
    execute format('drop policy if exists "Call forms follow the lead: %s" on public.call_forms', v);
    execute format('create policy "Call forms follow the lead: %s" on public.call_forms for %s to authenticated %s', v, v,
      case v when 'select' then 'using ((select public.is_staff()) and ' || rule || ')'
             when 'insert' then 'with check ((select public.is_staff()) and ' || rule || ')'
             else 'using ((select public.is_staff()) and ' || rule || ') with check ((select public.is_staff()) and ' || rule || ')' end);
  end loop;
end $$;

create or replace function public.call_forms_before() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if concat_ws(' ', new.best_time, new.objection, new.positions::text) ~ '(\m\d{3}-\d{2}-\d{4}\M|\m\d{9}\M)' then
    raise exception 'That looks like a Social Security number. Leave it off this form.' using errcode = 'check_violation';
  end if;
  if tg_op = 'INSERT' or new.text_ok is distinct from old.text_ok then
    new.text_ok_at := case when new.text_ok is not null then now() end;
    new.text_ok_by_name := case when new.text_ok is not null then staff_label() end;
  end if;
  new.updated_by_name := staff_label();
  new.updated_at := now();
  return new;
end; $$;
revoke all on function public.call_forms_before() from public, anon, authenticated;
drop trigger if exists call_forms_before on public.call_forms;
create trigger call_forms_before before insert or update on public.call_forms
  for each row execute function public.call_forms_before();

-- The call form behind a file: the engine lead its link was made for, else the website lead that became it.
create or replace function public._file_call_form(_application_id uuid) returns setof public.call_forms
language sql stable security definer set search_path = public as $$
  select c.* from call_forms c
  where c.engine_lead_id = (select i.engine_lead_id from applications a join application_invites i on i.id = a.invite_id
                            where a.id = _application_id)
     or c.lead_id in (select l.id from leads l where l.converted_application_id = _application_id)
  order by c.updated_at desc limit 1 $$;
revoke all on function public._file_call_form(uuid) from public, anon, authenticated;
grant execute on function public._file_call_form(uuid) to service_role;

-- Positions: the application first. The call's count fills in only when the application lists none
-- and the merchant didn't answer "no" to having any.
drop function if exists public.open_positions(uuid);
drop function if exists public._open_positions(uuid);
create function public._open_positions(_application_id uuid,
  out from_application int, out from_call int, out corrected int, out used int)
language plpgsql stable security definer set search_path = public as $$
declare said_none boolean; cf public.call_forms;
begin
  select count(b.x), coalesce(max(d.request ->> 'funded') = 'no', false) into from_application, said_none
  from application_details d
  left join lateral (
    select 1 as x from jsonb_array_elements(coalesce(d.balances, '[]'::jsonb)) j
    where coalesce(public._num(j ->> 'current'), 0) > 0 or coalesce(public._num(j ->> 'payment'), 0) > 0) b on true
  where d.application_id = _application_id
  group by d.application_id;
  select * into cf from _file_call_form(_application_id);
  if cf.id is not null and (cf.position_count is not null or jsonb_array_length(cf.positions) > 0) then
    from_call := greatest(coalesce(cf.position_count, 0), jsonb_array_length(cf.positions));
  end if;
  select f.positions_count into corrected from file_facts f where f.application_id = _application_id;
  used := coalesce(corrected,
    case when coalesce(from_application, 0) = 0 and not coalesce(said_none, false)
         then coalesce(from_call, from_application) else from_application end);
end; $$;
revoke all on function public._open_positions(uuid) from public, anon, authenticated;
grant execute on function public._open_positions(uuid) to service_role;
create function public.open_positions(_application_id uuid)
returns table (from_application int, from_call int, corrected int, used int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.has_role('admin') or (public.is_staff() and public.rep_can_see_application(_application_id))) then
    raise exception 'That file isn''t one you can open.' using errcode = 'insufficient_privilege';
  end if;
  return query select p.from_application, p.from_call, p.corrected, p.used from public._open_positions(_application_id) p;
end; $$;
revoke all on function public.open_positions(uuid) from public, anon;
grant execute on function public.open_positions(uuid) to authenticated;

-- Matching, as in 20261215120000_velocity_funder_rules.sql with the call form behind it.
create or replace function public._funder_matches(_application_id uuid)
returns table (
  funder_id uuid,
  funder_name text,
  submission_email text,
  auto_send boolean,
  already_sent boolean,
  eligible boolean,
  blockers text[],
  checks text[]
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  a public.applications;
  d public.application_details;
  dep_lo numeric; dep_hi numeric;
  tib_lo numeric; tib_hi numeric;
  fico_lo numeric; fico_hi numeric;
  amt_lo numeric; amt_hi numeric;
  v numeric;
  st text;
  ind text;
  pos int;
  f public.funders;
  b text[];
  c text[];
  sr jsonb;
  sr_trusted boolean;
  sr_months numeric;
  neg numeric;
  dcount numeric;
  hold numeric;
  own numeric;
  cf public.call_forms;
begin
  select * into a from public.applications where id = _application_id;
  if a.id is null then
    return;
  end if;
  select * into d from public.application_details where application_id = _application_id;
  -- What the rep wrote down on the first call. Used only where the file itself says nothing.
  select * into cf from public._file_call_form(_application_id);

  -- Monthly deposits: the full application's figure, else the quick-apply bucket.
  v := public._num(d.business ->> 'monthly_revenue');
  if v is not null and v > 0 then
    dep_lo := v; dep_hi := v;
  else
    case coalesce(a.answers ->> 'revenue', cf.revenue)
      when 'lt-20k' then dep_lo := 0; dep_hi := 19999;
      when '20-50k' then dep_lo := 20000; dep_hi := 50000;
      when '50-100k' then dep_lo := 50000; dep_hi := 100000;
      when '100-250k' then dep_lo := 100000; dep_hi := 250000;
      when '250k-plus' then dep_lo := 250000; dep_hi := null;
      else null;
    end case;
  end if;

  -- Months in business: from the start date, else the bucket.
  if nullif(d.business ->> 'start_date', '') is not null then
    begin
      v := (extract(year from age(current_date, (d.business ->> 'start_date')::date)) * 12
            + extract(month from age(current_date, (d.business ->> 'start_date')::date)));
      tib_lo := v; tib_hi := v;
    exception when others then
      tib_lo := null; tib_hi := null;
    end;
  end if;
  if tib_lo is null then
    case coalesce(a.answers ->> 'tib', cf.tib)
      when 'lt-6m' then tib_lo := 0; tib_hi := 5;
      when '6-12m' then tib_lo := 6; tib_hi := 12;
      when '1-2y' then tib_lo := 12; tib_hi := 24;
      when '2-5y' then tib_lo := 24; tib_hi := 60;
      when '5y-plus' then tib_lo := 60; tib_hi := null;
      else null;
    end case;
  end if;

  -- Credit: the lowest score any owner gave, else the bucket.
  select min(public._num(o ->> 'credit')) into v
  from jsonb_array_elements(coalesce(d.owners, '[]'::jsonb)) o
  where public._num(o ->> 'credit') between 300 and 850;
  if v is not null then
    fico_lo := v; fico_hi := v;
  else
    case coalesce(a.answers ->> 'credit', cf.credit)
      when 'lt-550' then fico_lo := 300; fico_hi := 549;
      when '550-649' then fico_lo := 550; fico_hi := 649;
      when '650-699' then fico_lo := 650; fico_hi := 699;
      when '700-plus' then fico_lo := 700; fico_hi := 850;
      else null;
    end case;
  end if;

  -- Amount requested.
  v := coalesce(public._num(d.request ->> 'amount'), a.amount_requested);
  if v is not null and v > 0 then
    amt_lo := v; amt_hi := v;
  else
    case coalesce(a.answers ->> 'amount', cf.amount)
      when 'lt-25k' then amt_lo := 0; amt_hi := 25000;
      when '25-50k' then amt_lo := 25000; amt_hi := 50000;
      when '50-100k' then amt_lo := 50000; amt_hi := 100000;
      when '100-250k' then amt_lo := 100000; amt_hi := 250000;
      when '250k-plus' then amt_lo := 250000; amt_hi := null;
      else null;
    end case;
  end if;

  st := upper(coalesce(nullif(trim(d.business ->> 'state'), ''), cf.state));
  -- Industry: the full application's label, else the quick-apply answer spelled out the same
  -- way (application-details.ts QUICK_INDUSTRY), so a short id like 'auto' can't match an
  -- excluded term such as 'auto sales'.
  ind := lower(coalesce(
    nullif(trim(d.business ->> 'industry'), ''),
    case coalesce(a.answers ->> 'industry', cf.industry)
      when 'restaurant' then 'Restaurant or bar'
      when 'trucking' then 'Transportation or trucking'
      when 'construction' then 'Construction or contracting'
      when 'retail' then 'Retail store'
      when 'beauty' then 'Beauty, salon or barber'
      when 'auto' then 'Auto repair'
      when 'medical' then 'Healthcare, medical or dental'
      when 'other' then null
      else nullif(trim(a.answers ->> 'industry'), '')
    end
  ));

  -- Open positions: balances still owed on another advance.
  -- The count shown on the file, so the two can't disagree.
  select p.used into pos from public._open_positions(_application_id) p;

  -- Bank statements: the confirmed figures, else the computed ones. A shortfall only blocks
  -- when a person confirmed the figures or every statement reconciled; otherwise it is a check.
  select coalesce(s.confirmed, s.figures), (s.confirmed is not null)
  into sr, sr_trusted
  from public.statement_reports s where s.application_id = _application_id;
  if sr is not null then
    sr_trusted := sr_trusted or coalesce((sr ->> 'verified')::boolean, false);
    sr_months := nullif(public._num(sr ->> 'months'), 0);
    neg := public._num(sr ->> 'negative_days');
    dcount := public._num(sr ->> 'avg_deposit_count');
    hold := public._num(sr ->> 'holdback');
  end if;

  -- Ownership: what the owners on the application hold together.
  select sum(public._num(o ->> 'ownership')) into own
  from jsonb_array_elements(coalesce(d.owners, '[]'::jsonb)) o
  where public._num(o ->> 'ownership') between 0 and 100;
  own := coalesce(own, cf.ownership_pct);

  for f in select * from public.funders where active order by name loop
    b := '{}';
    c := '{}';

    if f.submission_email is null or f.submission_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      b := array_append(b, ('no submission email on the funder')::text);
    end if;

    if f.min_monthly_deposits is not null then
      if dep_lo is null then
        c := array_append(c, (format('no monthly deposits on file (minimum $%s)', to_char(f.min_monthly_deposits, 'FM999,999,999')))::text);
      elsif dep_lo >= f.min_monthly_deposits then
        null;
      elsif dep_hi is not null and dep_hi < f.min_monthly_deposits then
        b := array_append(b, (format('deposits under the $%s monthly minimum', to_char(f.min_monthly_deposits, 'FM999,999,999')))::text);
      else
        c := array_append(c, (format('deposits may be under the $%s monthly minimum: check the statements', to_char(f.min_monthly_deposits, 'FM999,999,999')))::text);
      end if;
    end if;

    if f.min_months_in_business is not null then
      if tib_lo is null then
        c := array_append(c, (format('no time in business on file (minimum %s months)', f.min_months_in_business))::text);
      elsif tib_lo >= f.min_months_in_business then
        null;
      elsif tib_hi is not null and tib_hi < f.min_months_in_business then
        b := array_append(b, (format('under %s months in business', f.min_months_in_business))::text);
      else
        c := array_append(c, (format('may be under %s months in business', f.min_months_in_business))::text);
      end if;
    end if;

    if f.min_credit_score is not null then
      if fico_lo is null then
        c := array_append(c, (format('no credit score on file (minimum %s)', f.min_credit_score))::text);
      elsif fico_lo >= f.min_credit_score then
        null;
      elsif fico_hi is not null and fico_hi < f.min_credit_score then
        b := array_append(b, (format('credit under %s', f.min_credit_score))::text);
      else
        c := array_append(c, (format('credit may be under %s', f.min_credit_score))::text);
      end if;
    end if;

    if f.min_amount is not null and amt_hi is not null and amt_hi < f.min_amount then
      b := array_append(b, (format('asks for less than the $%s minimum', to_char(f.min_amount, 'FM999,999,999')))::text);
    end if;
    if f.max_amount is not null and amt_lo is not null and amt_lo > f.max_amount then
      b := array_append(b, (format('asks for more than the $%s maximum', to_char(f.max_amount, 'FM999,999,999')))::text);
    end if;

    if st is not null and exists (select 1 from unnest(f.states_excluded) s where upper(trim(s)) = st) then
      b := array_append(b, (format('does not fund in %s', st))::text);
    elsif st is null and coalesce(array_length(f.states_excluded, 1), 0) > 0 then
      c := array_append(c, ('no business state on file')::text);
    end if;

    if ind is not null and exists (
      select 1 from unnest(f.industries_excluded) x
      where length(trim(x)) > 0 and (ind like '%' || lower(trim(x)) || '%' or lower(trim(x)) like '%' || ind || '%')
    ) then
      b := array_append(b, (format('does not fund %s', ind))::text);
    end if;

    if f.max_positions is not null then
      if pos is null then
        c := array_append(c, (format('open positions unknown (maximum %s)', f.max_positions))::text);
      elsif pos > f.max_positions then
        b := array_append(b, (format('%s open positions, maximum %s', pos, f.max_positions))::text);
      end if;
    end if;

    if f.max_negative_days is not null then
      if neg is null then
        c := array_append(c, (format('negative days unknown: check the statements (maximum %s a month)', f.max_negative_days))::text);
      elsif neg <= f.max_negative_days then
        null;
      elsif sr_months is not null and neg / sr_months > f.max_negative_days then
        if sr_trusted then
          b := array_append(b, (format('about %s negative days a month, maximum %s', round(neg / sr_months, 1), f.max_negative_days))::text);
        else
          c := array_append(c, (format('about %s negative days a month, maximum %s: statements not confirmed', round(neg / sr_months, 1), f.max_negative_days))::text);
        end if;
      else
        c := array_append(c, (format('%s negative days over %s months: check no month has more than %s', neg, coalesce(sr_months, 0), f.max_negative_days))::text);
      end if;
    end if;

    if f.min_deposit_count is not null then
      if dcount is null then
        c := array_append(c, (format('deposit count unknown: check the statements (minimum %s a month)', f.min_deposit_count))::text);
      elsif dcount >= f.min_deposit_count then
        null;
      elsif sr_trusted then
        b := array_append(b, (format('about %s deposits a month, minimum %s', dcount, f.min_deposit_count))::text);
      else
        c := array_append(c, (format('about %s deposits a month, minimum %s: statements not confirmed', dcount, f.min_deposit_count))::text);
      end if;
    end if;

    if f.max_holdback_pct is not null then
      if hold is null then
        c := array_append(c, (format('holdback unknown: check the statements (maximum %s%%)', trim_scale(f.max_holdback_pct)))::text);
      elsif hold * 100 <= f.max_holdback_pct then
        null;
      elsif sr_trusted then
        b := array_append(b, (format('open positions take about %s%% of revenue, maximum %s%%', round(hold * 100), trim_scale(f.max_holdback_pct)))::text);
      else
        c := array_append(c, (format('open positions may take about %s%% of revenue, maximum %s%%: statements not confirmed', round(hold * 100), trim_scale(f.max_holdback_pct)))::text);
      end if;
    end if;

    if f.min_ownership_pct is not null then
      if own is null then
        c := array_append(c, (format('ownership not on file (minimum %s%%)', trim_scale(f.min_ownership_pct)))::text);
      elsif own < f.min_ownership_pct then
        b := array_append(b, (format('owners on the application hold %s%%, minimum %s%%', trim_scale(own), trim_scale(f.min_ownership_pct)))::text);
      end if;
    end if;

    funder_id := f.id;
    funder_name := f.name;
    submission_email := f.submission_email;
    auto_send := f.auto_send;
    already_sent := exists (
      select 1 from public.submissions s where s.application_id = _application_id and s.funder_id = f.id
    );
    eligible := coalesce(array_length(b, 1), 0) = 0;
    blockers := b;
    checks := c;
    return next;
  end loop;
end;
$$;
revoke all on function public._funder_matches(uuid) from public, anon, authenticated;
grant execute on function public._funder_matches(uuid) to service_role;

notify pgrst, 'reload schema';
commit;
