-- The owner's desk: what it shows, and the only changes it can make.
set search_path = tracker;
grant usage on schema desk to desk;
grant usage on schema pilot to desk;
grant select on all tables in schema pilot to desk; -- the desk's page also shows what readers see

-- Everything still waiting for the owner. Items held back by the checker come with the reason.
create view desk.items as
  select i.id, i.status::text, i.title, i.organisation, i.topic::text, i.event_date::text, i.whats_new, i.action, s.final_label::text as label, s.points::float, s.held_reason,
         case when i.status = 'candidate' then i.owner_note end as held_back,
         (select jsonb_agg(jsonb_build_object('id', e.id, 'finding', e.finding, 'figure', e.figure, 'unit', e.unit, 'passage', e.supporting_passage, 'publisher', p.publisher, 'url', e.url, 'direction', e.direction) order by e.id)
            from evidence e join source p on p.id = e.source_id where e.item_id = i.id and e.check_result = 'passed'
              and not exists (select from evidence later where later.id = e.id and later.revision > e.revision)) as evidence
  from item i left join score s on s.id = i.current_score_id
  where i.review_state = 'not_yet_reviewed' and i.merged_into is null and i.status in ('candidate', 'listed', 'provisional', 'live')
    and i.whats_new is not null; -- a link nobody has read yet has nothing to decide on

create view desk.texts as
  select 'advice' as kind, a.id, a.issue_id::text as month, a.reader::text as heading, a.body as words from reader_advice a where a.live_at is not null and a.replaced_at is null and a.review_state = 'not_yet_reviewed'
  union all select 'topic_reading', t.id, t.issue_id::text, t.topic::text, t.where_it_stands || ' ' || t.missing_proof from topic_reading t where t.live_at is not null and t.replaced_at is null and t.review_state = 'not_yet_reviewed'
  union all select 'idea', d.id, d.issue_id::text, d.title, d.problem || ' ' || d.first_test from idea d where d.live_at is not null and d.replaced_at is null and d.review_state = 'not_yet_reviewed'
  union all select 'skill', k.id, k.issue_id::text, k.name, k.what_was_found || ' ' || k.first_step from skill k where k.live_at is not null and k.replaced_at is null and k.review_state = 'not_yet_reviewed';

-- Run health: what each run read, left, held and spent.
create view desk.runs as
  select r.id, r.kind, r.covers_month::text as month, r.state, r.step, r.started_at, r.finished_at, r.cap_cents,
         (select coalesce(sum(cost_cents), 0) from agent_session where run_id = r.id)::float as cents,
         (select count(*) from agent_session where run_id = r.id)::int as sessions,
         (select count(*) from agent_session where run_id = r.id and stop_reason = 'dropped')::int as refused_answers,
         (select count(*) from document where run_id = r.id)::int as documents,
         (select count(*) from document where run_id = r.id and read_state = 'unread')::int as unread,
         (select jsonb_agg(jsonb_build_object('name', p.name, 'result', c.result, 'reason', c.reason) order by p.name) from collection c join source p on p.id = c.source_id where c.run_id = r.id) as sources
  from run r where r.kind in ('automatic', 'one_click', 'reading', 'search', 'alert', 'baseline');
grant select on desk.items, desk.texts, desk.runs to desk;

-- One decision about one thing. Lowering adds a new score beside the old one, so history is kept.
create function desk.review(wanted_kind text, wanted_id text, decision text, reason text default null, lower_to text default null) returns void language plpgsql security definer set search_path = tracker, pg_temp as $$
declare i item; s score; made bigint; said text := nullif(btrim(coalesce(reason, '')), ''); changed integer; made_table text;
begin
  if decision not in ('accepted', 'lowered', 'rejected') then raise exception 'Choose accept, lower or reject' using errcode = 'check_violation'; end if;
  if decision <> 'accepted' and said is null then raise exception 'Give a reason' using errcode = 'check_violation'; end if;
  if wanted_kind = 'item' then
    select * into i from item where id = wanted_id and merged_into is null for update;
    if i.id is null then raise exception 'There is no such item' using errcode = 'no_data_found'; end if;
    if decision = 'lowered' then
      select * into s from score where id = i.current_score_id;
      if s.id is null then raise exception 'This item has no score to lower' using errcode = 'check_violation'; end if;
      if lower_to is null or lower_to::label >= s.final_label then raise exception 'Choose a lower label than %', s.final_label using errcode = 'check_violation'; end if;
      insert into score (item_id, run_id, scoring_version, scored_by, result, proof, scale, durability, repeatability, result_reason, proof_reason, scale_reason, durability_reason, repeatability_reason,
                         points, label, blind_pair_id, held_reason, label_override, override_reason)
        values (s.item_id, s.run_id, s.scoring_version, 'owner', s.result, s.proof, s.scale, s.durability, s.repeatability, s.result_reason, s.proof_reason, s.scale_reason, s.durability_reason, s.repeatability_reason,
                s.points, s.label, s.blind_pair_id, s.held_reason, lower_to::label, said) returning id into made;
      insert into score_evidence select made, question, evidence_id, evidence_revision from score_evidence where score_id = s.id;
      update item set current_score_id = made, review_state = 'lowered' where id = i.id;
    elsif decision = 'rejected' then
      update item set status = 'rejected', review_state = 'rejected', owner_note = said where id = i.id;
    else -- accepting something the checker held back also shows it to readers
      update item set review_state = 'accepted', status = case when status = 'candidate' then 'listed' else status end, listing_checked_at = coalesce(listing_checked_at, now()) where id = i.id;
    end if;
    return;
  end if;
  made_table := case wanted_kind when 'advice' then 'reader_advice' when 'topic_reading' then 'topic_reading' when 'idea' then 'idea' when 'skill' then 'skill' end;
  if made_table is null or decision = 'lowered' then raise exception 'That cannot be done here' using errcode = 'check_violation'; end if;
  execute format('update %I set review_state = $1::review_state where id = $2 and replaced_at is null', made_table) using decision, wanted_id::bigint;
  get diagnostics changed = row_count;
  if changed = 0 then raise exception 'There is no such text' using errcode = 'no_data_found'; end if;
end $$;

-- Locks a month as readers see it. Nothing can change it afterwards.
create function desk.finish_month(wanted date) returns integer language plpgsql security definer set search_path = tracker, pg_temp as $$
declare busy text;
begin
  if not exists (select from issue where month = wanted) then raise exception 'There is no such month' using errcode = 'no_data_found'; end if;
  if exists (select from issue where month = wanted and frozen_at is not null) then raise exception 'This month is already finished' using errcode = 'check_violation'; end if;
  select id into busy from run where covers_month = wanted and kind in ('automatic', 'one_click', 'reading') and state <> 'finished' limit 1;
  if busy is not null then raise exception 'A run for this month has not finished yet' using errcode = 'check_violation'; end if;
  return freeze_issue(wanted, (select sources_not_read from issue where month = wanted));
end $$;
revoke all on function desk.review(text, text, text, text, text), desk.finish_month(date) from public;
grant execute on function desk.review(text, text, text, text, text), desk.finish_month(date) to desk;
