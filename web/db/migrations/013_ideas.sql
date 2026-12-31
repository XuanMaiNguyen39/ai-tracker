-- How each idea was made. Every idea is stored with its whole path, not only the best three, and the path closes with its month.
set search_path = tracker;

-- The three to five signals a month's ideas start from, each with one question.
create table idea_signal (
  issue_id date not null references issue,
  item_id text not null references item,
  run_id text not null references run,
  place integer not null check (place between 1 and 5),
  question text not null check (has_text(question)),
  sample boolean not null default false, -- an example, marked so on screen until the first monthly update replaces it
  primary key (issue_id, item_id),
  unique (issue_id, place)
);

-- One idea for each of the four ways of looking at a signal.
create table idea_path (
  id bigint generated always as identity primary key,
  issue_id date not null,
  item_id text not null,
  angle text not null check (angle in ('affected', 'best_worst', 'closer', 'lasts')),
  saw text not null check (has_text(saw)),
  saw_link text check (saw_link ~ '^https://'),
  name text not null check (has_text(name)),
  says text not null check (has_text(says)),
  -- Drop the weak ones
  outcome text not null check (outcome in ('kept', 'dropped', 'merged')),
  reason text check (reason in ('free_version', 'evidence_against', 'guesswork', 'too_slow')),
  outcome_note text, -- the reason in words
  merged_into bigint,
  free_checked_on date, -- when we searched for a free version; empty when the search failed
  free_link text check (free_link ~ '^https://'),
  -- Shape it
  does text check (does in ('explain', 'track', 'automate', 'challenge')),
  form text,
  -- Weigh it
  one_person boolean, -- can one person make a first version without anyone else's data, permission or live systems?
  one_person_reason text,
  effort text generated always as (case one_person when true then 'under_a_week' when false then 'several_weeks' end) stored,
  next_date date,
  next_date_link text check (next_date_link ~ '^https://'),
  timing text check (timing in ('soon', 'this_year', 'no_rush')),
  -- Our best guess
  example_item_id text references item,
  example_note text, -- what the best real example of the same kind of idea showed
  example_exact boolean, -- exactly this idea, or only the closest one
  example_points integer check (example_points between 0 and 100), -- 0 when there is evidence only of the problem
  example_count integer not null default 0 check (example_count >= 0),
  rank integer check (rank between 1 and 3),
  foreign key (issue_id, item_id) references idea_signal,
  unique (issue_id, item_id, angle),
  unique (issue_id, id),
  unique (issue_id, rank),
  foreign key (issue_id, merged_into) references idea_path (issue_id, id),
  constraint a_dropped_idea_has_a_reason check (outcome <> 'dropped' or (reason is not null and has_text(outcome_note))),
  constraint only_a_dropped_idea_has_a_reason check (outcome = 'dropped' or reason is null),
  constraint a_merged_idea_names_the_other check ((outcome = 'merged') = (merged_into is not null) and (outcome <> 'merged' or has_text(outcome_note))),
  constraint a_free_version_has_its_link check (reason is distinct from 'free_version' or num_nonnulls(free_link, free_checked_on) = 2),
  constraint a_kept_idea_is_shaped_and_weighed check (outcome <> 'kept' or num_nonnulls(does, form, one_person, one_person_reason, timing) = 5),
  constraint too_slow_is_worked_out check ((reason is not distinct from 'too_slow') = (outcome <> 'merged' and coalesce(reason, 'too_slow') = 'too_slow' and one_person is not distinct from false and timing is not distinct from 'soon')),
  constraint a_best_guess_has_proof check (rank is null or (outcome = 'kept' and example_points > 0 and has_text(example_note) and example_exact is not null))
);

create trigger guard before insert or update or delete on idea_signal for each row execute function guard_open_month();
create trigger guard before insert or update or delete on idea_path for each row execute function guard_open_month();

-- A signal is shown with all four ways of looking, or not at all.
create function check_four_angles() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
begin
  if exists (select from idea_signal where (issue_id, item_id) = (new.issue_id, new.item_id))
     and (select count(*) from idea_path where (issue_id, item_id) = (new.issue_id, new.item_id)) <> 4 then
    raise exception 'A signal needs an idea for each of the four ways of looking' using errcode = 'check_violation';
  end if;
  return null;
end $$;
create constraint trigger four_angles after insert or update on idea_signal deferrable initially deferred for each row execute function check_four_angles();

-- The way forward, written for the three best guesses. Ideas from before this change have no path and stay off the new page.
alter table idea
  add column path_id bigint references idea_path,
  add column ai_does text[],
  add column people_do text[],
  add column resources jsonb, -- [{name, what, link}]
  add column similar_example jsonb, -- {who, found, limits, link}
  add column warning_case jsonb, -- {who, found, instead, link}
  add column role_uses jsonb, -- {consultant, engineer, student}
  add constraint a_best_guess_is_complete check (path_id is null or (
    num_nonnulls(ai_does, people_do, resources, similar_example, warning_case, role_uses) = 6 and cardinality(ai_does) > 0 and cardinality(people_do) > 0
    and similar_example ->> 'link' ~ '^https://' and warning_case ->> 'link' ~ '^https://' and role_uses ?& array['consultant', 'engineer', 'student']));
create unique index one_way_forward_per_path on idea (path_id) where replaced_at is null;

-- What readers see ----------------------------------------------------------------------------------------------
create view pilot.idea_signals as select s.*, item_is_person_only(s.item_id) as person_only from idea_signal s;
create view pilot.idea_paths as select p.*, item_is_person_only(p.item_id) as person_only from idea_path p;
create view pilot.best_ideas as
  select d.*, i.path_id, i.ai_does, i.people_do, i.resources, i.similar_example, i.warning_case, i.role_uses, p.rank
  from pilot.ideas d join idea i on i.id = d.id join idea_path p on p.id = i.path_id where p.rank is not null;

-- Closing a month also copies its paths.
alter function freeze_issue(date, jsonb) rename to freeze_radar;
create function freeze_issue(wanted date, not_read jsonb default '[]') returns integer language plpgsql set search_path = tracker, pg_temp as $$
declare copied integer;
begin
  insert into issue (month) values (wanted) on conflict do nothing;
  if (select frozen_at from issue where month = wanted) is null then
    insert into issue_record (issue_id, record_type, record_id, person_only, copy)
      select wanted, 'idea_signal', v.item_id, v.person_only, to_jsonb(v) from pilot.idea_signals v where v.issue_id = wanted
      union all select wanted, 'idea_path', v.id::text, v.person_only, to_jsonb(v) from pilot.idea_paths v where v.issue_id = wanted
      union all select wanted, 'best_idea', v.id::text, v.person_only, to_jsonb(v) from pilot.best_ideas v where v.issue_id = wanted;
    get diagnostics copied = row_count;
  end if;
  return freeze_radar(wanted, not_read) + coalesce(copied, 0);
end $$;

grant select on idea_signal, idea_path to owner, pipeline;
grant insert, update on idea_signal, idea_path to pipeline;
grant usage on all sequences in schema tracker to pipeline;
grant select on pilot.idea_signals, pilot.idea_paths, pilot.best_ideas to reader, owner, pipeline, desk;
