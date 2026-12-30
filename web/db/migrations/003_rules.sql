-- Rules that look at more than one row, or at who is asking.
set search_path = tracker;

create function is_owner() returns boolean language sql stable
  return pg_has_role(current_user, 'owner', 'usage');

-- History is added to, never changed ----------------------------------------------------------------------------

create function refuse_change() returns trigger language plpgsql as $$
begin
  raise exception '% keeps its history: add a new row instead of a % ', tg_table_name, lower(tg_op) using errcode = 'restrict_violation';
end $$;
do $$
declare name text;
begin
  foreach name in array array['evidence', 'score', 'score_evidence', 'issue_record', 'correction', 'call', 'call_grade'] loop
    execute format('create trigger history before update or delete on %I for each row execute function refuse_change()', name);
    execute format('create trigger history_all before truncate on %I for each statement execute function refuse_change()', name);
  end loop;
end $$;

create function guard_scoring_version() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
begin
  if exists (select from score where scoring_version = old.id) then
    raise exception 'Scoring version % has been used, so it cannot change. Add a new version', old.id using errcode = 'restrict_violation';
  end if;
  return coalesce(new, old);
end $$;
create trigger guard before update or delete on scoring_version for each row execute function guard_scoring_version();

create function guard_issue() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
begin
  if tg_op = 'DELETE' or old.frozen_at is not null then
    raise exception 'An issue is never deleted, and a frozen one never changes' using errcode = 'restrict_violation';
  end if;
  return new;
end $$;
create trigger guard before update or delete on issue for each row execute function guard_issue();

create function guard_issue_record() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
begin
  if exists (select from issue where month = new.issue_id and frozen_at is not null) then
    raise exception 'Issue % is frozen, so nothing can be added. Use a correction', new.issue_id using errcode = 'restrict_violation';
  end if;
  return new;
end $$;
create trigger guard before insert on issue_record for each row execute function guard_issue_record();

-- A text's words are fixed once written. Only its check and publish times are filled in, once.
create function guard_text_block() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' or (new.item_id, new.run_id, new.kind, new.body) is distinct from (old.item_id, old.run_id, old.kind, old.body)
     or (old.live_at is not null and new is distinct from old) then
    raise exception 'A text is replaced by a new one, never edited' using errcode = 'restrict_violation';
  end if;
  return new;
end $$;
create trigger guard before update or delete on text_block for each row execute function guard_text_block();

-- Runs ----------------------------------------------------------------------------------------------------------

create function name_run() returns trigger language plpgsql as $$
begin
  new.id := case new.kind
    when 'automatic' then to_char(new.covers_month, 'YYYY-MM') || ':open'
    when 'alert' then to_char(new.started_on, 'YYYY-MM-DD') || ':alert'
    when 'owner' then to_char(new.started_on, 'YYYY-MM-DD') || ':owner'
    when 'search' then to_char(new.started_on, 'IYYY"-W"IW') || ':search'
    else to_char(new.covers_month, 'YYYY-MM') || ':' || new.kind end;
  if tg_op = 'UPDATE' and new.id <> old.id then raise exception 'A run cannot be renamed'; end if;
  return new;
end $$;
create trigger name_run before insert or update on run for each row execute function name_run();

-- Sources -------------------------------------------------------------------------------------------------------

create function link_is_allowed(source_id text, link text) returns boolean language sql stable set search_path = tracker, pg_temp as $$
  select link is null or (link ~ '^https?://' and case link_rule
    when 'any_page' then true
    when 'home_page_only' then link ~ '^https?://[^/?#]+/?$'
    else false end)
  from source where source.id = source_id
$$;

create function guard_source() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
begin
  if is_owner() then return new; end if;
  if tg_op = 'UPDATE' then
    if (new.lane, new.clearance, new.cleared_by, new.cleared_on, new.basis, new.stopped_on, new.allowed_hosts, new.route, new.link_rule, new.storage_rule, new.feed_only, new.found_by)
      is distinct from (old.lane, old.clearance, old.cleared_by, old.cleared_on, old.basis, old.stopped_on, old.allowed_hosts, old.route, old.link_rule, old.storage_rule, old.feed_only, old.found_by) then
      raise exception 'Only the owner changes what may be read' using errcode = 'insufficient_privilege';
    end if;
    return new;
  end if;
  -- The owner's standing approval of 30 December 2026: a find that passed the test and whose terms clearly allow it.
  if new.found_by <> 'scout' or new.lane is distinct from 'ask_first' or new.clearance <> 'cleared' or new.new_until is null
     or (select value from setting where name = 'auto_add_paused') <> 'false'
     or not exists (select from lead where terms_result = 'allowed' and test_passed and terms_clause = new.basis and publisher = new.publisher)
     or exists (select from source where publisher = new.publisher and (stopped_on is not null or clearance = 'withdrawn' or lane = 'person_only')) then
    raise exception 'The pipeline may only add a publisher whose terms clearly allow machine reading' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
create trigger guard before insert or update on source for each row execute function guard_source();

create function guard_setting() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
begin
  if not is_owner() then raise exception 'Only the owner changes settings' using errcode = 'insufficient_privilege'; end if;
  return new;
end $$;
create trigger guard before insert or update on setting for each row execute function guard_setting();

create function guard_lead() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
begin
  if new.decided_by = 'owner' and not is_owner() and (tg_op = 'INSERT' or (new.decision, new.decided_by) is distinct from (old.decision, old.decided_by)) then
    raise exception 'Only the owner can decide this' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
create trigger guard before insert or update on lead for each row execute function guard_lead();

create function guard_document() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
declare s source; l lead;
begin
  select * into s from source where id = new.source_id;
  if s.lane is null or s.lane = 'person_only' then
    raise exception 'Source % is not read by software, so it can have no document', s.id using errcode = 'check_violation';
  end if;
  if new.stored_copy is not null and s.storage_rule <> 'may_store_text' then
    raise exception 'Source % does not allow its text to be stored', s.id using errcode = 'check_violation';
  end if;
  if new.lead_id is not null then
    select * into l from lead where id = new.lead_id;
    if not (l.terms_result is not distinct from 'allowed' or (l.decided_by is not distinct from 'owner' and l.decision in ('follow', 'read_once'))) then
      raise exception 'This find may not be read: its terms do not clearly allow it and the owner has not decided' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;
create trigger guard before insert or update on document for each row execute function guard_document();

create function guard_reading_note() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
begin
  if (select lane from source where id = new.source_id) is distinct from 'person_only' then
    raise exception 'Reading notes are for sources only the owner reads' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger guard before insert or update on reading_note for each row execute function guard_reading_note();

-- Evidence and findings -----------------------------------------------------------------------------------------

create function guard_origin() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
declare person_only boolean := (select lane = 'person_only' from source where id = new.source_id);
begin
  if not link_is_allowed(new.source_id, new.url) then
    raise exception 'The link breaks the link rule of source %', new.source_id using errcode = 'check_violation';
  end if;
  if person_only is distinct from (new.reading_note_id is not null) then
    raise exception 'A Person-only source gives notes, and every other source gives documents' using errcode = 'check_violation';
  end if;
  if new.document_id is not null and not exists (select from document where id = new.document_id and source_id = new.source_id) then
    raise exception 'The document belongs to another source' using errcode = 'check_violation';
  end if;
  if new.reading_note_id is not null and (tg_op = 'INSERT') and not exists (select from reading_note where id = new.reading_note_id and source_id = new.source_id and not draft) then
    raise exception 'There is no saved note from this source with that number' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger origin before insert on evidence for each row execute function guard_origin();
create trigger origin before insert or update on report_finding for each row execute function guard_origin();

create function guard_evidence() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
declare before evidence;
begin
  if new.reading_note_id is not null and new.supporting_passage is not null then
    raise exception 'A Person-only source has no stored passage' using errcode = 'check_violation';
  end if;
  if new.document_id is not null and not has_text(new.supporting_passage) then
    raise exception 'Evidence from a document needs its supporting passage' using errcode = 'check_violation';
  end if;
  if new.revision > 1 then
    select * into before from evidence where id = new.id and revision = new.revision - 1;
    if before.id is null or (before.item_id, before.source_id) is distinct from (new.item_id, new.source_id) then
      raise exception 'A revision follows the one before it, for the same item and source' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;
create trigger guard before insert on evidence for each row execute function guard_evidence();

create function guard_item_source() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
begin
  if not link_is_allowed(new.source_id, new.url) then
    raise exception 'The link breaks the link rule of source %', new.source_id using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger guard before insert or update on item_source for each row execute function guard_item_source();

-- Scores --------------------------------------------------------------------------------------------------------

create function guard_score() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
begin
  if new.scored_by = 'owner' and not is_owner() then
    raise exception 'Only the owner can lower a label' using errcode = 'insufficient_privilege';
  end if;
  if new.blind_pair_id is not null and not exists (select from score where id = new.blind_pair_id and item_id = new.item_id and scored_by = 'blind_agent') then
    raise exception 'The second score must be a blind score of the same item' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger guard before insert on score for each row execute function guard_score();

create function guard_score_evidence() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
declare scored text := (select item_id from score where id = new.score_id);
begin
  if not exists (select from evidence e join item i on i.id = e.item_id
                 where e.id = new.evidence_id and e.revision = new.evidence_revision and e.check_result = 'passed'
                   and scored in (i.id, i.merged_into)) then
    raise exception 'A level must rest on checked evidence for the same item' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger guard before insert on score_evidence for each row execute function guard_score_evidence();

-- Looked at when the transaction ends, so a score and its links can be added together.
create function check_score_is_complete() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
begin
  if (select count(distinct question) from score_evidence where score_id = new.id) < 5 then
    raise exception 'A score needs evidence for each of its five levels' using errcode = 'check_violation';
  end if;
  if new.result > 0 and not exists (select from score_evidence l join evidence e on (e.id, e.revision) = (l.evidence_id, l.evidence_revision)
      where l.score_id = new.id and l.question = 'result' and e.kind not in ('funding', 'platform_data')) then
    raise exception 'Funding and platform data never raise Result' using errcode = 'check_violation';
  end if;
  return null;
end $$;
create constraint trigger complete after insert on score deferrable initially deferred for each row execute function check_score_is_complete();

-- Items ---------------------------------------------------------------------------------------------------------

create function guard_item() returns trigger language plpgsql as $$
begin
  if new.status is distinct from old.status then
    if old.status = 'rejected' and not tracker.is_owner() then
      raise exception 'Only the owner can restore a rejected item' using errcode = 'insufficient_privilege';
    end if;
    new.state_changed_at := now();
  end if;
  return new;
end $$;
create trigger guard before update on item for each row execute function guard_item();

create function check_item_is_ready() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
declare i item;
begin
  select * into i from item where id = new.id;
  if i.status in ('candidate', 'rejected') or i.merged_into is not null then return null; end if;
  if not (has_text(i.short_name) and has_text(i.title) and has_text(i.organisation) and has_text(i.whats_new) and has_text(i.action)
          and i.event_date is not null and i.topic is not null and i.action_reader is not null and i.start_up is not null and i.listing_checked_at is not null) then
    raise exception 'Item % is missing a field it needs before readers see it', i.id using errcode = 'check_violation';
  end if;
  if not exists (select from item_source where item_id = i.id) then
    raise exception 'Item % needs a source', i.id using errcode = 'check_violation';
  end if;
  if i.status = 'live' then
    if i.current_score_id is null or not exists (select from evidence where item_id = i.id and check_result = 'passed') then
      raise exception 'Item % needs a score and evidence before it is Live', i.id using errcode = 'check_violation';
    end if;
    if (select count(distinct kind) from text_block where item_id = i.id and live_at is not null) < 7 then
      raise exception 'Item % needs all seven checked texts before it is Live', i.id using errcode = 'check_violation';
    end if;
  end if;
  return null;
end $$;
create constraint trigger ready after insert or update on item deferrable initially deferred for each row execute function check_item_is_ready();

-- Reviews and publishing ----------------------------------------------------------------------------------------

create function guard_review() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
begin
  if new.review_state <> 'not_yet_reviewed' and (tg_op = 'INSERT' or new.review_state <> old.review_state) and not is_owner() then
    raise exception 'Only the owner reviews' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;

-- Figures are written as {{evidence:E-0142.figure}} or {{report:R-0003.figure}}. This returns every one that has no figure behind it.
create function unknown_figures(words text) returns text[] language sql stable set search_path = tracker, pg_temp as $$
  select coalesce(array_agg(reference), '{}') from (
    select m[1] as reference, regexp_match(m[1], '^\{\{(evidence|report):([A-Z]+-[0-9]+)\.figure\}\}$') as part
    from regexp_matches(words, '(\{\{.*?\}\})', 'g') m
  ) found
  where part is null
     or (part[1] = 'evidence' and not exists (select from evidence where id = part[2] and figure is not null and check_result = 'passed'))
     or (part[1] = 'report' and not exists (select from report_finding where id = part[2] and figure is not null))
$$;

create function check_figures() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
declare row_text text := to_jsonb(new)::text; missing text[];
begin
  if tg_table_name = 'item' then
    if to_jsonb(new) ->> 'status' in ('candidate', 'rejected') then return new; end if;
  elsif to_jsonb(new) ->> 'live_at' is null then return new;
  end if;
  missing := unknown_figures(row_text);
  if missing <> '{}' then
    raise exception 'No record has this figure: %', array_to_string(missing, ', ') using errcode = 'check_violation';
  end if;
  return new;
end $$;

create function check_basis() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
declare needed integer := case tg_table_name when 'reader_advice' then 2 when 'topic_reading' then 0 else 1 end; found integer;
begin
  if new.live_at is null then return null; end if;
  select count(*) into found from basis b where new.id = case tg_table_name
    when 'reader_advice' then b.advice_id when 'topic_reading' then b.topic_reading_id when 'idea' then b.idea_id else b.skill_id end;
  if tg_table_name = 'topic_reading' and not (to_jsonb(new) ->> 'nothing_new')::boolean then needed := 1; end if;
  if found < needed then
    raise exception 'This % rests on % findings and needs at least %', tg_table_name, found, needed using errcode = 'check_violation';
  end if;
  return null;
end $$;

do $$
declare name text;
begin
  foreach name in array array['item', 'report_finding', 'reader_advice', 'topic_reading', 'idea', 'skill'] loop
    execute format('create trigger review before insert or update on %I for each row execute function guard_review()', name);
  end loop;
  foreach name in array array['item', 'text_block', 'report_finding', 'reader_advice', 'topic_reading', 'idea', 'skill'] loop
    execute format('create trigger figures before insert or update on %I for each row execute function check_figures()', name);
  end loop;
  foreach name in array array['reader_advice', 'topic_reading', 'idea', 'skill'] loop
    execute format('create constraint trigger basis after insert or update on %I deferrable initially deferred for each row execute function check_basis()', name);
  end loop;
end $$;
-- A link cannot be taken away from under a published text.
create trigger history before update or delete on basis for each row execute function refuse_change();
