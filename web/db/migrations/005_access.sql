-- Who can do what. Nothing here lets a role read more than the page or job it serves.
set search_path = tracker;

-- Reading screens: views only, never a table.
grant select on all tables in schema pilot to reader, owner, pipeline;
grant select on all tables in schema public_site to public_reader, owner;

-- The owner's desk reads everything and writes notes, reviews, clearances and idea status.
grant select on all tables in schema tracker to owner;
grant insert, update on setting, source, lead, item, item_source, reading_note, reading_quote, report_finding, reader_advice, topic_reading, idea, skill, learning_option, run, issue, document to owner;
grant insert on scoring_version, score, score_evidence, evidence, text_block, basis, skill_learning_option, issue_record, correction, call, call_grade to owner;
grant delete on reading_note, reading_quote to owner;

-- The pipeline writes records and issues. It cannot open a quote, an unsaved note or the owner's settings.
grant select on all tables in schema tracker to pipeline;
revoke all on reading_quote from pipeline;
grant insert, update on run, agent_session, source, lead, document, item, item_source, report_finding, reader_advice, topic_reading, idea, skill, learning_option, issue, text_block to pipeline;
grant insert on evidence, score, score_evidence, basis, skill_learning_option, issue_record, call, alert, email_log to pipeline;
grant usage on all sequences in schema tracker to owner, pipeline;

alter table reading_note enable row level security;
create policy owner_sees_all on reading_note to owner using (true) with check (true);
create policy pipeline_sees_saved on reading_note for select to pipeline using (not draft);

-- Version 1 of the score, approved by the owner on 30 December 2026. Levels 1 and 3 sit in the product definition
-- and are added to the wording before the Scorer first runs (package 4), as a new version if a score has used this one.
insert into scoring_version (id, active_from, weights, limits, level_wording) values ('v1', '2026-12-30',
  '{"result": 30, "proof": 25, "scale": 20, "durability": 15, "repeatability": 10}',
  '{"points": {"Gold": 70, "Promising": 45, "Watch": 20}, "proof": ["Watch", "Watch", "Promising", "Gold", "Gold"], "result": ["Watch", "Promising", "Gold", "Gold", "Gold"], "blindGap": 10}',
  '{"result": {"0": "Nothing shown", "2": "An operating measure, such as cost per case", "4": "Company profit, at least 5% of EBIT"},
    "proof": {"0": "Opinion", "2": "Survey with a stated sample, or a company''s own estimate", "4": "Independent study or audited figures"},
    "scale": {"0": "Announced", "2": "One organisation in production", "4": "Common across industries"},
    "durability": {"0": "Unknown or reversed", "2": "6 months or more, costs partly known", "4": "24 months or more, use expanding"},
    "repeatability": {"0": "One-off", "2": "Works with process redesign", "4": "Repeated independently in different settings"}}');
