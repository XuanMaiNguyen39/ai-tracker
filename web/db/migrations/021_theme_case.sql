-- The short theme page: why it is a theme, its impact, a few dated facts and one prediction.
-- These words are for reading only. Nothing here counts as a signal or moves a chance.
set search_path = tracker;

create function are_sources(given jsonb) returns boolean language sql immutable as $$
  select jsonb_typeof(given) = 'array' and jsonb_array_length(given) > 0
    and not exists (select from jsonb_array_elements(given) s where coalesce(btrim(s->>'name'), '') = '' or coalesce(s->>'url', '') !~ '^https://')
$$;
create function are_dated_facts(given jsonb) returns boolean language sql immutable set search_path = tracker, pg_temp as $$
  select jsonb_typeof(given) = 'array' and jsonb_array_length(given) between 1 and 4
    and not exists (select from jsonb_array_elements(given) f where coalesce(f->>'side', '') not in ('towards', 'against', 'background')
      or coalesce(btrim(f->>'text'), '') = '' or coalesce(btrim(f->>'date'), '') = '' or f->'sources' is null or not are_sources(f->'sources'))
$$;
create table theme_case (
  id bigint generated always as identity primary key,
  theme_id text not null references theme,
  written_on date not null,
  why text not null check (has_text(why)),
  impact text not null check (has_text(impact)),
  evidence jsonb not null check (are_dated_facts(evidence)),
  today text not null check (has_text(today)), -- the figure now, never in one sentence with what we expect
  today_date text not null check (has_text(today_date)),
  today_sources jsonb not null check (are_sources(today_sources)),
  prediction text not null check (has_text(prediction)),
  decided_by text not null check (has_text(decided_by)),
  check (cardinality(regexp_split_to_array(btrim(why || ' ' || impact), '\s+')) <= 60)
);
-- A wrong fact or figure is never rewritten. It is retired with a reason, and a corrected one is added.
create table retired (
  record_type text not null check (record_type in ('theme_fact', 'measure')),
  record_id bigint not null,
  why text not null check (has_text(why)),
  retired_on date not null,
  primary key (record_type, record_id)
);
create trigger history before update or delete on theme_case for each row execute function refuse_change();
create trigger history before update or delete on retired for each row execute function refuse_change();

create view pilot.theme_cases as select distinct on (theme_id) * from theme_case order by theme_id, id desc;
create or replace view pilot.theme_facts as
  select f.* from theme_fact f where not exists (select from retired r where (r.record_type, r.record_id) = ('theme_fact', f.id));
create or replace view pilot.measures as
  select m.id, m.theme_id, m.title, m.who_is_measured, m.question, m.unit, m.weak_point, m.is_survey, m.line, m.sort_order, coalesce(m.source_name, s.publisher) as source_name, coalesce(s.lane = 'person_only', false) as person_only,
         (select jsonb_agg(to_jsonb(r) - 'measure_id' order by r.read_on, r.label) from measure_reading r where r.measure_id = m.id) as readings
  from measure m left join source s on s.id = m.source_id
  where m.title is not null and exists (select from measure_reading where measure_id = m.id) and not exists (select from retired r where (r.record_type, r.record_id) = ('measure', m.id));

alter function freeze_issue(date, jsonb) rename to freeze_theme_pages;
create function freeze_issue(wanted date, not_read jsonb default '[]') returns integer language plpgsql set search_path = tracker, pg_temp as $$
declare copied integer;
begin
  insert into issue (month) values (wanted) on conflict do nothing;
  if (select frozen_at from issue where month = wanted) is null then
    insert into issue_record (issue_id, record_type, record_id, person_only, copy) select wanted, 'theme_case', v.id::text, false, to_jsonb(v) from pilot.theme_cases v;
    get diagnostics copied = row_count;
  end if;
  return freeze_theme_pages(wanted, not_read) + coalesce(copied, 0);
end $$;

grant select, insert on theme_case, retired to owner, pipeline;
grant usage on all sequences in schema tracker to owner, pipeline;
grant select on pilot.theme_cases to reader, owner, pipeline, desk;
