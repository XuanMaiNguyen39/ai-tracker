-- Judging a signal. On screen a signal is one development, which this database calls an item, so its rating belongs to the item.
set search_path = tracker;

create type rating_level as enum ('low_priority', 'watch', 'look_closer', 'act_now');

alter table item
  add column kind text check (kind in ('opportunity', 'risk', 'rule')), -- good news, bad news or a law; it never changes the sum
  add column signal_type text check (signal_type in ('Enterprise use', 'Competitor move', 'New capability', 'Open source', 'Market data', 'Law and rules', 'Skills and jobs', 'Security')),
  add column current_rating_id bigint;

create table item_theme (
  item_id text not null references item,
  theme_id text not null references theme,
  main boolean not null default true, -- the one its dot lights up
  primary key (item_id, theme_id)
);
create unique index one_main_theme on item_theme (item_id) where main;

create table rating_version (
  id text primary key,
  rules jsonb not null, -- the allowed levels, the lines between them and every word shown for them
  added_on date not null default today(),
  approved_on date
);

create table customer_need (
  rating_version text not null references rating_version,
  id text not null,
  name text not null check (has_text(name)),
  evidence numeric not null check (evidence between 0 and 10), -- how much it matters, how poorly it is met, and its market
  priority numeric not null check (priority between 0 and 1),  -- the owner's own point, always shown apart from the evidence
  primary key (rating_version, id)
);

create table item_rating (
  id bigint generated always as identity primary key,
  item_id text not null references item,
  run_id text not null references run,
  rating_version text not null references rating_version,
  rated_by text not null check (rated_by in ('agent', 'blind_agent', 'owner')),
  agent_version text,
  reach numeric not null,
  impact numeric not null,
  effort numeric not null check (effort > 0),
  proof smallint not null check (proof between 0 and 4),
  need text, -- empty when it fits none of the needs: then it has no need score and no dot
  reach_reason text not null check (has_text(reach_reason)),
  impact_reason text not null check (has_text(impact_reason)),
  effort_reason text not null check (has_text(effort_reason)),
  confidence numeric not null check (confidence between 0 and 100),
  rice numeric not null check (rice >= 0),
  need_evidence numeric,
  need_priority numeric,
  need_score numeric check (need_score between 0 and 10),
  level rating_level,
  needs_proof boolean not null default false,
  attack text check (attack in ('confirmed', 'not_confirmed')), -- empty for everything that is not an attack
  attack_confirmed_on date,
  attack_evidence_id text,
  attack_confirmed_by text check (attack_confirmed_by in ('code', 'owner')),
  held_reason text,
  blind_pair_id bigint references item_rating,
  level_override rating_level,
  override_reason text,
  final_level rating_level generated always as (coalesce(level_override, level)) stored,
  made_at timestamptz not null default now(),
  unique (item_id, id),
  foreign key (rating_version, need) references customer_need (rating_version, id),
  constraint need_and_level_together check (num_nonnulls(need, need_evidence, need_priority, need_score, level) in (0, 5)),
  constraint a_confirmed_attack_has_its_record check ((attack is not distinct from 'confirmed') = (num_nonnulls(attack_confirmed_on, attack_evidence_id, attack_confirmed_by) = 3)),
  constraint an_unconfirmed_attack_stops_at_watch check (attack is distinct from 'not_confirmed' or level <= 'watch'),
  constraint act_now_needs_proof check (level is distinct from 'act_now' or proof >= 3),
  constraint a_held_rating_is_not_act_now check (held_reason is null or level <= 'look_closer'),
  constraint override_only_lowers check (level_override < level),
  constraint override_needs_a_reason check ((level_override is null) = (override_reason is null) and (override_reason is null or has_text(override_reason))),
  constraint only_the_owner_overrides check (level_override is null or rated_by = 'owner')
);
alter table item add constraint current_rating_is_its_own foreign key (id, current_rating_id) references item_rating (item_id, id);

-- The exact evidence behind each part of a rating.
create table rating_evidence (
  rating_id bigint not null references item_rating,
  part text not null check (part in ('reach', 'impact', 'confidence', 'effort')),
  evidence_id text not null,
  evidence_revision integer not null,
  primary key (rating_id, part, evidence_id),
  foreign key (evidence_id, evidence_revision) references evidence (id, revision)
);

create trigger history before update or delete on item_rating for each row execute function refuse_change();
create trigger history before update or delete on rating_evidence for each row execute function refuse_change();
create trigger history before update or delete on customer_need for each row execute function refuse_change();
create trigger guard before update or delete on rating_version for each row execute function guard_outlook_version();

-- Only a rule, or an attack an official record confirms, can have the highest impact.
create function guard_rating() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
declare rules jsonb; about item;
begin
  select r.rules into rules from rating_version r where r.id = new.rating_version;
  select * into about from item where id = new.item_id;
  if not (rules -> 'reach' @> to_jsonb(new.reach) and rules -> 'impact' @> to_jsonb(new.impact) and rules -> 'effort' @> to_jsonb(new.effort)) then
    raise exception 'A rating uses only the levels its version lists' using errcode = 'check_violation';
  end if;
  if about.kind is null or about.signal_type is null then
    raise exception '% needs a kind and a type before it is rated', new.item_id using errcode = 'check_violation';
  end if;
  if new.impact = (rules -> 'impact' ->> -1)::numeric and about.kind <> 'rule' and new.attack is distinct from 'confirmed' then
    raise exception 'The highest impact needs a rule or an attack that an official record confirms' using errcode = 'check_violation';
  end if;
  if new.attack = 'confirmed' and not exists (select from evidence where id = new.attack_evidence_id and item_id = new.item_id and check_result = 'passed') then
    raise exception 'An attack is confirmed by checked evidence about it' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger guard before insert on item_rating for each row execute function guard_rating();

-- What readers see ----------------------------------------------------------------------------------------------
create view pilot.rating_versions as select * from rating_version;

-- The item's copy carries its rating, so closing a month keeps both. New columns go last; old copies simply lack them.
create or replace view pilot.items as
  select i.id, i.status, i.review_state, i.short_name, i.title, i.event_date, date_trunc('month', i.event_date)::date as month, i.organisation, i.topic,
         i.whats_new, i.action, i.action_reader, i.start_up, i.capability_marker, i.industries, i.functions, i.regions,
         i.caution, i.caution_reason, i.first_seen, i.last_evidence, i.state_changed_at, i.run_id,
         s.final_label as label, s.points, s.result, s.proof, s.scoring_version,
         coalesce(s.agent_version = 'trial', false) as trial_score, -- scored by hand before the Scorer exists, and marked so on screen
         coalesce(i.status = 'live' and s.final_label >= 'Watch', false) as on_map, -- worked out, never stored
         (select jsonb_object_agg(kind, body) from (select distinct on (kind) kind, body from text_block where item_id = i.id and live_at is not null order by kind, live_at desc, id desc) t) as texts,
         (select jsonb_agg(jsonb_build_object('source', x.source_id, 'publisher', p.publisher, 'view', p.publisher_view, 'url', x.url) order by x.source_id) from item_source x join source p on p.id = x.source_id where x.item_id = i.id) as sources,
         item_is_person_only(i.id) as person_only,
         i.kind, i.signal_type,
         (select jsonb_agg(theme_id order by main desc, theme_id) from item_theme where item_id = i.id) as themes,
         (select to_jsonb(r) - '{item_id,agent_version,blind_pair_id}'::text[] || jsonb_build_object('need_name', n.name, 'month', u.covers_month)
            from item_rating r join run u on u.id = r.run_id left join customer_need n on n.rating_version = r.rating_version and n.id = r.need where r.id = i.current_rating_id) as rating
  from item i left join score s on s.id = i.current_score_id
  where i.status not in ('candidate', 'rejected') and i.merged_into is null;

grant select on item_theme, rating_version, customer_need, item_rating, rating_evidence to owner, pipeline;
grant insert on item_theme, item_rating, rating_evidence to pipeline;
grant insert, update on item_theme to owner;
grant insert on item_rating to owner;
grant insert, update on rating_version to owner;
grant insert on customer_need to owner;
grant usage on all sequences in schema tracker to owner, pipeline;
grant select on pilot.rating_versions to reader, owner, pipeline, desk;
