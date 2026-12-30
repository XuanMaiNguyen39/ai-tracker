-- Every record. The rules that span rows are in 003_rules.sql.
set search_path = tracker;

create type label as enum ('Unproven', 'Watch', 'Promising', 'Gold'); -- lowest first, so labels can be compared
create type topic as enum ('enterprise_value', 'models_agents', 'customer_crm', 'software_it', 'data_cloud_cost', 'trust_regulation', 'skills_careers');
create type audience as enum ('consultant', 'engineer', 'student');
create type review_state as enum ('not_yet_reviewed', 'accepted', 'lowered', 'rejected');
create type evidence_kind as enum ('vendor_claim', 'release', 'survey', 'platform_data', 'company_result', 'study', 'filing', 'law', 'funding');
create type item_status as enum ('candidate', 'listed', 'provisional', 'live', 'archived', 'rejected');
create type question as enum ('result', 'proof', 'scale', 'durability', 'repeatability');

create function has_text(value text) returns boolean language sql immutable
  return coalesce(btrim(value, E' \t\r\n') <> '', false);
create function is_month(value date) returns boolean language sql immutable
  return extract(day from value) = 1;
create function today() returns date language sql stable
  return (now() at time zone 'Pacific/Auckland')::date;
-- ITEM-0001, E-0001 and so on. Sequences never go back, so an id is never reused.
create function next_id(prefix text, sequence regclass) returns text language sql volatile
  return prefix || '-' || (select case when n < 10000 then lpad(n::text, 4, '0') else n::text end from nextval(sequence) n);

create table setting (
  name text primary key,
  value jsonb not null,
  meaning text not null
);
insert into setting values
  ('auto_add_paused', 'false', 'True stops newly found publishers being added without the owner'),
  ('stalled_after_months', '3', 'Same label and no new evidence for this long means stalled'),
  ('archive_after_months', '6', 'No new evidence for this long means archived'),
  ('highlights_per_month', '5', 'Most developments highlighted in one calendar month'),
  ('calendar_months', '12', 'Month columns in the calendar'),
  ('month_cap_cents', '2500', 'Most that agents may spend in a normal month');

-- Runs -----------------------------------------------------------------------------------------------------------

create table run (
  id text primary key, -- such as 2027-01:open, set by a trigger, so starting twice cannot make a second run
  kind text not null check (kind in ('automatic', 'one_click', 'reading', 'alert', 'search', 'baseline', 'owner')),
  covers_month date not null check (is_month(covers_month)),
  started_on date not null default today(),
  step text,
  state text not null default 'running' check (state in ('running', 'waiting', 'finished', 'stopped', 'failed')),
  cost_cents numeric(10, 2) not null default 0 check (cost_cents >= 0),
  cap_cents integer not null check (cap_cents >= 0),
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

create table agent_session (
  id text primary key, -- the platform's session id
  run_id text not null references run,
  agent text not null check (agent in ('sorter', 'extractor', 'verifier', 'scorer', 'writer', 'scout')),
  version text not null,
  model text not null,
  cost_cents numeric(10, 2) not null default 0 check (cost_cents >= 0),
  stop_reason text, -- empty while it is still going
  started_at timestamptz not null default now(),
  finished_at timestamptz
);

-- Sources --------------------------------------------------------------------------------------------------------

create table source (
  id text primary key check (id ~ '^[a-z0-9-]+$'),
  name text not null check (has_text(name)),
  publisher text not null check (has_text(publisher)),
  publisher_view text not null check (publisher_view in ('consultant', 'vendor', 'researcher', 'government', 'press')), -- "who says what"
  url text not null check (url ~ '^https://'),
  switched_on boolean not null default true,
  lane text check (lane in ('open', 'ask_first', 'person_only')), -- no lane means it is not read
  clearance text not null default 'none' check (clearance in ('none', 'cleared', 'withdrawn')),
  cleared_by text,
  cleared_on date,
  basis text,
  terms_url text check (terms_url ~ '^https://'),
  terms_checked date,
  allowed_hosts text[] not null default '{}',
  link_rule text not null default 'any_page' check (link_rule in ('any_page', 'home_page_only', 'none')),
  storage_rule text not null default 'metadata_only' check (storage_rule in ('may_store_text', 'metadata_only', 'notes_only')),
  route text not null check (route in ('api', 'feed', 'single_page', 'data_file', 'owner_reads')),
  feed_only boolean not null default false,
  adapter text,
  rate_limit text,
  contact_required boolean not null default false,
  credit_line text,
  start_up_source boolean not null default false,
  read_every text check (read_every in ('month', 'quarter', 'year', 'when_new')),
  reading_order integer,
  found_by text not null default 'owner' check (found_by in ('owner', 'scout')),
  new_until date, -- marked "New source" until this day
  stopped_on date,
  constraint clearance_needs_name_date_basis check (clearance <> 'cleared' or (has_text(cleared_by) and cleared_on is not null and has_text(basis))),
  constraint only_ask_first_is_cleared check (clearance = 'none' or lane is not distinct from 'ask_first'),
  constraint person_only_is_read_by_the_owner check (lane is distinct from 'person_only' or (route = 'owner_reads' and storage_rule = 'notes_only' and allowed_hosts = '{}' and adapter is null)),
  constraint owner_reads_only_person_only check (route <> 'owner_reads' or lane is not distinct from 'person_only')
);

-- Suggestions from the weekly search. Never evidence.
create table lead (
  id bigint generated always as identity primary key,
  run_id text not null references run,
  title text not null check (has_text(title)),
  publisher text not null check (has_text(publisher)),
  url text not null unique check (url ~ '^https?://'),
  published date,
  topic topic,
  reason text not null,
  search_text text,
  test_answers jsonb not null default '{}', -- {"on_search": {...}, "on_report": {...}}
  test_passed boolean,
  terms_result text check (terms_result in ('allowed', 'unclear', 'barred')),
  terms_url text,
  terms_clause text,
  decision text not null default 'waiting' check (decision in ('waiting', 'added', 'follow', 'read_once', 'owner_reads', 'dismissed')),
  decided_by text check (decided_by in ('rule', 'owner')),
  decided_on date,
  source_id text references source,
  constraint allowed_needs_a_clause check (terms_result is distinct from 'allowed' or has_text(terms_clause)),
  constraint decision_needs_name_and_date check ((decision = 'waiting') = (decided_by is null) and (decided_by is null) = (decided_on is null)),
  constraint the_rule_only_adds_what_is_allowed check (decided_by is distinct from 'rule' or (decision = 'added' and terms_result is not distinct from 'allowed' and test_passed is true))
);

create table document (
  id bigint generated always as identity primary key,
  source_id text not null references source,
  run_id text not null references run,
  lead_id bigint references lead,
  title text not null check (has_text(title)),
  url text not null check (url ~ '^https?://'),
  published date,
  fingerprint text not null check (has_text(fingerprint)),
  fetched_at timestamptz not null default now(),
  stored_copy text, -- where the copy is kept, not the text itself
  expires_at timestamptz,
  read_state text not null default 'unread' check (read_state in ('unread', 'read', 'dropped')),
  carried_to date check (is_month(carried_to)),
  unique (source_id, fingerprint),
  constraint a_copy_has_an_end_date check (stored_copy is null or (expires_at is not null and expires_at <= fetched_at + interval '13 months')),
  constraint only_unread_is_carried check (carried_to is null or read_state = 'unread')
);

create table reading_note (
  id bigint generated always as identity primary key,
  source_id text not null references source,
  run_id text not null references run,
  draft boolean not null default true,
  title text,
  published date,
  what_they_found text,
  how_they_know text,
  why_it_matters text,
  nothing_new boolean not null default false,
  skipped boolean not null default false,
  saved_at timestamptz,
  constraint saved_note_is_complete check (draft or (saved_at is not null and (nothing_new or skipped or
    (has_text(title) and published is not null and has_text(what_they_found) and has_text(how_they_know) and has_text(why_it_matters)))))
);

-- Word-for-word quotes. Only the owner's role can open this table, and no agent is ever given it.
create table reading_quote (
  note_id bigint primary key references reading_note on delete cascade,
  quote text not null
);

-- Items and evidence ---------------------------------------------------------------------------------------------

create sequence item_number;
create table item (
  id text primary key default next_id('ITEM', 'tracker.item_number'),
  run_id text not null references run,
  status item_status not null default 'candidate',
  state_changed_at timestamptz not null default now(),
  merged_into text references item,
  review_state review_state not null default 'not_yet_reviewed',
  owner_note text, -- sent with a link the owner adds; never shown to readers
  -- needed before it is Listed
  short_name text check (char_length(short_name) <= 30),
  title text check (char_length(title) <= 90),
  event_date date,
  organisation text,
  topic topic,
  whats_new text check (array_length(regexp_split_to_array(btrim(whats_new), '\s+'), 1) <= 60),
  action text,
  action_reader audience,
  start_up boolean,
  capability_marker text not null default 'none' check (capability_marker in ('none', 'incremental', 'material', 'breakthrough')),
  listing_checked_at timestamptz, -- when the listing was compared with its passage
  industries text[] not null default '{}',
  functions text[] not null default '{}',
  regions text[] not null default '{}',
  -- once scored
  caution boolean not null default false,
  caution_reason text,
  current_score_id bigint,
  first_seen date not null default today(),
  last_evidence date,
  constraint caution_needs_a_reason check (not caution or has_text(caution_reason)),
  constraint not_merged_into_itself check (merged_into <> id)
);

-- Where an item was seen. A Listed item needs at least one.
create table item_source (
  item_id text not null references item,
  source_id text not null references source,
  url text, -- empty when the source's link rule allows none
  document_id bigint references document,
  primary key (item_id, source_id)
);

create sequence evidence_number;
create table evidence (
  id text not null default next_id('E', 'tracker.evidence_number'),
  revision integer not null default 1 check (revision >= 1),
  item_id text not null references item,
  source_id text not null references source,
  run_id text not null references run,
  document_id bigint references document,
  reading_note_id bigint, -- no foreign key, because the owner may delete a note and evidence is permanent
  finding text not null check (has_text(finding)),
  figure text,
  unit text,
  sample text,
  period text,
  supporting_passage text check (char_length(supporting_passage) <= 300),
  calculation text, -- how code worked out a figure from a large data file
  url text,
  published date not null,
  checked date not null,
  kind evidence_kind not null,
  direction text not null check (direction in ('supports', 'contradicts')),
  check_result text not null check (check_result in ('passed', 'failed')),
  made_at timestamptz not null default now(),
  primary key (id, revision),
  constraint from_a_document_or_a_note check (num_nonnulls(document_id, reading_note_id) = 1)
);
create index on evidence (item_id);

-- Scores ---------------------------------------------------------------------------------------------------------

create table scoring_version (
  id text primary key,
  weights jsonb not null,
  limits jsonb not null,
  level_wording jsonb not null,
  active_from date not null
);

create table score (
  id bigint generated always as identity primary key,
  item_id text not null references item,
  run_id text not null references run,
  scoring_version text not null references scoring_version,
  scored_by text not null check (scored_by in ('agent', 'blind_agent', 'owner')),
  agent_session_id text references agent_session,
  agent_version text,
  model text,
  result smallint not null check (result between 0 and 4),
  proof smallint not null check (proof between 0 and 4),
  scale smallint not null check (scale between 0 and 4),
  durability smallint not null check (durability between 0 and 4),
  repeatability smallint not null check (repeatability between 0 and 4),
  result_reason text not null check (has_text(result_reason)),
  proof_reason text not null check (has_text(proof_reason)),
  scale_reason text not null check (has_text(scale_reason)),
  durability_reason text not null check (has_text(durability_reason)),
  repeatability_reason text not null check (has_text(repeatability_reason)),
  points numeric(5, 2) not null check (points between 0 and 100), -- exact; rounded only on screen
  label label not null,
  blind_pair_id bigint references score,
  held_reason text,
  label_override label,
  override_reason text,
  final_label label not null generated always as (coalesce(label_override, label)) stored,
  made_at timestamptz not null default now(),
  unique (item_id, id),
  constraint override_only_lowers check (label_override < label),
  constraint override_needs_a_reason check ((label_override is null) = (override_reason is null) and (override_reason is null or has_text(override_reason))),
  constraint only_the_owner_overrides check (label_override is null or scored_by = 'owner'),
  constraint agent_scores_name_the_agent check (scored_by = 'owner' or (agent_version is not null and model is not null)),
  constraint gold_needs_a_blind_pair check (label <> 'Gold' or scored_by = 'blind_agent' or blind_pair_id is not null),
  constraint a_held_score_is_not_gold check (held_reason is null or label <= 'Promising')
);
alter table item add constraint current_score_is_its_own foreign key (id, current_score_id) references score (item_id, id);

-- The exact evidence behind each of the five levels.
create table score_evidence (
  score_id bigint not null references score,
  question question not null,
  evidence_id text not null,
  evidence_revision integer not null,
  primary key (score_id, question, evidence_id),
  foreign key (evidence_id, evidence_revision) references evidence (id, revision)
);

-- Texts and findings ---------------------------------------------------------------------------------------------
-- Everything with live_at is hidden from readers until live_at is set, and it cannot be set before the claims are checked.

create table text_block (
  id bigint generated always as identity primary key,
  item_id text not null references item,
  run_id text not null references run,
  kind text not null check (kind in ('finding', 'headline', 'what_happened', 'why_it_matters', 'action_consultant', 'action_engineer', 'action_student')),
  body text not null check (has_text(body)),
  claims_checked_at timestamptz,
  live_at timestamptz,
  constraint checked_before_live check (live_at is null or claims_checked_at is not null)
);
create index on text_block (item_id, kind);

create sequence finding_number;
create table report_finding (
  id text primary key default next_id('R', 'tracker.finding_number'),
  source_id text not null references source,
  run_id text not null references run,
  document_id bigint references document,
  reading_note_id bigint,
  topic topic,
  figure text,
  unit text,
  finding text not null check (has_text(finding)),
  meaning text not null check (has_text(meaning)),
  firm text not null check (has_text(firm)),
  published date not null,
  sample text not null check (has_text(sample)), -- its size, or "not stated"
  url text,
  about_itself boolean, -- is the publisher reporting on its own platform?
  data_covered text,
  publisher_interest text, -- what the publisher sells that the finding helps
  review_state review_state not null default 'not_yet_reviewed' check (review_state <> 'lowered'),
  claims_checked_at timestamptz,
  live_at timestamptz,
  constraint checked_before_live check (live_at is null or claims_checked_at is not null),
  constraint from_a_document_or_a_note check (num_nonnulls(document_id, reading_note_id) = 1),
  constraint says_what_the_data_covers check (live_at is null or (about_itself is not null and (not about_itself or (has_text(data_covered) and has_text(publisher_interest)))))
);

create table issue (
  month date primary key check (is_month(month)),
  sources_not_read jsonb not null default '[]',
  frozen_at timestamptz
);

create table reader_advice (
  id bigint generated always as identity primary key,
  issue_id date not null references issue,
  run_id text not null references run,
  reader audience not null,
  body text not null check (has_text(body)),
  review_state review_state not null default 'not_yet_reviewed' check (review_state <> 'lowered'),
  claims_checked_at timestamptz,
  live_at timestamptz,
  constraint checked_before_live check (live_at is null or claims_checked_at is not null)
);

create table topic_reading (
  id bigint generated always as identity primary key,
  issue_id date not null references issue,
  run_id text not null references run,
  topic topic not null,
  nothing_new boolean not null default false,
  where_it_stands text not null check (has_text(where_it_stands)),
  missing_proof text not null check (has_text(missing_proof)),
  review_state review_state not null default 'not_yet_reviewed' check (review_state <> 'lowered'),
  claims_checked_at timestamptz,
  live_at timestamptz,
  unique (issue_id, topic),
  constraint checked_before_live check (live_at is null or claims_checked_at is not null)
);

create table idea (
  id bigint generated always as identity primary key,
  issue_id date not null references issue,
  run_id text not null references run,
  kind text not null check (kind in ('start_up', 'product', 'proposal')),
  field text not null check (field in ('our_domain', 'open_field')),
  title text not null check (has_text(title)),
  problem text not null check (has_text(problem)),
  who_pays text not null check (has_text(who_pays)),
  why_now text not null check (has_text(why_now)),
  first_test text not null check (has_text(first_test)),
  proves_it_wrong text not null check (has_text(proves_it_wrong)),
  owner_status text check (owner_status in ('interested', 'testing', 'dropped')),
  owner_status_on date,
  review_state review_state not null default 'not_yet_reviewed' check (review_state <> 'lowered'),
  claims_checked_at timestamptz,
  live_at timestamptz,
  constraint checked_before_live check (live_at is null or claims_checked_at is not null),
  constraint status_has_a_date check ((owner_status is null) = (owner_status_on is null))
);

create table skill (
  id bigint generated always as identity primary key,
  issue_id date not null references issue,
  run_id text not null references run,
  topic topic not null,
  name text not null check (has_text(name)),
  what_was_found text not null check (has_text(what_was_found)),
  first_step text not null check (has_text(first_step)),
  review_state review_state not null default 'not_yet_reviewed' check (review_state <> 'lowered'),
  claims_checked_at timestamptz,
  live_at timestamptz,
  constraint checked_before_live check (live_at is null or claims_checked_at is not null)
);

create table learning_option (
  id bigint generated always as identity primary key,
  name text not null check (has_text(name)),
  provider text not null check (has_text(provider)),
  url text check (url ~ '^https://'),
  status text not null check (status in ('open', 'restricted', 'retiring', 'closed')),
  what_to_know text,
  last_checked date
);
create table skill_learning_option (
  skill_id bigint not null references skill,
  learning_option_id bigint not null references learning_option,
  primary key (skill_id, learning_option_id)
);

-- What each piece of advice, topic reading, idea and skill rests on.
create table basis (
  id bigint generated always as identity primary key,
  advice_id bigint references reader_advice,
  topic_reading_id bigint references topic_reading,
  idea_id bigint references idea,
  skill_id bigint references skill,
  item_id text references item,
  report_finding_id text references report_finding,
  constraint one_text check (num_nonnulls(advice_id, topic_reading_id, idea_id, skill_id) = 1),
  constraint one_support check (num_nonnulls(item_id, report_finding_id) = 1),
  unique nulls not distinct (advice_id, topic_reading_id, idea_id, skill_id, item_id, report_finding_id)
);

-- Issues, calls and emails ---------------------------------------------------------------------------------------

create table issue_record (
  issue_id date not null references issue,
  record_type text not null,
  record_id text not null,
  person_only boolean not null, -- rests on a Person-only source, so a public site must leave it out
  copy jsonb not null,
  primary key (issue_id, record_type, record_id)
);

create table correction (
  id bigint generated always as identity primary key,
  issue_id date not null,
  record_type text not null,
  record_id text not null,
  original text not null check (has_text(original)),
  replacement text not null check (has_text(replacement)),
  reason text not null check (has_text(reason)),
  made_on date not null,
  foreign key (issue_id, record_type, record_id) references issue_record
);

create table call (
  id bigint generated always as identity primary key,
  item_id text not null references item,
  issue_id date not null references issue,
  label label not null check (label >= 'Promising'),
  unique (item_id, issue_id)
);
create table call_grade (
  call_id bigint not null references call,
  after_months smallint not null check (after_months in (3, 12)),
  grade text not null check (grade in ('held', 'partly_held', 'missed')),
  reason text not null check (has_text(reason)),
  evidence_id text not null,
  evidence_revision integer not null,
  graded_on date not null,
  primary key (call_id, after_months),
  foreign key (evidence_id, evidence_revision) references evidence (id, revision)
);

create table alert (
  id bigint generated always as identity primary key,
  item_id text not null references item,
  run_id text not null references run,
  event text not null check (event in ('new_capability', 'reversal', 'new_law', 'strong_evidence', 'label_change')),
  what_is_unknown text not null check (has_text(what_is_unknown)),
  held_for_digest boolean not null default false,
  found_at timestamptz not null default now(),
  constraint laws_and_reversals_are_never_held check (not held_for_digest or event not in ('new_law', 'reversal'))
);

create table email_log (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('issue_summary', 'alert', 'digest', 'reminder', 'problem')),
  unique_key text not null unique, -- the same email cannot be sent twice
  sent_at timestamptz not null default now()
);
