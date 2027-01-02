-- The ideas a visitor chooses from: every idea of the five signals on the page, and one more for each signal. Nothing is chosen in advance.
-- This is the page's own wording. Scores and examples stay with the idea's path, so a correction there reaches the page too, and the old plans stay stored.
set search_path = tracker;

create table idea_option (
  id bigint generated always as identity primary key,
  issue_id date not null,
  item_id text not null,
  place integer not null check (place between 1 and 5), -- its order under its signal
  name text not null check (has_text(name)),
  says text not null check (has_text(says)),
  good_to_know text check (good_to_know is null or has_text(good_to_know)),
  tag text check (tag in ('recommended', 'customer')),
  effort text not null check (effort in ('under_a_week', 'several_weeks')),
  timing text not null check (timing in ('soon', 'this_year', 'no_rush')),
  estimated boolean not null, -- its effort and timing are a quick estimate, not checked
  path_id bigint,
  brief jsonb check (brief is null or (jsonb_typeof(brief) = 'object' and has_text(brief ->> 'pitch'))), -- empty until it is researched. db/options.ts checks the rest
  foreign key (issue_id, item_id) references idea_signal,
  foreign key (issue_id, path_id) references idea_path (issue_id, id),
  unique (issue_id, name),
  unique (path_id),
  constraint only_the_extra_idea_has_no_path check ((tag is not distinct from 'customer') = (path_id is null))
);

create view pilot.idea_options as
  select o.id, o.issue_id, o.item_id, o.place, o.name, o.says, o.good_to_know, o.tag, o.effort, o.timing, o.estimated, o.brief,
         p.does, p.form, nullif(p.example_points, 0) as points, p.example_note as example, p.standing
  from idea_option o left join idea_path p on p.id = o.path_id;

grant select on idea_option to owner, pipeline;
grant insert, update on idea_option to pipeline;
grant usage on all sequences in schema tracker to pipeline;
grant select on pilot.idea_options to reader, owner, pipeline, desk;
