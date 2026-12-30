-- What pages may read. Views leave out notes, quotes, passages, clearance details and the owner's note on a link.
-- "person_only" marks anything that rests on a source only the owner may read. The public set leaves those rows out.
set search_path = tracker;

-- These two run with the table owner's rights, so a reader can be told yes or no without seeing the records behind it.
create function cites_person_only(words text) returns boolean language sql stable security definer set search_path = tracker, pg_temp as $$
  select exists (
    select from regexp_matches(words, '\{\{(?:evidence|report):([A-Z]+-[0-9]+)\.', 'g') m
    join (select id, source_id from evidence union all select id, source_id from report_finding) r on r.id = m[1]
    join source s on s.id = r.source_id
    where s.lane = 'person_only')
$$;
create function item_is_person_only(wanted text) returns boolean language sql stable security definer set search_path = tracker, pg_temp as $$
  select exists (select from item i
      join (select item_id, source_id from evidence union all select item_id, source_id from item_source) r on r.item_id = i.id
      join source s on s.id = r.source_id
      where wanted in (i.id, i.merged_into) and s.lane = 'person_only')
    or exists (select from item i where i.id = wanted and cites_person_only(i.whats_new || ' ' || i.action))
    or exists (select from text_block t where t.item_id = wanted and t.live_at is not null and cites_person_only(t.body))
$$;
create function basis_is_person_only(texts text, wanted bigint) returns boolean language sql stable security definer set search_path = tracker, pg_temp as $$
  select exists (select from basis b
    left join report_finding f on f.id = b.report_finding_id
    left join source s on s.id = f.source_id
    where wanted = case texts when 'advice' then b.advice_id when 'topic' then b.topic_reading_id when 'idea' then b.idea_id else b.skill_id end
      and (coalesce(s.lane = 'person_only', false) or coalesce(item_is_person_only(b.item_id), false)))
$$;

create view pilot.sources as
  select id, name, publisher, publisher_view, url, lane, route, credit_line, start_up_source, new_until >= today() as is_new,
         lane is not distinct from 'person_only' as person_only
  from source;

create view pilot.evidence as
  select distinct on (e.id) e.id, e.revision, coalesce(i.merged_into, i.id) as item_id, e.source_id, s.publisher, s.publisher_view, s.credit_line,
         e.finding, e.figure, e.unit, e.sample, e.period, e.url, e.published, e.checked, e.kind, e.direction, e.run_id,
         s.lane = 'person_only' as person_only
  from evidence e join item i on i.id = e.item_id join source s on s.id = e.source_id
  where e.check_result = 'passed' and coalesce((select m.status from item m where m.id = i.merged_into), i.status) not in ('candidate', 'rejected')
  order by e.id, e.revision desc;

create view pilot.scores as
  select s.id, s.item_id, s.scoring_version, s.scored_by, s.result, s.proof, s.scale, s.durability, s.repeatability,
         s.result_reason, s.proof_reason, s.scale_reason, s.durability_reason, s.repeatability_reason,
         s.points, s.final_label as label, s.held_reason, s.override_reason, s.made_at, s.run_id, s.agent_version, s.model,
         s.id = i.current_score_id as is_current,
         (select jsonb_object_agg(question, ids) from (select question, jsonb_agg(evidence_id order by evidence_id) ids from score_evidence where score_id = s.id group by question) q) as evidence,
         item_is_person_only(s.item_id) as person_only
  from score s join item i on i.id = s.item_id
  where s.scored_by <> 'blind_agent' and i.status not in ('candidate', 'rejected') and i.merged_into is null;

create view pilot.items as
  select i.id, i.status, i.review_state, i.short_name, i.title, i.event_date, date_trunc('month', i.event_date)::date as month, i.organisation, i.topic,
         i.whats_new, i.action, i.action_reader, i.start_up, i.capability_marker, i.industries, i.functions, i.regions,
         i.caution, i.caution_reason, i.first_seen, i.last_evidence, i.state_changed_at, i.run_id,
         s.final_label as label, s.points, s.result, s.proof, s.scoring_version,
         coalesce(s.agent_version = 'trial', false) as trial_score, -- scored by hand before the Scorer exists, and marked so on screen
         coalesce(i.status = 'live' and s.final_label >= 'Watch', false) as on_map, -- worked out, never stored
         (select jsonb_object_agg(kind, body) from (select distinct on (kind) kind, body from text_block where item_id = i.id and live_at is not null order by kind, live_at desc, id desc) t) as texts,
         (select jsonb_agg(jsonb_build_object('source', x.source_id, 'publisher', p.publisher, 'view', p.publisher_view, 'url', x.url) order by x.source_id) from item_source x join source p on p.id = x.source_id where x.item_id = i.id) as sources,
         item_is_person_only(i.id) as person_only
  from item i left join score s on s.id = i.current_score_id
  where i.status not in ('candidate', 'rejected') and i.merged_into is null;

create view pilot.report_findings as
  select f.id, f.source_id, f.topic, f.figure, f.unit, f.finding, f.meaning, f.firm, f.published, f.sample, f.url, f.about_itself, f.data_covered, f.publisher_interest,
         f.review_state, s.credit_line, coalesce(s.new_until >= today(), false) as from_new_source, r.covers_month, f.run_id,
         s.lane = 'person_only' or cites_person_only(f.finding || ' ' || f.meaning) as person_only
  from report_finding f join source s on s.id = f.source_id join run r on r.id = f.run_id
  where f.live_at is not null and f.review_state <> 'rejected';

create view pilot.advice as
  select a.id, a.issue_id, a.reader, a.body, a.review_state, a.run_id,
         (select jsonb_agg(coalesce(item_id, report_finding_id) order by id) from basis where advice_id = a.id) as rests_on,
         basis_is_person_only('advice', a.id) or cites_person_only(a.body) as person_only
  from reader_advice a where a.live_at is not null and a.review_state <> 'rejected';

create view pilot.topic_readings as
  select t.id, t.issue_id, t.topic, t.nothing_new, t.where_it_stands, t.missing_proof, t.review_state, t.run_id,
         (select jsonb_agg(coalesce(item_id, report_finding_id) order by id) from basis where topic_reading_id = t.id) as rests_on,
         basis_is_person_only('topic', t.id) or cites_person_only(t.where_it_stands || ' ' || t.missing_proof) as person_only
  from topic_reading t where t.live_at is not null and t.review_state <> 'rejected';

create view pilot.ideas as
  select d.id, d.issue_id, d.kind, d.field, d.title, d.problem, d.who_pays, d.why_now, d.first_test, d.proves_it_wrong, d.owner_status, d.owner_status_on, d.review_state, d.run_id,
         (select jsonb_agg(coalesce(item_id, report_finding_id) order by id) from basis where idea_id = d.id) as rests_on,
         basis_is_person_only('idea', d.id) or cites_person_only(concat_ws(' ', d.title, d.problem, d.who_pays, d.why_now, d.first_test, d.proves_it_wrong)) as person_only
  from idea d where d.live_at is not null and d.review_state <> 'rejected';

create view pilot.skills as
  select k.id, k.issue_id, k.topic, k.name, k.what_was_found, k.first_step, k.review_state, k.run_id,
         (select jsonb_agg(coalesce(item_id, report_finding_id) order by id) from basis where skill_id = k.id) as rests_on,
         -- the strongest label behind it decides the mark: none is "Not scored yet", Watch or Unproven is "Early signal"
         (select max(s.final_label) from basis b join item i on i.id = b.item_id join score s on s.id = i.current_score_id where b.skill_id = k.id) as best_label,
         (select jsonb_agg(jsonb_build_object('name', o.name, 'provider', o.provider, 'url', o.url, 'status', o.status, 'last_checked', o.last_checked) order by o.id)
            from skill_learning_option l join learning_option o on o.id = l.learning_option_id where l.skill_id = k.id) as learning_options,
         basis_is_person_only('skill', k.id) or cites_person_only(concat_ws(' ', k.name, k.what_was_found, k.first_step)) as person_only
  from skill k where k.live_at is not null and k.review_state <> 'rejected';

-- Learning options stand on their own, because a certification can matter without a skill resting on it.
create view pilot.learning_options as
  select id, name, provider, url, status, what_to_know, last_checked, false as person_only from learning_option;
create view pilot.scoring_versions as
  select id, weights, limits, level_wording, active_from, false as person_only from scoring_version;

-- Settings the pages need, and whether the monthly run worked, so a page can say when it was last updated.
create view pilot.settings as
  select name, value, false as person_only from setting where name in ('highlights_per_month', 'calendar_months', 'stalled_after_months');
create view pilot.updates as
  select id, kind, covers_month, state, step, coalesce(finished_at, started_at) as at from run where kind in ('automatic', 'one_click', 'baseline', 'owner');

-- "Also found": links only, until they are read.
create view pilot.finds as
  select id, title, publisher, url, published, topic, reason from lead
  where decision = 'waiting' and test_passed and terms_result is distinct from 'allowed';

create view pilot.issues as
  select month, frozen_at, sources_not_read, false as person_only from issue;
create view pilot.issue_records as
  select issue_id, record_type, record_id, copy, person_only from issue_record;
create view pilot.corrections as
  select c.id, c.issue_id, c.record_type, c.record_id, c.original, c.replacement, c.reason, c.made_on, r.person_only
  from correction c join issue_record r using (issue_id, record_type, record_id);
create view pilot.calls as
  select c.id, c.item_id, c.issue_id, c.label, g.after_months, g.grade, g.reason, g.evidence_id, g.graded_on, item_is_person_only(c.item_id) as person_only
  from call c left join call_grade g on g.call_id = c.id;

-- The public set: the same views without any row that rests on a Person-only source.
do $$
declare name text;
begin
  foreach name in array array['sources', 'evidence', 'scores', 'items', 'report_findings', 'advice', 'topic_readings', 'ideas', 'skills', 'learning_options', 'scoring_versions', 'settings', 'issue_records', 'corrections', 'calls'] loop
    execute format('create view public_site.%I as select * from pilot.%I where person_only is false', name, name);
  end loop;
end $$;
create view public_site.issues as select month, frozen_at from issue; -- the list of sources not read names firms on the reading list
create view public_site.finds as select f.* from pilot.finds f
  where not exists (select from source s where s.lane = 'person_only' and s.publisher = f.publisher);

-- Freezing a month copies every record as readers see it, then locks the issue.
create function freeze_issue(wanted date, not_read jsonb default '[]') returns integer language plpgsql set search_path = tracker, pg_temp as $$
declare copied integer; last_day date := (wanted + interval '1 month')::date;
begin
  insert into issue (month) values (wanted) on conflict do nothing;
  insert into issue_record (issue_id, record_type, record_id, person_only, copy)
    select wanted, 'item', v.id, v.person_only, to_jsonb(v) from pilot.items v where v.event_date < last_day
    union all select wanted, 'evidence', v.id, v.person_only, to_jsonb(v) from pilot.evidence v join pilot.items i on i.id = v.item_id where i.event_date < last_day
    union all select wanted, 'score', v.id::text, v.person_only, to_jsonb(v) from pilot.scores v join pilot.items i on i.id = v.item_id where v.is_current and i.event_date < last_day
    union all select wanted, 'report_finding', v.id, v.person_only, to_jsonb(v) from pilot.report_findings v where v.covers_month <= wanted
    union all select wanted, 'advice', v.id::text, v.person_only, to_jsonb(v) from pilot.advice v where v.issue_id = wanted
    union all select wanted, 'topic_reading', v.id::text, v.person_only, to_jsonb(v) from pilot.topic_readings v where v.issue_id = wanted
    union all select wanted, 'idea', v.id::text, v.person_only, to_jsonb(v) from pilot.ideas v where v.issue_id = wanted
    union all select wanted, 'skill', v.id::text, v.person_only, to_jsonb(v) from pilot.skills v where v.issue_id = wanted
    union all select wanted, 'learning_option', v.id::text, v.person_only, to_jsonb(v) from pilot.learning_options v;
  get diagnostics copied = row_count;
  insert into call (item_id, issue_id, label)
    select v.id, wanted, v.label from pilot.items v where v.status = 'live' and v.label >= 'Promising' and v.event_date < last_day;
  update issue set sources_not_read = not_read, frozen_at = now() where month = wanted;
  return copied;
end $$;
