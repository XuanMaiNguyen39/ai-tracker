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

-- Version 1 of the score, approved by the owner on 30 December 2026. The wording is the product definition's.
insert into scoring_version (id, active_from, weights, limits, level_wording) values ('v1', '2026-12-30',
  '{"result": 30, "proof": 25, "scale": 20, "durability": 15, "repeatability": 10}',
  '{"points": {"Gold": 70, "Promising": 45, "Watch": 20}, "proof": ["Watch", "Watch", "Promising", "Gold", "Gold"], "result": ["Watch", "Promising", "Gold", "Gold", "Gold"], "blindGap": 10}',
  '{"result": ["Nothing shown", "Activity or time saved", "An operating measure, such as cost per case", "Cost or revenue of a whole function", "Company profit, at least 5% of EBIT"],
    "proof": ["Opinion", "Vendor claim or benchmark", "Survey with a stated sample, or a company''s own estimate", "Named company''s measured result with baseline and period, or controlled studies that disagree", "Independent controlled or field study, or audited figures"],
    "scale": ["Announced", "Pilot or early access", "One organisation in production", "Several organisations in production", "Common across industries"],
    "durability": ["Unknown or reversed", "Under 6 months, or costs hidden", "6 months or more, costs partly known", "12 months or more, net of costs", "24 months or more, with use expanding"],
    "repeatability": ["One-off", "Needs rare conditions", "Works with process redesign", "Repeated by a few others", "Repeated independently in different settings"]}');
