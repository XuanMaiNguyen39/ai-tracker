-- Skills: five human skills that are always shown, this month's technical skills, and the stored links between them.
set search_path = tracker;

-- Fixed records. No agent can change them.
create table human_skill (
  id text primary key,
  sort_order integer not null unique,
  name text not null check (has_text(name)), -- the short name on the chart
  full_name text not null check (has_text(full_name)),
  explanation text not null check (has_text(explanation))
);
create table human_skill_detail (
  id bigint generated always as identity primary key,
  human_skill_id text not null references human_skill,
  sort_order integer not null,
  name text not null check (has_text(name)),
  figure text,
  found text not null check (has_text(found)),
  first_step text not null check (has_text(first_step)),
  basis text not null check (basis in ('survey', 'not_scored')), -- employers say so, or a study we have not judged
  source_name text not null check (has_text(source_name)), -- a human skill needs no signal, but it does need a source
  source_url text not null check (source_url ~ '^https://'),
  unique (human_skill_id, sort_order)
);

-- A technical skill on the new page has a place. Skills from before this change have none and stay off it.
alter table skill
  add column place integer check (place between 1 and 11),
  add column figure text,
  add column practice text,
  add constraint a_placed_skill_has_practice check (place is null or has_text(practice));
create unique index one_skill_per_place on skill (issue_id, place) where place is not null;
create table skill_theme (
  skill_id bigint not null references skill,
  theme_id text not null references theme,
  primary key (skill_id, theme_id)
);

-- One path on the page: a signal that stresses a human skill, its theme, and the technical skill that theme calls for.
create table skill_link (
  id bigint generated always as identity primary key,
  issue_id date not null references issue,
  run_id text not null references run,
  human_skill_id text not null references human_skill,
  item_id text not null references item,
  theme_id text not null references theme,
  skill_id bigint references skill, -- empty when the theme has no technical skill this month
  evidence_id text, -- the record whose passage stresses the skill; empty for a signal that so far has only a link to its source
  reason text not null check (has_text(reason)),
  review_state review_state not null default 'not_yet_reviewed' check (review_state <> 'lowered'),
  checked_on date, -- shown only once the passage has been checked
  unique nulls not distinct (issue_id, human_skill_id, item_id, theme_id, skill_id)
);

-- Six fixed rows. A change is a new version, and shows only once the owner has approved it.
create table ai_people_row (
  id text not null,
  version integer not null check (version > 0),
  sort_order integer not null,
  area text not null check (has_text(area)),
  ai_does text not null check (has_text(ai_does)),
  people_decide text not null check (has_text(people_decide)),
  disagreement text not null check (has_text(disagreement)), -- what the sources say, and where they disagree
  approved_on date,
  primary key (id, version)
);
create table ai_people_source (
  row_id text not null,
  version integer not null,
  name text not null check (has_text(name)),
  url text not null check (url ~ '^https://'),
  side text not null check (side in ('supports', 'disagrees')),
  primary key (row_id, version, url),
  foreign key (row_id, version) references ai_people_row
);

alter table learning_option
  add column theme_id text references theme, -- the theme that makes it worth taking now; without one it stays off the new page
  add column for_whom text,
  add column why_now text,
  add column sort_order integer,
  add constraint a_matched_option_says_why check (theme_id is null or status = 'restricted' or num_nonnulls(for_whom, why_now, sort_order) = 3),
  add constraint a_restricted_option_says_who check (status <> 'restricted' or has_text(what_to_know));

-- Rules ---------------------------------------------------------------------------------------------------------
create function guard_skill_link() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
begin
  if not exists (select from item_theme where (item_id, theme_id) = (new.item_id, new.theme_id)) then
    raise exception 'That signal is not tagged with that theme' using errcode = 'check_violation';
  end if;
  if new.skill_id is not null and not exists (select from skill k join skill_theme t on t.skill_id = k.id where k.id = new.skill_id and t.theme_id = new.theme_id and k.issue_id = new.issue_id) then
    raise exception 'That technical skill belongs to another theme or month' using errcode = 'check_violation';
  end if;
  if new.evidence_id is not null and not exists (select from evidence where id = new.evidence_id and item_id = new.item_id) then
    raise exception 'That evidence is about another signal' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger fits before insert or update on skill_link for each row execute function guard_skill_link();
create trigger guard before insert or update or delete on skill_link for each row execute function guard_open_month();

create function check_placed_skill() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
begin
  if exists (select from skill where id = new.id and place is not null)
     and (not exists (select from skill_theme where skill_id = new.id) or not exists (select from basis where skill_id = new.id)) then
    raise exception 'A technical skill needs a theme and evidence' using errcode = 'check_violation';
  end if;
  return null;
end $$;
create constraint trigger placed_skill after insert or update on skill deferrable initially deferred for each row execute function check_placed_skill();

create function check_ai_people_row() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
begin
  if not exists (select from ai_people_source where (row_id, version) = (new.id, new.version)) then
    raise exception 'Each row needs at least one source' using errcode = 'check_violation';
  end if;
  return null;
end $$;
create constraint trigger has_source after insert or update on ai_people_row deferrable initially deferred for each row execute function check_ai_people_row();
create function guard_ai_people_row() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
begin
  if tg_op = 'DELETE' or old.approved_on is not null or (to_jsonb(new) - 'approved_on') <> (to_jsonb(old) - 'approved_on') then
    raise exception 'A change is a new version' using errcode = 'restrict_violation';
  end if;
  return new;
end $$;
create trigger keep before update or delete on ai_people_row for each row execute function guard_ai_people_row();

-- What readers see ----------------------------------------------------------------------------------------------
create view pilot.human_skills as
  select h.*, false as person_only,
         (select jsonb_agg(to_jsonb(d) - 'human_skill_id' order by d.sort_order) from human_skill_detail d where d.human_skill_id = h.id) as details
  from human_skill h;
create view pilot.technical_skills as
  select v.*, k.place, k.figure, k.practice, themes.ids as themes,
         case when rated.n = 0 then 'not_scored'
              when support.n < 2 or not themes.any_enough then 'early' else 'partly_proven' end as strength
  from pilot.skills v join skill k on k.id = v.id
  cross join lateral (select count(*) as n from basis where skill_id = k.id) support
  cross join lateral (select count(i.current_rating_id) as n from basis b join item i on i.id = b.item_id where b.skill_id = k.id) rated
  cross join lateral (select jsonb_agg(t.theme_id order by t.theme_id) as ids, coalesce(bool_or(o.enough), false) as any_enough from skill_theme t
    left join lateral (select enough from pilot.outlooks where theme_id = t.theme_id and issue_id <= k.issue_id order by issue_id desc limit 1) o on true where t.skill_id = k.id) themes
  where k.place is not null;
create view pilot.skill_links as
  select l.*, item_is_person_only(l.item_id) as person_only from skill_link l where l.checked_on is not null and l.review_state <> 'rejected';
create view pilot.ai_people as
  select distinct on (r.id) r.*, false as person_only,
         (select jsonb_agg(jsonb_build_object('name', s.name, 'url', s.url, 'side', s.side) order by s.side desc, s.name) from ai_people_source s where (s.row_id, s.version) = (r.id, r.version)) as sources
  from ai_people_row r where r.approved_on is not null order by r.id, r.version desc;
create view pilot.certifications as
  select id, name, provider, url, status, what_to_know, last_checked, theme_id, for_whom, why_now, sort_order, false as person_only
  from learning_option where theme_id is not null and status <> 'closed'; -- a closed one is not recommended

-- Closing a month also copies its links, and the versions of the fixed records it showed.
alter function freeze_issue(date, jsonb) rename to freeze_ideas;
create function freeze_issue(wanted date, not_read jsonb default '[]') returns integer language plpgsql set search_path = tracker, pg_temp as $$
declare copied integer;
begin
  insert into issue (month) values (wanted) on conflict do nothing;
  if (select frozen_at from issue where month = wanted) is null then
    insert into issue_record (issue_id, record_type, record_id, person_only, copy)
      select wanted, 'human_skill', v.id, v.person_only, to_jsonb(v) from pilot.human_skills v
      union all select wanted, 'technical_skill', v.id::text, v.person_only, to_jsonb(v) from pilot.technical_skills v where v.issue_id = wanted
      union all select wanted, 'skill_link', v.id::text, v.person_only, to_jsonb(v) from pilot.skill_links v where v.issue_id = wanted
      union all select wanted, 'ai_people', v.id, v.person_only, to_jsonb(v) from pilot.ai_people v
      union all select wanted, 'certification', v.id::text, v.person_only, to_jsonb(v) from pilot.certifications v;
    get diagnostics copied = row_count;
  end if;
  return freeze_ideas(wanted, not_read) + coalesce(copied, 0);
end $$;

grant select on human_skill, human_skill_detail, skill_theme, skill_link, ai_people_row, ai_people_source to owner, pipeline;
grant insert, update on human_skill, human_skill_detail, ai_people_row to owner;
grant insert on ai_people_source to owner;
grant insert, update on skill_link to pipeline;
grant insert on skill_theme to pipeline;
grant usage on all sequences in schema tracker to owner, pipeline;
grant select on pilot.human_skills, pilot.technical_skills, pilot.skill_links, pilot.ai_people, pilot.certifications to reader, owner, pipeline, desk;
