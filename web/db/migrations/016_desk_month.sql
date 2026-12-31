-- The owner's desk in four steps (start, read, review, finish), and the Sources page.
-- The website still changes nothing directly: it can only call the functions below, and each one checks its own rules.
set search_path = tracker;

-- Sources -------------------------------------------------------------------------------------------------------
alter table source
  add column covers text,        -- what it is good for, in a few words
  add column terms_say text,     -- our own short reading of its terms
  add column how_we_keep text,
  add column needs_first text,   -- why it is still off, such as a free account
  add column due_months smallint[] not null default '{}' check (due_months <@ '{1,2,3,4,5,6,7,8,9,10,11,12}'::smallint[]), -- for a source read a few times a year
  add column due_next date check (is_month(due_next)), -- for a source read when something new appears
  add column terms_changed_on date, -- nothing is read until the terms are checked again
  add column may_ask boolean not null default false, -- the few sites whose owners could give written permission
  add column permission_by text, add column permission_on date, add column permission_covers text,
  add constraint permission_is_complete check (num_nonnulls(permission_by, permission_on, permission_covers) in (0, 3)
    and (permission_by is null or (may_ask and has_text(permission_by) and has_text(permission_covers))));

-- The desk keeps one note for each source in a month. Older notes, taken from the approved screens, can be several for one source.
alter table reading_note add column desk_note text generated always as (case when run_id like '%:reading' then source_id || ' ' || run_id end) stored,
  add constraint one_desk_note_per_source_and_month unique (desk_note);

-- Themes the monthly run would like to change. Nothing happens until the owner approves. ----------------------------
create table theme_proposal (
  id bigint generated always as identity primary key,
  issue_id date not null references issue,
  kind text not null check (kind in ('joined', 'merged', 'split', 'left')),
  themes text[] not null check (cardinality(themes) > 0), -- joined: the new one. merged: the one that stays, then the rest. split: the old one, then the new ones
  title text not null check (has_text(title)),
  reason text not null check (has_text(reason)),
  decision text not null default 'waiting' check (decision in ('waiting', 'approved', 'kept')),
  decided_on date,
  check ((decision = 'waiting') = (decided_on is null)),
  check (cardinality(themes) > 1 or kind in ('joined', 'left'))
);
create function guard_proposal() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
begin
  if not is_owner() then raise exception 'Only the owner decides about themes' using errcode = 'insufficient_privilege'; end if;
  if old.decision = 'approved' or (to_jsonb(new) - '{decision,decided_on}'::text[]) is distinct from (to_jsonb(old) - '{decision,decided_on}'::text[]) then
    raise exception 'A proposal is decided, never edited' using errcode = 'restrict_violation';
  end if;
  return new;
end $$;
create function check_proposal() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
begin
  if (select count(*) from theme where id = any (new.themes) and state <> 'retired') <> cardinality(new.themes) then
    raise exception 'A proposal names themes that are there' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger names before insert on theme_proposal for each row execute function check_proposal();
create trigger guard before update on theme_proposal for each row execute function guard_proposal();
create trigger open_month before insert or update on theme_proposal for each row execute function guard_open_month();

-- One clock for every rule about time. Only the tests ever replace it.
create function clock() returns timestamptz language sql stable return now();
create or replace function today() returns date language sql stable return (clock() at time zone 'Pacific/Auckland')::date;

-- Small helpers -------------------------------------------------------------------------------------------------
-- A month closes by itself on day 8 of the next one, at 18:00 in New Zealand.
create function closes_at(month date) returns timestamptz language sql stable
  return (month + interval '1 month 7 days 18 hours') at time zone 'Pacific/Auckland';

-- The month the desk works on: the oldest one still open, or the one after the last finished one.
-- It looks the month up itself, because the website's role cannot open the table.
create function desk_month() returns date language sql stable security definer set search_path = tracker, pg_temp as $$
  select coalesce((select min(month) from issue where frozen_at is null), (select (max(month) + interval '1 month')::date from issue), date_trunc('month', today())::date)
$$;

-- Themes readers follow: not retired, with a prediction the owner has published.
create function themes_followed() returns integer language sql stable security definer set search_path = tracker, pg_temp as $$
  select count(*)::int from theme t where state <> 'retired' and exists (select from claim where theme_id = t.id and published_at is not null and replaced_at is null)
$$;

create function must_be_open(wanted date) returns void language plpgsql stable set search_path = tracker, pg_temp as $$
begin
  if wanted is distinct from desk_month() or exists (select from issue where month = wanted and frozen_at is not null) or clock() >= closes_at(wanted) then
    raise exception 'This month is already finished' using errcode = 'check_violation';
  end if;
end $$;

create function is_due(s source, wanted date) returns boolean language sql stable set search_path = tracker, pg_temp as $$
  select s.lane = 'person_only' and s.stopped_on is null and s.switched_on and case s.read_every
    when 'month' then true
    when 'when_new' then s.due_next is not distinct from wanted
    else extract(month from wanted)::smallint = any (s.due_months) end
$$;

-- What the desk shows -------------------------------------------------------------------------------------------
create view desk.month as
  select m.month::text, i.month is not null as in_use, closes_at(m.month) as closes_at, m.month <= today() as may_start,
         exists (select from run where kind = 'reading' and covers_month = m.month) as started,
         (select value::int from setting where name = 'month_cap_cents') as agent_cap_cents,
         (select value = 'true' from setting where name = 'auto_add_paused') as adding_paused,
         not exists (select from issue where frozen_at is not null) as first_month
  from (select desk_month() as month) m left join issue i on i.month = m.month;

-- The reading list. Notes are the owner's own words.
create view desk.reading as
  select s.id, s.name, s.publisher, s.url, s.read_every, s.reading_order, m.month::text, n.draft, n.title, n.published::text, n.what_they_found, n.how_they_know, n.why_it_matters, n.nothing_new, n.skipped, n.saved_at,
         (select jsonb_build_object('title', b.title, 'found', b.what_they_found, 'month', r.covers_month) from reading_note b join run r on r.id = b.run_id
           where b.source_id = s.id and not b.draft and not b.nothing_new and not b.skipped and r.covers_month < m.month order by r.covers_month desc limit 1) as last_note
  from (select desk_month() as month) m join source s on is_due(s, m.month)
  left join reading_note n on n.source_id = s.id and n.run_id = to_char(m.month, 'YYYY-MM') || ':reading';
-- Word-for-word quotes, apart from the notes. Only the desk opens this, and no agent can.
create view desk.quotes as
  select n.source_id as id, q.quote from reading_quote q join reading_note n on n.id = q.note_id where n.run_id = to_char(desk_month(), 'YYYY-MM') || ':reading';

create view desk.signals as
  select d.*, i.kind, r.final_level::text as level, r.held_reason as rating_held, i.review_state::text, i.review_state = 'not_yet_reviewed' as waiting,
         case when i.review_state in ('lowered', 'rejected') then coalesce(r.override_reason, i.owner_note) end as reason
  from item i left join item_rating r on r.id = i.current_rating_id
  join lateral (select i.id, i.title, i.organisation, i.event_date::text, i.whats_new, case when i.status = 'candidate' then i.owner_note end as held_back,
    (select jsonb_agg(jsonb_build_object('finding', e.finding, 'figure', e.figure, 'unit', e.unit, 'publisher', p.publisher, 'url', e.url) order by e.id) from evidence e join source p on p.id = e.source_id
       where e.item_id = i.id and e.check_result = 'passed' and not exists (select from evidence x where x.id = e.id and x.revision > e.revision)) as evidence) d on true
  where i.merged_into is null and i.whats_new is not null and i.status in ('candidate', 'listed', 'provisional', 'live') and i.review_state = 'not_yet_reviewed';

-- Every theme that moved this month, and each signal behind the move.
create view desk.chances as
  select t.id, t.name, a.sort_order, a.id as area, c.id as claim, o.before, o.after, o.enough,
         (select jsonb_agg(jsonb_build_object('id', g.id, 'title', coalesce(i.title, e.finding), 'publisher', p.publisher, 'direction', g.direction, 'taken_out', g.removed_in is not null, 'reason', g.removed_reason, 'applied', f.applied) order by g.id)
            from signal g join evidence e on (e.id, e.revision) = (g.evidence_id, g.evidence_revision) join source p on p.id = e.source_id left join item i on i.id = e.item_id
            left join origin_effect f on f.claim_id = c.id and f.issue_id = o.issue_id and f.signal_id = g.id
            where g.claim_id = c.id and (g.issue_id = o.issue_id or g.removed_in = o.issue_id)) as signals
  from theme t join area a on a.id = t.area_id join claim c on c.theme_id = t.id and c.published_at is not null and c.replaced_at is null
  join outlook o on o.claim_id = c.id and o.issue_id = desk_month() where t.state <> 'retired';

create view desk.proposals as
  select p.id, p.kind, p.title, p.reason, p.decision, themes_followed() as followed,
         (select jsonb_agg(jsonb_build_object('name', t.name, 'claim', c.wording, 'start', c.starting_outlook, 'reasons', c.starting_reasons) order by array_position(p.themes, t.id))
            from theme t left join lateral (select * from claim where theme_id = t.id and replaced_at is null order by id desc limit 1) c on true where t.id = any (p.themes)) as themes
  from theme_proposal p where p.issue_id = desk_month();

create view desk.finds as
  select l.id, l.title, l.publisher, l.url, l.published::text, l.reason, l.terms_result, l.terms_url, l.terms_clause, l.decision, l.decided_by, s.stopped_on is not null as stopped, l.source_id
  from lead l join run r on r.id = l.run_id left join source s on s.id = l.source_id where l.decision = 'waiting' or r.covers_month = desk_month();

-- Documents the limit left unread.
create view desk.unread as
  select d.id, d.title, d.url, s.publisher, d.carried_to is not null as added from document d join source s on s.id = d.source_id join run r on r.id = d.run_id
  where d.read_state = 'unread' and r.covers_month = desk_month() and r.state in ('finished', 'stopped');

create view desk.sources as
  select id, name, publisher, url, covers, terms_say, how_we_keep, needs_first, basis, terms_url, terms_checked::text, (terms_checked + 92)::text as check_by, terms_changed_on is not null as terms_changed,
         stopped_on::text, lane, adapter is not null as connected, may_ask, permission_by, permission_on::text, permission_covers, found_by, new_until >= today() as is_new, read_every, switched_on,
         case when needs_first is not null then 'off' when lane = 'person_only' then 'you' when lane = 'ask_first' then 'start' when lane = 'open' then 'automatic' end as how
  from source
  -- A page that is only cited by an older figure is not a source: nobody agreed to it, and nothing reads it.
  where lane = 'person_only' or needs_first is not null or (terms_checked is not null and (lane = 'open' or clearance <> 'none'));

-- What recalculating a chance reads: the same rows the monthly run reads, and nothing about who said what.
create view desk.claim as select id, starting_outlook, published_at, replaced_at, answer, starts_on from claim;
create view desk.issue as select month from issue;
create view desk.outlook as select claim_id, issue_id, version from outlook;
create view desk.outlook_version as select id, rules, added_on from outlook_version;
create view desk.signal as select id, origin_id, direction, bearing, vendor, issue_id, removed_in, claim_id, evidence_id, evidence_revision from signal;
create view desk.evidence as select id, revision, proof from evidence;
create view desk.counted_origin as select claim_id, origin_id from counted_origin;

-- What the desk can do ------------------------------------------------------------------------------------------

-- Pressing twice is safe: the run's name comes from the month.
create function desk.start_month() returns boolean language plpgsql security definer set search_path = tracker, pg_temp as $$
declare wanted date := desk_month(); made integer;
begin
  perform must_be_open(wanted);
  if wanted > today() then raise exception 'That month has not begun yet' using errcode = 'check_violation'; end if;
  insert into issue (month) values (wanted) on conflict do nothing;
  insert into run (kind, covers_month, started_on, cap_cents, step) values ('reading', wanted, today(), 0, 'The owner is reading') on conflict (id) do nothing;
  get diagnostics made = row_count;
  return made = 1;
end $$;

-- how: draft, note, nothing_new or skipped. The quote goes to its own table.
create function desk.save_note(source_id text, how text, title text, published date, finding text, know text, why text, quote text) returns void language plpgsql security definer set search_path = tracker, pg_temp as $$
#variable_conflict use_variable
declare wanted date := desk_month(); which text := to_char(desk_month(), 'YYYY-MM') || ':reading'; note bigint; s source;
begin
  perform must_be_open(wanted);
  if how is null or how not in ('draft', 'note', 'nothing_new', 'skipped') then raise exception 'That cannot be done here' using errcode = 'check_violation'; end if;
  select * into s from source x where x.id = source_id;
  if s.id is null or not is_due(s, wanted) then raise exception 'That source is not on this month’s list' using errcode = 'no_data_found'; end if;
  if not exists (select from run where id = which) then raise exception 'Start the month first' using errcode = 'check_violation'; end if;
  if exists (select from reading_note n join evidence e on e.reading_note_id = n.id where n.source_id = source_id and n.run_id = which) then
    raise exception 'This note is already in use, so it cannot change' using errcode = 'check_violation';
  end if;
  if how = 'note' and not (has_text(title) and published is not null and has_text(finding) and has_text(know) and has_text(why)) then
    raise exception 'Fill in every part of the note' using errcode = 'check_violation';
  end if;
  if published > today() then raise exception 'The date is in the future' using errcode = 'check_violation'; end if;
  insert into reading_note as n (source_id, run_id, draft, title, published, what_they_found, how_they_know, why_it_matters, nothing_new, skipped, saved_at)
    values (source_id, which, how = 'draft', title, published, finding, know, why, how = 'nothing_new', how = 'skipped', case when how <> 'draft' then now() end)
    on conflict on constraint one_desk_note_per_source_and_month do update set draft = excluded.draft, title = excluded.title, published = excluded.published, what_they_found = excluded.what_they_found,
      how_they_know = excluded.how_they_know, why_it_matters = excluded.why_it_matters, nothing_new = excluded.nothing_new, skipped = excluded.skipped, saved_at = excluded.saved_at
    returning n.id into note;
  delete from reading_quote q where q.note_id = note;
  if has_text(quote) then insert into reading_quote values (note, quote); end if;
end $$;

-- Taking a signal out clears the month's chance for that theme. The same step must then work it out again, or nothing is saved.
create function desk.take_out(wanted bigint, reason text) returns text language plpgsql security definer set search_path = tracker, pg_temp as $$
declare g signal; m date := desk_month();
begin
  perform must_be_open(m);
  if not coalesce(has_text(reason), false) then raise exception 'Give a reason' using errcode = 'check_violation'; end if;
  update signal set removed_in = m, removed_reason = btrim(reason) where id = wanted and removed_in is null and issue_id <= m returning * into g;
  if g.id is null then raise exception 'There is no such signal' using errcode = 'no_data_found'; end if;
  delete from outlook where claim_id = g.claim_id and issue_id = m;
  return g.claim_id;
end $$;
create function desk.put_back(wanted bigint) returns text language plpgsql security definer set search_path = tracker, pg_temp as $$
declare g signal; m date := desk_month();
begin
  perform must_be_open(m);
  update signal set removed_in = null, removed_reason = null where id = wanted and removed_in = m returning * into g;
  if g.id is null then raise exception 'There is no such signal' using errcode = 'no_data_found'; end if;
  delete from outlook where claim_id = g.claim_id and issue_id = m;
  return g.claim_id;
end $$;

-- Stores a chance that code worked out. It is refused unless it follows from the month before and from this theme's own signals,
-- so no screen, and no fault in one, can type a chance.
create function desk.save_outlook(claim text, version text, step jsonb) returns void language plpgsql security definer set search_path = tracker, pg_temp as $$
#variable_conflict use_variable
declare m date := desk_month(); rules jsonb; total double precision; expected double precision; e jsonb; g signal; was double precision := (step ->> 'before')::float; lowest float; highest float;
begin
  perform must_be_open(m);
  if exists (select from outlook o where o.claim_id = claim and o.issue_id = m) then raise exception 'Take a signal out or put one back first' using errcode = 'check_violation'; end if;
  select v.rules into rules from outlook_version v where v.id = version and v.id = (select id from outlook_version order by added_on desc, id desc limit 1);
  if rules is null then raise exception 'Only the newest version of the weights is used' using errcode = 'check_violation'; end if;
  select coalesce(sum(ln((x ->> 'applied')::float)), 0) into total from jsonb_array_elements(step -> 'effects') x;
  lowest := (rules ->> 'lowest')::float; highest := (rules ->> 'highest')::float;
  if abs(total) > ln((rules ->> 'monthCeiling')::float) + 1e-9 then raise exception 'The chance moved more than one month allows' using errcode = 'check_violation'; end if;
  expected := case when total = 0 then was else least(highest, greatest(lowest, 1 / (1 + exp(-(ln(was / (1 - was)) + total))))) end;
  if abs(expected - (step ->> 'after')::float) > 1e-9 then raise exception 'The chance does not follow from its signals' using errcode = 'check_violation'; end if;
  insert into outlook (claim_id, issue_id, version, before, after, low, high, independent, enough, working)
    values (claim, m, version, was, (step ->> 'after')::float, (step ->> 'low')::float, (step ->> 'high')::float, (step ->> 'independent')::int, (step ->> 'independent')::int >= (rules ->> 'enough')::int, step -> 'working');
  for e in select * from jsonb_array_elements(step -> 'effects') loop
    if e ->> 'signal' is not null then
      select * into g from signal s where s.id = (e ->> 'signal')::bigint;
      if g.claim_id is distinct from claim or g.removed_in is not null or g.origin_id <> (e ->> 'origin')::bigint or coalesce(g.issue_id > m, false) then
        raise exception 'That signal does not count here' using errcode = 'check_violation';
      end if;
      if abs(ln((e ->> 'factor')::float)) > 2 * ln((select max(w::float) from jsonb_array_elements_text(rules -> 'weights') w)) + 1e-9 then raise exception 'That is more than one signal can weigh' using errcode = 'check_violation'; end if;
    elsif e ->> 'why' <> 'taken back' or not exists (select from signal s where s.claim_id = claim and s.origin_id = (e ->> 'origin')::bigint and s.removed_in = m) then
      raise exception 'That change has no signal behind it' using errcode = 'check_violation';
    end if;
    insert into origin_effect (claim_id, issue_id, origin_id, signal_id, why, factor, applied) values (claim, m, (e ->> 'origin')::bigint, (e ->> 'signal')::bigint, e ->> 'why', (e ->> 'factor')::float, (e ->> 'applied')::float);
  end loop;
end $$;

-- Accept, lower or reject one signal. Rejecting also takes its evidence out of every theme, and returns the themes to work out again.
create function desk.judge(wanted text, decision text, reason text, lower_to text) returns setof text language plpgsql security definer set search_path = tracker, pg_temp as $$
declare i item; r item_rating; made bigint; said text := nullif(btrim(coalesce(reason, '')), ''); g bigint;
begin
  perform must_be_open(desk_month());
  if decision is null or decision not in ('accepted', 'lowered', 'rejected') then raise exception 'Choose accept, lower or reject' using errcode = 'check_violation'; end if;
  if decision <> 'accepted' and said is null then raise exception 'Give a reason' using errcode = 'check_violation'; end if;
  select * into i from item where id = wanted and merged_into is null and status in ('candidate', 'listed', 'provisional', 'live') for update;
  if i.id is null then raise exception 'There is no such signal' using errcode = 'no_data_found'; end if;
  if i.review_state <> 'not_yet_reviewed' then raise exception 'You have already decided on this one' using errcode = 'check_violation'; end if;
  if decision = 'accepted' then
    update item set review_state = 'accepted', status = case when status = 'candidate' then 'listed' else status end, listing_checked_at = coalesce(listing_checked_at, now()) where id = i.id;
  elsif decision = 'lowered' then
    select * into r from item_rating where id = i.current_rating_id;
    if r.final_level is null then raise exception 'This signal has no rating to lower' using errcode = 'check_violation'; end if;
    if lower_to is null or lower_to::rating_level >= r.final_level then raise exception 'Choose a lower label than the one it has' using errcode = 'check_violation'; end if;
    insert into item_rating (item_id, run_id, rating_version, rated_by, reach, impact, effort, proof, need, reach_reason, impact_reason, effort_reason, confidence, rice, need_evidence, need_priority, need_score, level,
                             needs_proof, attack, attack_confirmed_on, attack_evidence_id, attack_confirmed_by, held_reason, blind_pair_id, level_override, override_reason)
      values (r.item_id, r.run_id, r.rating_version, 'owner', r.reach, r.impact, r.effort, r.proof, r.need, r.reach_reason, r.impact_reason, r.effort_reason, r.confidence, r.rice, r.need_evidence, r.need_priority, r.need_score, r.level,
              r.needs_proof, r.attack, r.attack_confirmed_on, r.attack_evidence_id, r.attack_confirmed_by, r.held_reason, r.blind_pair_id, lower_to::rating_level, said) returning id into made;
    insert into rating_evidence select made, part, evidence_id, evidence_revision from rating_evidence where rating_id = r.id;
    update item set current_rating_id = made, review_state = 'lowered' where id = i.id;
  else
    update item set status = 'rejected', review_state = 'rejected', owner_note = said where id = i.id;
    for g in select s.id from signal s join evidence e on (e.id, e.revision) = (s.evidence_id, s.evidence_revision) where e.item_id = i.id and s.removed_in is null and s.issue_id <= desk_month() loop
      return next desk.take_out(g, said);
    end loop;
  end if;
end $$;

create function desk.decide_theme(wanted bigint, approve boolean) returns void language plpgsql security definer set search_path = tracker, pg_temp as $$
declare p theme_proposal; m date := desk_month(); leaving text[]; joining text[];
begin
  perform must_be_open(m);
  select * into p from theme_proposal where id = wanted and issue_id = m for update;
  if p.id is null then raise exception 'There is no such proposal' using errcode = 'no_data_found'; end if;
  if p.decision = 'approved' then raise exception 'You have already decided on this one' using errcode = 'check_violation'; end if;
  update theme_proposal set decision = case when approve then 'approved' else 'kept' end, decided_on = today() where id = p.id;
  if not approve then return; end if;
  leaving := case p.kind when 'left' then p.themes when 'merged' then p.themes[2:] when 'split' then p.themes[1:1] else '{}' end;
  joining := case p.kind when 'joined' then p.themes when 'split' then p.themes[2:] else '{}' end;
  update theme set state = 'retired' where id = any (leaving);
  update theme_position set to_month = greatest(from_month, m) where theme_id = any (leaving) and to_month is null;
  if themes_followed() + cardinality(joining) > 12 then raise exception 'Twelve themes is the most. One has to leave first' using errcode = 'check_violation'; end if;
  update claim set published_at = now() where theme_id = any (joining) and published_at is null and replaced_at is null;
  update theme set state = 'live' where id = any (joining);
  insert into theme_change (month, kind, themes, reason, decided_by) values (m, p.kind, p.themes, p.reason, 'owner');
end $$;

-- follow, read_once, owner_reads or dismissed.
create function desk.decide_find(wanted bigint, choice text) returns void language plpgsql security definer set search_path = tracker, pg_temp as $$
declare l lead; host text; made text;
begin
  perform must_be_open(desk_month());
  if choice is null or choice not in ('follow', 'read_once', 'owner_reads', 'dismissed') then raise exception 'That cannot be done here' using errcode = 'check_violation'; end if;
  select * into l from lead where id = wanted for update;
  if l.id is null then raise exception 'There is no such find' using errcode = 'no_data_found'; end if;
  if l.decision <> 'waiting' then raise exception 'You have already decided on this one' using errcode = 'check_violation'; end if;
  host := lower(substring(l.url from '^https?://([^/:?#]+)'));
  if choice in ('follow', 'read_once') and (l.terms_result = 'barred' or exists (select from source where lane = 'person_only' and regexp_replace(host, '^www\.', '') = regexp_replace(lower(substring(url from '^https?://([^/:?#]+)')), '^www\.', ''))) then
    raise exception 'Its terms do not allow a machine to read it. You can read it yourself' using errcode = 'check_violation';
  end if;
  if choice = 'follow' and (l.terms_url is null or l.terms_result is null) then raise exception 'Its terms have to be checked before we follow it' using errcode = 'check_violation'; end if;
  made := left(trim(both '-' from regexp_replace(lower(l.publisher), '[^a-z0-9]+', '-', 'g')), 40);
  if made = '' then made := 'find-' || l.id; end if;
  if choice in ('follow', 'owner_reads') then
    if exists (select from source where id = made or publisher = l.publisher) then made := null; -- known already, so its own rule stays as it is
    elsif choice = 'follow' then
      insert into source (id, name, publisher, publisher_view, url, lane, clearance, cleared_by, cleared_on, basis, terms_url, terms_checked, allowed_hosts, route, found_by, read_every, new_until)
        values (made, l.publisher, l.publisher, 'press', 'https://' || host, 'ask_first', 'cleared', 'The owner', today(), 'You chose to follow it. Cleared for private, non-commercial use', l.terms_url, today(), array[host], 'single_page', 'scout', 'month', (today() + interval '1 month')::date);
    else
      insert into source (id, name, publisher, publisher_view, url, lane, route, storage_rule, found_by, read_every, due_next) values (made, l.publisher, l.publisher, 'press', 'https://' || host, 'person_only', 'owner_reads', 'notes_only', 'scout', 'when_new', desk_month());
    end if;
  end if;
  update lead set decision = choice, decided_by = 'owner', decided_on = today(), source_id = coalesce(made, source_id) where id = l.id;
end $$;

-- A link the owner found. It waits with the other finds, because its terms are not known yet.
create function desk.add_link(link text, note text) returns void language plpgsql security definer set search_path = tracker, pg_temp as $$
declare host text := lower(substring(link from '^https?://([^/:?#@\s]+\.[^/:?#@\s]+)([/?#]|$)')); made text;
begin
  if host is null or length(link) > 2000 then raise exception 'That does not look like a link' using errcode = 'check_violation'; end if;
  if not coalesce(has_text(note), false) then raise exception 'Give a reason' using errcode = 'check_violation'; end if;
  if exists (select from lead where url = link) then raise exception 'That link is here already' using errcode = 'check_violation'; end if;
  insert into run (kind, covers_month, cap_cents, state, step, finished_at) values ('owner', desk_month(), 0, 'finished', 'A link from the owner', now()) on conflict (id) do nothing;
  made := to_char(today(), 'YYYY-MM-DD') || ':owner';
  insert into lead (run_id, title, publisher, url, reason) values (made, regexp_replace(host, '^www\.', '') , regexp_replace(host, '^www\.', ''), link, btrim(note));
end $$;

create function desk.pause_adding(paused boolean) returns void language sql security definer set search_path = tracker, pg_temp as $$
  update setting set value = to_jsonb(paused) where name = 'auto_add_paused' and paused is not null
$$;

create function desk.carry(wanted bigint, carried boolean) returns void language plpgsql security definer set search_path = tracker, pg_temp as $$
declare m date := desk_month();
begin
  perform must_be_open(m);
  update document d set carried_to = case when carried then (m + interval '1 month')::date end from run r where d.id = wanted and r.id = d.run_id and r.covers_month = m and d.read_state = 'unread';
  if not found then raise exception 'There is no such document' using errcode = 'no_data_found'; end if;
end $$;

-- The five things that can be said about a source: stop, resume, terms_same, terms_changed, withdraw.
create function desk.mark_source(wanted text, what text) returns void language plpgsql security definer set search_path = tracker, pg_temp as $$
declare s source;
begin
  select * into s from source where id = wanted for update;
  if s.id is null then raise exception 'There is no such source' using errcode = 'no_data_found'; end if;
  if what = 'stop' then update source set stopped_on = today() where id = s.id;
  elsif what = 'resume' then update source set stopped_on = null where id = s.id;
  elsif what = 'terms_same' then update source set terms_checked = today(), terms_changed_on = null where id = s.id;
  elsif what = 'terms_changed' then update source set terms_changed_on = today() where id = s.id;
  elsif what = 'withdraw' and s.permission_by is not null then
    update source set lane = 'person_only', clearance = 'none', cleared_by = null, cleared_on = null, basis = null, route = 'owner_reads', storage_rule = 'notes_only', allowed_hosts = '{}',
      permission_by = null, permission_on = null, permission_covers = null where id = s.id;
  else raise exception 'That cannot be done here' using errcode = 'check_violation'; end if;
end $$;

-- Only with the company's written permission, and only for the few sites marked for it.
create function desk.clear_source(wanted text, who text, given date, covers text) returns void language plpgsql security definer set search_path = tracker, pg_temp as $$
#variable_conflict use_variable
declare s source;
begin
  select * into s from source x where x.id = wanted for update;
  if s.id is null or not s.may_ask or s.lane <> 'person_only' then raise exception 'This source always stays with you' using errcode = 'check_violation'; end if;
  if not coalesce(has_text(who) and has_text(covers), false) or given is null then raise exception 'Fill in all three first' using errcode = 'check_violation'; end if;
  if given > today() then raise exception 'The date is in the future' using errcode = 'check_violation'; end if;
  update source x set lane = 'ask_first', clearance = 'cleared', cleared_by = 'The owner', cleared_on = today(), basis = 'Written permission from ' || btrim(who), route = 'single_page', storage_rule = 'metadata_only',
    allowed_hosts = array[lower(substring(x.url from '^https?://([^/:?#]+)'))], permission_by = btrim(who), permission_on = given, permission_covers = btrim(covers) where x.id = s.id;
end $$;

-- Closing a month -----------------------------------------------------------------------------------------------
create function close_month(wanted date) returns integer language plpgsql set search_path = tracker, pg_temp as $$
declare missed jsonb; copied integer;
begin
  if not exists (select from issue where month = wanted) then raise exception 'There is no such month' using errcode = 'no_data_found'; end if;
  -- What was not read: the owner's sources without a saved note, and anything a run missed.
  select coalesce(jsonb_agg(jsonb_build_object('publisher', publisher, 'why', why) order by publisher), '[]') into missed from (
    select distinct on (publisher) publisher, why from (
      select s.publisher, 'not read this month' as why, 1 as first from source s where is_due(s, wanted) and exists (select from run where kind = 'reading' and covers_month = wanted)
        and not exists (select from reading_note n join run r on r.id = n.run_id where n.source_id = s.id and r.covers_month = wanted and r.kind = 'reading' and not n.draft and not n.skipped)
      union all select x ->> 'publisher', x ->> 'why', 2 from issue i, jsonb_array_elements(i.sources_not_read) x where i.month = wanted
        and not exists (select from source s join reading_note n on n.source_id = s.id join run r on r.id = n.run_id where s.publisher = x ->> 'publisher' and r.covers_month = wanted and r.kind = 'reading' and not n.draft and not n.skipped)
    ) a order by publisher, first) b;
  update run set state = 'finished', finished_at = coalesce(finished_at, now()), step = 'The month is closed' where covers_month = wanted and kind = 'reading';
  update issue set sources_not_read = missed where month = wanted;
  copied := freeze_issue(wanted, missed);
  update source set due_next = null where due_next = wanted;
  return copied;
end $$;

-- Closes what is past its time. The website calls it before every desk page, and the monthly run before it starts.
create function desk.close_what_is_due() returns integer language plpgsql security definer set search_path = tracker, pg_temp as $$
declare late date; closed integer := 0;
begin
  for late in select month from issue where frozen_at is null and clock() >= closes_at(month) order by month for update skip locked loop
    update run set state = 'stopped', step = 'The month closed first', finished_at = now() where covers_month = late and kind in ('automatic', 'one_click') and state in ('running', 'waiting');
    perform close_month(late);
    closed := closed + 1;
  end loop;
  return closed;
end $$;

-- Rights --------------------------------------------------------------------------------------------------------
grant select on theme_proposal to owner, pipeline;
grant insert on theme_proposal to pipeline;
grant update (decision, decided_on) on theme_proposal to owner;
grant update (removed_in, removed_reason) on signal to owner;
grant select, insert, delete on outlook, origin_effect to owner;
grant update (state) on theme to owner;
grant update (to_month) on theme_position to owner;
grant update (published_at) on claim to owner;
grant insert on theme_change, rating_evidence to owner;
grant usage on all sequences in schema tracker to owner, pipeline;
grant select on all tables in schema desk to desk;
