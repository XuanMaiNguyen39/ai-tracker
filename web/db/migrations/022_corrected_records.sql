-- A record built on a wrong figure is corrected by adding to it, never by rewriting it.
set search_path = tracker;

-- Evidence is withdrawn by a last revision that failed its check. Until now an earlier revision that had passed would still have shown.
create or replace view pilot.evidence as
  select distinct on (e.id) e.id, e.revision, coalesce(i.merged_into, i.id) as item_id, e.source_id, s.publisher, s.publisher_view, s.credit_line,
         e.finding, e.figure, e.unit, e.sample, e.period, e.url, e.published, e.checked, e.kind, e.direction, e.run_id,
         s.lane = 'person_only' as person_only
  from evidence e join item i on i.id = e.item_id join source s on s.id = e.source_id
  where e.check_result = 'passed' and not exists (select from evidence later where later.id = e.id and later.revision > e.revision)
    and coalesce((select m.status from item m where m.id = i.merged_into), i.status) not in ('candidate', 'rejected')
  order by e.id, e.revision desc;

-- An example on a theme page can be retired too, like a fact or a figure.
alter table retired drop constraint retired_record_type_check;
alter table retired add constraint retired_record_type_check check (record_type in ('theme_fact', 'measure', 'theme_example'));
create or replace view pilot.theme_examples as
  select x.* from theme_example x where not exists (select from retired r where (r.record_type, r.record_id) = ('theme_example', x.id));
