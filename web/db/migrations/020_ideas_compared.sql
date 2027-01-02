-- A month can weigh more signals than the five it walks through. The others step aside with a reason, and their ideas still compete.
set search_path = tracker;

alter table idea_signal
  alter column place drop not null,
  add column set_aside text check (set_aside is null or has_text(set_aside)), -- why it is no longer one of the five on the page
  add constraint shown_or_set_aside check ((place is null) = (set_aside is not null));
alter table idea_path
  add column standing text check (standing is null or has_text(standing)), -- why a best guess stays, moves or is new, after new signals joined
  add constraint only_a_best_guess_has_a_standing check (standing is null or rank is not null);

create or replace view pilot.idea_signals as
  select s.issue_id, s.item_id, s.run_id, s.place, s.question, s.sample, item_is_person_only(s.item_id) as person_only, s.set_aside from idea_signal s;
create or replace view pilot.idea_paths as
  select p.id, p.issue_id, p.item_id, p.angle, p.saw, p.saw_link, p.name, p.says, p.outcome, p.reason, p.outcome_note, p.merged_into, p.free_checked_on, p.free_link, p.does, p.form,
         p.one_person, p.one_person_reason, p.effort, p.next_date, p.next_date_link, p.timing, p.example_item_id, p.example_note, p.example_exact, p.example_points, p.example_count, p.rank,
         item_is_person_only(p.item_id) as person_only, p.standing
  from idea_path p;
