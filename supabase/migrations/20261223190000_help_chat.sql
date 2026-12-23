-- The website's help chat answered by Claude (Asad, 2026-12-23).
--
-- Until now the helper on the marketing pages only matched words to answers written ahead of time.
-- /api/help-chat (src/lib/help-chat.server.ts) asks Claude instead, on Lamp's own Anthropic key.
-- Anyone can type there, so the database decides, before any money is spent, whether a question may
-- go to Claude:
--   * a monthly limit in dollars, its own budget, apart from the Today list and the statement
--     reader (help_chat_settings.monthly_cap_usd, 50 to start; an admin changes it on Staff > AI
--     activity);
--   * at most a fifth of it in one day, so one busy or hostile day can't use up the month;
--   * per visitor: 30 answers a conversation, 30 an hour and 80 a day from one network.
-- Past a limit the page shows its prepared answers; nobody is left without a reply. A question is
-- booked at a set price before Claude is called and corrected to the real cost afterwards, so many
-- questions at once can't slip past the limit together.
--
-- Conversations are kept for Lamp's admins for 180 days, then their words are deleted. The network
-- address is kept only as a salted hash, for two days, to count the limits. Visitors read nothing
-- back, and only Lamp's server (service_role) touches these tables.
--
-- Until this has run, the chat keeps its prepared answers. Safe to run more than once. Changes no
-- existing table, policy or data.

-- ---------- 1. tables ----------
create table if not exists public.help_chat_settings (
  id boolean primary key default true check (id),
  is_on boolean not null default true,
  monthly_cap_usd numeric(8, 2) not null default 50 check (monthly_cap_usd between 0 and 5000),
  -- mixed into the network hash, so a hash can't be turned back into an address
  salt uuid not null default gen_random_uuid(),
  -- the month (first day, UTC) admins were last told the budget was running low, and used up
  told_near date,
  told_used date,
  updated_by text check (updated_by is null or char_length(updated_by) <= 120),
  updated_at timestamptz not null default now()
);
insert into public.help_chat_settings (id) values (true) on conflict (id) do nothing;

create table if not exists public.help_chats (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  -- the marketing page the conversation started on
  page text check (page is null or char_length(page) <= 80),
  created_at timestamptz not null default now(),
  last_at timestamptz not null default now()
);
create index if not exists help_chats_last_idx on public.help_chats (last_at desc);

create table if not exists public.help_chat_turns (
  id bigint generated always as identity primary key,
  -- null once the conversation is deleted: the row stays for the month's spending, without words
  chat_id uuid references public.help_chats (id) on delete set null,
  question text not null check (char_length(question) <= 600),
  answer text check (answer is null or char_length(answer) <= 2000),
  -- what the answer showed under it (a cost, which products may fit), for the admin's view
  cards jsonb,
  -- pending: Claude is answering. ai: Claude answered. prepared: a limit or the switch sent the
  -- visitor to the page's prepared answers. failed: Claude was asked and the prepared answer shown.
  state text not null check (state in ('pending', 'ai', 'prepared', 'failed')),
  reason text check (reason is null or char_length(reason) <= 300),
  network text,
  model text,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cache_read_tokens integer not null default 0,
  cache_write_tokens integer not null default 0,
  cost_usd numeric(10, 4) not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists help_chat_turns_chat_idx on public.help_chat_turns (chat_id, id);
create index if not exists help_chat_turns_created_idx on public.help_chat_turns (created_at);
create index if not exists help_chat_turns_network_idx
  on public.help_chat_turns (network, created_at) where network is not null;

alter table public.help_chat_settings enable row level security;
alter table public.help_chats enable row level security;
alter table public.help_chat_turns enable row level security;
revoke all on public.help_chat_settings, public.help_chats, public.help_chat_turns
  from anon, authenticated;
grant all on public.help_chat_settings, public.help_chats, public.help_chat_turns to service_role;

-- ---------- 2. spending ----------
/** What the help chat has cost since a moment, questions still being answered included. */
create or replace function public.help_chat_spent(_since timestamptz)
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(cost_usd), 0) from public.help_chat_turns where created_at >= _since;
$$;
revoke all on function public.help_chat_spent(timestamptz) from public, anon, authenticated;
grant execute on function public.help_chat_spent(timestamptz) to service_role;

-- ---------- 3. a question comes in ----------
/**
 * Saves a visitor's question and says whether it may go to Claude. _ai is false when Lamp has no
 * key or the server's switch is off. Returns { saved, ai, reason, turn, history }: history is the
 * conversation so far, as Claude answered it, oldest first.
 */
create or replace function public.help_chat_begin(
  _token_hash text,
  _ip text,
  _question text,
  _page text,
  _ai boolean,
  _reserve numeric
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  s public.help_chat_settings;
  c public.help_chats;
  net text;
  why text;
  month_start timestamptz := date_trunc('month', now() at time zone 'utc') at time zone 'utc';
  day_start timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  past jsonb;
  turn bigint;
begin
  if _token_hash is null or _token_hash !~ '^[0-9a-f]{64}$'
     or char_length(trim(coalesce(_question, ''))) not between 1 and 600
     or _reserve is null or _reserve < 0 then
    raise exception 'bad_request' using errcode = 'invalid_parameter_value';
  end if;
  -- one at a time, so each question counts the ones before it
  perform pg_advisory_xact_lock(hashtext('help_chat'));
  select * into s from public.help_chat_settings where id;

  -- housekeeping: network hashes go after two days, words after 180
  update public.help_chat_turns set network = null
    where network is not null and created_at < now() - interval '2 days';
  update public.help_chat_turns t set question = '', answer = null, cards = null
    from public.help_chats h
    where h.id = t.chat_id and h.last_at < now() - interval '180 days';
  delete from public.help_chats where last_at < now() - interval '180 days';

  -- visitors whose address the host didn't pass on share one count
  net := encode(sha256(convert_to(
    s.salt::text || public._ip_key(left(coalesce(nullif(trim(_ip), ''), 'none'), 64)), 'UTF8')), 'hex');
  -- a flood is not even saved
  if (select count(*) from public.help_chat_turns
      where network = net and created_at > now() - interval '1 day') >= 200 then
    return jsonb_build_object('saved', false, 'ai', false, 'reason', 'visitor_limit');
  end if;

  select * into c from public.help_chats where token_hash = _token_hash;
  if not found then
    insert into public.help_chats (token_hash, page) values (_token_hash, left(_page, 80))
      returning * into c;
  end if;

  if not coalesce(_ai, false) or not s.is_on then
    why := 'off';
  elsif (select count(*) from public.help_chat_turns
         where chat_id = c.id and state <> 'prepared') >= 30 then
    why := 'chat_limit';
  elsif (select count(*) from public.help_chat_turns
         where network = net and state <> 'prepared'
           and created_at > now() - interval '1 hour') >= 30
     or (select count(*) from public.help_chat_turns
         where network = net and state <> 'prepared'
           and created_at > now() - interval '1 day') >= 80 then
    why := 'visitor_limit';
  elsif public.help_chat_spent(month_start) + _reserve > s.monthly_cap_usd then
    why := 'month_limit';
  elsif public.help_chat_spent(day_start) + _reserve > greatest(s.monthly_cap_usd / 5, _reserve) then
    why := 'day_limit';
  end if;

  -- the last ten answers are plenty to follow a conversation
  select coalesce(jsonb_agg(jsonb_build_object('question', h.question, 'answer', h.answer)
                            order by h.id), '[]'::jsonb)
    into past
    from (select id, question, answer from public.help_chat_turns
          where chat_id = c.id and state = 'ai' order by id desc limit 10) h;

  insert into public.help_chat_turns (chat_id, question, state, reason, network, cost_usd)
    values (c.id, trim(_question), case when why is null then 'pending' else 'prepared' end, why,
            net, case when why is null then _reserve else 0 end)
    returning id into turn;
  update public.help_chats set last_at = now() where id = c.id;
  return jsonb_build_object('saved', true, 'ai', why is null, 'reason', why, 'turn', turn,
                            'history', past);
end;
$$;
revoke all on function public.help_chat_begin(text, text, text, text, boolean, numeric)
  from public, anon, authenticated;
grant execute on function public.help_chat_begin(text, text, text, text, boolean, numeric)
  to service_role;

-- ---------- 4. the answer goes out ----------
/**
 * Saves the answer and what it really cost. The first time in a month the spending passes 80% of
 * the limit, and the first time it is used up, Lamp's admins get a notification.
 */
create or replace function public.help_chat_finish(
  _turn bigint,
  _ok boolean,
  _answer text,
  _cards jsonb,
  _reason text,
  _model text,
  _input integer,
  _output integer,
  _cache_read integer,
  _cache_write integer,
  _cost numeric
)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  s public.help_chat_settings;
  this_month date := date_trunc('month', now() at time zone 'utc')::date;
  spent numeric;
  used boolean;
begin
  update public.help_chat_turns set
    state = case when _ok then 'ai' else 'failed' end,
    answer = left(_answer, 2000),
    cards = _cards,
    reason = left(_reason, 300),
    model = _model,
    input_tokens = coalesce(_input, 0),
    output_tokens = coalesce(_output, 0),
    cache_read_tokens = coalesce(_cache_read, 0),
    cache_write_tokens = coalesce(_cache_write, 0),
    cost_usd = greatest(coalesce(_cost, 0), 0)
  where id = _turn and state = 'pending';
  if not found then
    return;
  end if;

  -- telling the admins never gets in the way of saving the answer
  begin
    select * into s from public.help_chat_settings where id for update;
    spent := public.help_chat_spent(this_month::timestamp at time zone 'utc');
    -- the limit stops a question it can't fully cover, so the last few cents count as used
    used := spent >= s.monthly_cap_usd - 0.1;
    if s.monthly_cap_usd <= 0 or spent < s.monthly_cap_usd * 0.8
       or (used and s.told_used is not distinct from this_month)
       or (not used and s.told_near is not distinct from this_month) then
      return;
    end if;
    update public.help_chat_settings set
      told_near = this_month,
      told_used = case when used then this_month else told_used end
    where id;
    perform public.notify(
      u.user_id, 'announcement',
      case when used then 'The website help chat has used up this month''s AI budget'
           else 'The website help chat has used 80% of this month''s AI budget' end,
      case when used
        then 'Visitors get the prepared answers until the 1st, or until an admin raises the limit on Staff > AI activity.'
        else 'When the $' || trim(to_char(s.monthly_cap_usd, 'FM999990'))
             || ' limit is reached, visitors get the prepared answers. An admin can raise it on Staff > AI activity.' end,
      '/staff?view=ai', null)
    from (select distinct user_id from public.user_roles where role = 'admin') u;
  exception when others then
    raise warning 'help_chat_finish: could not tell the admins (%)', sqlerrm;
  end;
end;
$$;
revoke all on function public.help_chat_finish(
  bigint, boolean, text, jsonb, text, text, integer, integer, integer, integer, numeric)
  from public, anon, authenticated;
grant execute on function public.help_chat_finish(
  bigint, boolean, text, jsonb, text, text, integer, integer, integer, integer, numeric)
  to service_role;

-- ---------- 5. deleting a conversation ----------
/** Deletes a conversation's words for good. What it cost stays, or the budget would open again. */
create or replace function public.help_chat_delete(_chat uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  update public.help_chat_turns set question = '', answer = null, cards = null, network = null
    where chat_id = _chat;
  delete from public.help_chats where id = _chat;
  return found;
end;
$$;
revoke all on function public.help_chat_delete(uuid) from public, anon, authenticated;
grant execute on function public.help_chat_delete(uuid) to service_role;

notify pgrst, 'reload schema';
