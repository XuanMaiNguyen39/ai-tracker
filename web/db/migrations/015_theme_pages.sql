-- One page for every theme: why it matters, the facts each way, the numbers behind it, who is doing it and the next check.
set search_path = tracker;

-- The words of a page. A change is a new row from a later month, so a finished month keeps what it said.
create table theme_story (
  theme_id text not null references theme,
  from_month date not null check (is_month(from_month)),
  why_it_matters text not null check (has_text(why_it_matters) and cardinality(regexp_split_to_array(trim(why_it_matters), '\s+')) <= 60),
  change_our_mind text not null check (has_text(change_our_mind)),
  use_level text check (use_level in ('Emerging', 'In use', 'Spreading', 'Common')), -- empty shows "Not set yet"
  use_words text not null check (has_text(use_words)), -- what it rests on, or why it is not set
  primary key (theme_id, from_month)
);
create table theme_use_source (
  theme_id text not null,
  from_month date not null,
  name text not null check (has_text(name)),
  url text not null check (url ~ '^https://'),
  primary key (theme_id, from_month, name),
  foreign key (theme_id, from_month) references theme_story
);
create function check_use_level() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
begin
  if new.use_level is not null and (select count(*) from theme_use_source where (theme_id, from_month) = (new.theme_id, new.from_month)) < 2 then
    raise exception 'How widely a theme is used needs two independent sources' using errcode = 'check_violation';
  end if;
  return null;
end $$;
create constraint trigger two_sources after insert on theme_story deferrable initially deferred for each row execute function check_use_level();

-- What was known before the starting chance was set. These explain it and never move it; later evidence is a signal.
create table theme_fact (
  id bigint generated always as identity primary key,
  theme_id text not null references theme,
  sort_order integer not null,
  direction text not null check (direction in ('supports', 'contradicts')),
  bearing text not null check (bearing in ('direct', 'indirect')),
  finding text not null check (has_text(finding)),
  source_name text not null check (has_text(source_name)),
  source_date text not null check (has_text(source_date)), -- when it was published, or when we read it
  source_url text not null check (source_url ~ '^https://'),
  unique (theme_id, sort_order)
);

-- A company, a competitor or a free tool. The same Proof levels as everywhere else.
create table theme_example (
  id bigint generated always as identity primary key,
  theme_id text not null references theme,
  from_month date not null check (is_month(from_month)),
  sort_order integer not null,
  kind text not null check (kind in ('company', 'competitor', 'free')),
  name text not null check (has_text(name)),
  what text not null check (has_text(what)),
  proof smallint not null check (proof between 0 and 4),
  source_name text not null check (has_text(source_name)),
  source_date text not null check (has_text(source_date)),
  source_url text not null check (source_url ~ '^https://'),
  unique (theme_id, from_month, sort_order)
);

-- A short question with a date, so readers can see how often we are right.
create table theme_check (
  id bigint generated always as identity primary key,
  theme_id text not null references theme,
  question text not null check (has_text(question)),
  forecast double precision not null check (forecast between 0.05 and 0.95),
  asked_on date not null,
  due_on date not null check (due_on > asked_on),
  answer text check (answer in ('yes', 'no', 'void')),
  answered_on date,
  what_happened text,
  check ((answer is null) = (answered_on is null) and (answer is null) = (what_happened is null))
);
create unique index one_open_check_per_theme on theme_check (theme_id) where answer is null;

-- A number on the page also needs a title, a source and its main weakness. One reading may compare several companies.
alter table measure
  alter column source_id drop not null,
  add column title text, -- only a measure with a title is on the page
  add column source_name text,
  add column weak_point text,
  add column is_survey boolean not null default true, -- a survey with no margin of error says so
  add column line double precision, -- the value our prediction names, when this measure decides it
  add column sort_order integer not null default 1,
  add constraint a_shown_measure_is_complete check (title is null or (has_text(title) and has_text(weak_point) and (source_id is not null or has_text(source_name)))),
  add constraint a_measure_has_a_source check (source_id is not null or has_text(source_name));
alter table measure_reading add column label text not null default ''; -- what the bar is called; empty shows the period
alter table measure_reading drop constraint measure_reading_pkey;
alter table measure_reading add primary key (measure_id, read_on, label);

-- Rules ---------------------------------------------------------------------------------------------------------
do $$
declare name text;
begin
  foreach name in array array['theme_story', 'theme_use_source', 'theme_fact', 'theme_example'] loop
    execute format('create trigger history before update or delete on %I for each row execute function refuse_change()', name);
  end loop;
end $$;
create function guard_theme_check() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
begin
  if tg_op = 'DELETE' or old.answer is not null or (to_jsonb(new) - '{answer,answered_on,what_happened}'::text[]) <> (to_jsonb(old) - '{answer,answered_on,what_happened}'::text[]) then
    raise exception 'A check question never changes. It is only answered, once' using errcode = 'restrict_violation';
  end if;
  return new;
end $$;
create trigger guard before update or delete on theme_check for each row execute function guard_theme_check();

-- What readers see ----------------------------------------------------------------------------------------------
create view pilot.theme_stories as
  select s.theme_id || ':' || s.from_month as id, s.*, (select jsonb_agg(jsonb_build_object('name', u.name, 'url', u.url) order by u.name) from theme_use_source u where (u.theme_id, u.from_month) = (s.theme_id, s.from_month)) as use_sources
  from theme_story s;
create view pilot.theme_facts as select * from theme_fact;
create view pilot.theme_examples as select * from theme_example;
create view pilot.theme_checks as select * from theme_check;
create view pilot.measures as
  select m.id, m.theme_id, m.title, m.who_is_measured, m.question, m.unit, m.weak_point, m.is_survey, m.line, m.sort_order, coalesce(m.source_name, s.publisher) as source_name, coalesce(s.lane = 'person_only', false) as person_only,
         (select jsonb_agg(to_jsonb(r) - 'measure_id' order by r.read_on, r.label) from measure_reading r where r.measure_id = m.id) as readings
  from measure m left join source s on s.id = m.source_id where m.title is not null and exists (select from measure_reading where measure_id = m.id);
-- How far one signal would have moved the chance on its own, in points.
create view pilot.signal_moves as
  select e.signal_id as id, e.claim_id, e.issue_id, round(100 * (o.before * e.applied / (1 - o.before + o.before * e.applied) - o.before))::int as points
  from origin_effect e join outlook o on (o.claim_id, o.issue_id) = (e.claim_id, e.issue_id) where e.signal_id is not null and o.enough;

alter function freeze_issue(date, jsonb) rename to freeze_skills;
create function freeze_issue(wanted date, not_read jsonb default '[]') returns integer language plpgsql set search_path = tracker, pg_temp as $$
declare copied integer;
begin
  insert into issue (month) values (wanted) on conflict do nothing;
  if (select frozen_at from issue where month = wanted) is null then
    insert into issue_record (issue_id, record_type, record_id, person_only, copy)
      select wanted, 'theme_story', v.id, false, to_jsonb(v) from pilot.theme_stories v where v.from_month <= wanted
      union all select wanted, 'theme_fact', v.id::text, false, to_jsonb(v) from pilot.theme_facts v
      union all select wanted, 'theme_example', v.id::text, false, to_jsonb(v) from pilot.theme_examples v where v.from_month <= wanted
      union all select wanted, 'theme_check', v.id::text, false, to_jsonb(v) from pilot.theme_checks v
      union all select wanted, 'measure', v.id::text, v.person_only, to_jsonb(v) from pilot.measures v;
    get diagnostics copied = row_count;
  end if;
  return freeze_skills(wanted, not_read) + coalesce(copied, 0);
end $$;

grant select on theme_story, theme_use_source, theme_fact, theme_example, theme_check to owner, pipeline;
grant insert on theme_story, theme_use_source, theme_fact, theme_example to owner, pipeline;
grant insert on theme_check to owner; -- a new question waits for the owner
grant update (answer, answered_on, what_happened) on theme_check to owner, pipeline;
grant usage on all sequences in schema tracker to owner, pipeline;
grant select on pilot.theme_stories, pilot.theme_facts, pilot.theme_examples, pilot.theme_checks, pilot.measures, pilot.signal_moves to reader, owner, pipeline, desk;
