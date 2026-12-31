-- The radar: themes, the claim each one makes, the signals for and against it, and its outlook month by month.
set search_path = tracker;

create sequence theme_number;
create sequence claim_number;

-- The one order every page uses: the radar clockwise from the top, and every list.
create table area (
  id text primary key,
  sort_order smallint not null unique check (sort_order between 1 and 3),
  name text not null check (has_text(name)),
  question text not null check (has_text(question))
);
insert into area values
  ('people', 1, 'People & Trust', 'How are jobs, skills, safety and laws changing?'),
  ('business', 2, 'Business', 'Is AI making or saving companies money?'),
  ('technology', 3, 'Tech', 'What can the technology do now, and who controls it?');

create table theme (
  id text primary key default next_id('TH', 'tracker.theme_number'),
  area_id text not null references area, -- a theme that changes area is a new theme
  name text not null check (has_text(name)),
  short_name text not null check (has_text(short_name) and char_length(short_name) <= 24), -- beside its dot
  meaning text not null check (has_text(meaning)), -- one plain sentence
  joined_because text not null check (has_text(joined_because)),
  reader_question text not null check (has_text(reader_question)), -- shown while it is too early to say
  state text not null default 'new' check (state in ('new', 'live', 'retired'))
);

-- Each area has five fixed places around the circle, so a dot only ever moves in or out.
create table theme_position (
  theme_id text not null references theme,
  place smallint not null check (place between 1 and 5),
  from_month date not null check (is_month(from_month)),
  to_month date check (is_month(to_month) and to_month >= from_month), -- the last month it holds the place
  primary key (theme_id, from_month)
);

create table theme_change (
  id bigint generated always as identity primary key,
  month date not null references issue,
  kind text not null check (kind in ('joined', 'merged', 'split', 'left')),
  themes text[] not null check (cardinality(themes) > 0),
  reason text not null check (has_text(reason)),
  decided_by text not null check (decided_by in ('code', 'owner')),
  check (kind = 'joined' or decided_by = 'owner') -- only a new theme appears by itself
);

create table claim (
  id text primary key default next_id('CL', 'tracker.claim_number'),
  theme_id text not null references theme,
  wording text not null check (has_text(wording)),
  in_plain_words text not null check (has_text(in_plain_words)),
  question_asked text, -- the source's own question, word for word, when a survey decides it
  deciding_reading text not null check (has_text(deciding_reading)), -- which figure or decision counts
  threshold text not null check (has_text(threshold)),
  decided_by text not null check (has_text(decided_by)), -- the public source that will settle it
  ends_on date not null,
  starts_on date not null check (is_month(starts_on)), -- the month whose end the starting outlook describes
  starting_outlook double precision not null check (starting_outlook between 0.05 and 0.95),
  starting_reasons text not null check (has_text(starting_reasons)),
  published_at timestamptz,
  replaced_at timestamptz check (replaced_at is null or published_at is not null),
  answer text check (answer in ('true', 'false', 'void')),
  answered_on date,
  void_reason text,
  check ((answered_on is null) = (answer is null)),
  check ((answer is not distinct from 'void') = coalesce(has_text(void_reason), false)) -- a void claim stays out of the average error
);
create unique index one_claim_per_theme on claim (theme_id) where published_at is not null and replaced_at is null;

-- Who was asked what. A changed question is a new measure, so one line never joins two questions.
create table measure (
  id bigint generated always as identity primary key,
  theme_id text not null references theme,
  who_is_measured text not null check (has_text(who_is_measured)),
  question text not null check (has_text(question)),
  unit text not null check (has_text(unit)),
  source_id text not null references source
);
create table measure_reading (
  measure_id bigint not null references measure,
  read_on date not null,
  value double precision not null,
  sample text not null check (has_text(sample)),
  period text not null check (has_text(period)),
  margin double precision check (margin >= 0), -- empty means the publisher gives none, and the page says so
  url text not null check (url ~ '^https?://'),
  primary key (measure_id, read_on)
);

alter table evidence add column proof smallint check (proof between 0 and 4); -- the same five levels as the score's Proof

create table origin_group (
  id bigint generated always as identity primary key,
  what text not null check (has_text(what)) -- the study, event or announcement
);

create table signal (
  id bigint generated always as identity primary key,
  claim_id text not null references claim,
  evidence_id text not null,
  evidence_revision integer not null,
  origin_id bigint not null references origin_group,
  issue_id date references issue, -- empty for background: it was known before the starting outlook, so it counts but moves nothing
  run_id text not null references run,
  direction text not null check (direction in ('supports', 'contradicts', 'neither')), -- "neither" shows and counts for nothing
  bearing text not null check (bearing in ('direct', 'indirect')),
  vendor boolean not null, -- a company measuring a product it sells, whatever its Proof
  removed_in date references issue, -- the month a withdrawal or rejection takes effect
  removed_reason text,
  unique (claim_id, evidence_id),
  foreign key (evidence_id, evidence_revision) references evidence (id, revision),
  check ((removed_in is null) = (removed_reason is null) and (removed_reason is null or has_text(removed_reason))),
  check (removed_in >= issue_id)
);

-- Separate origins counted by hand while the starting outlook was set. Each counts towards the five signals.
-- A later report from one of them waits until its earlier evidence is recorded as a background signal.
create table counted_origin (
  claim_id text not null references claim,
  origin_id bigint not null references origin_group,
  primary key (claim_id, origin_id)
);

create table outlook_version (
  id text primary key,
  rules jsonb not null,
  added_on date not null default today(),
  approved_on date -- until the owner approves a version, it may only be used on made-up data
);

create table outlook (
  claim_id text not null references claim,
  issue_id date not null references issue,
  version text not null references outlook_version,
  before double precision not null,
  after double precision not null check (after between 0.05 and 0.95),
  low double precision not null,
  high double precision not null,
  independent integer not null check (independent >= 0),
  enough boolean not null, -- false shows "too early to say"
  working jsonb not null,
  primary key (claim_id, issue_id),
  check (low <= after and after <= high)
);

-- What each origin really did, after the ceilings, so a later correction undoes exactly that.
create table origin_effect (
  claim_id text not null,
  issue_id date not null,
  origin_id bigint not null references origin_group,
  signal_id bigint references signal, -- empty when a withdrawal left nothing behind
  why text not null check (why in ('new', 'stronger report', 'reversed', 'taken back')),
  factor double precision not null check (factor > 0),
  applied double precision not null check (applied > 0),
  primary key (claim_id, issue_id, origin_id),
  foreign key (claim_id, issue_id) references outlook on delete cascade
);

-- The timeline: what happened, and the dated events ahead that could move a theme.
create table milestone (
  id bigint generated always as identity primary key,
  theme_id text not null references theme,
  month date not null check (is_month(month)),
  date_words text, -- when the exact month is not known, such as "Late 2027"
  name text not null check (has_text(name) and char_length(name) <= 24),
  state text not null check (state in ('happened', 'coming', 'missed')),
  question text, -- the teaser for one that is coming
  what text not null check (has_text(what)),
  maker text, -- whose logo it carries
  item_id text references item,
  rank smallint not null default 1, -- the first one is named, the rest are counted
  check (state <> 'coming' or has_text(question))
);

create table takeaway (
  id bigint generated always as identity primary key,
  issue_id date not null references issue,
  run_id text not null references run,
  theme_id text not null references theme,
  reader audience not null,
  sentence text not null check (has_text(sentence)),
  action text not null check (has_text(action)),
  figure text not null check (has_text(figure)),
  figure_meaning text not null check (has_text(figure_meaning)),
  source_line text not null check (has_text(source_line)),
  review_state review_state not null default 'not_yet_reviewed' check (review_state <> 'lowered'),
  unique (issue_id, reader)
);

-- Rules ---------------------------------------------------------------------------------------------------------

create trigger history before update or delete on measure_reading for each row execute function refuse_change();
create trigger history before update or delete on origin_group for each row execute function refuse_change();
create trigger history before update or delete on measure for each row execute function refuse_change();
create trigger history before update or delete on theme_change for each row execute function refuse_change();

create function guard_claim() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
begin
  if old.published_at is not null and (tg_op = 'DELETE' or (new.theme_id, new.wording, new.question_asked, new.deciding_reading, new.threshold, new.ends_on, new.starts_on, new.decided_by, new.starting_outlook, new.starting_reasons, new.published_at)
      is distinct from (old.theme_id, old.wording, old.question_asked, old.deciding_reading, old.threshold, old.ends_on, old.starts_on, old.decided_by, old.starting_outlook, old.starting_reasons, old.published_at)) then
    raise exception 'A published claim never changes. Start a new one instead' using errcode = 'restrict_violation';
  end if;
  return coalesce(new, old);
end $$;
create trigger guard before update or delete on claim for each row execute function guard_claim();

-- Looked at when the transaction ends, so a theme, its claim and its measures can be added together.
create function check_theme_is_ready() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
declare t theme;
begin
  select * into t from theme where id = case tg_table_name when 'theme' then to_jsonb(new) ->> 'id' else to_jsonb(new) ->> 'theme_id' end;
  if t.state is distinct from 'live' then return null; end if;
  if not exists (select from claim where theme_id = t.id and published_at is not null and replaced_at is null) then
    raise exception 'Theme % needs a published claim before readers see it', t.id using errcode = 'check_violation';
  end if;
  if (select count(*) from measure m where m.theme_id = t.id and exists (select from measure_reading where measure_id = m.id)) < 2 then
    raise exception 'Theme % needs at least two measures with a reading', t.id using errcode = 'check_violation';
  end if;
  if not exists (select from theme_position where theme_id = t.id and to_month is null) then
    raise exception 'Theme % needs a place on the radar', t.id using errcode = 'check_violation';
  end if;
  if (select count(*) from theme where state = 'live') > 12 then
    raise exception 'At most 12 themes are live at once' using errcode = 'check_violation';
  end if;
  return null;
end $$;
create constraint trigger ready after insert or update on theme deferrable initially deferred for each row execute function check_theme_is_ready();
create constraint trigger ready after insert or update on claim deferrable initially deferred for each row execute function check_theme_is_ready();

create function guard_position() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
begin
  if exists (select from theme_position p join theme t on t.id = p.theme_id join theme mine on mine.id = new.theme_id
      where (p.theme_id = new.theme_id or (t.area_id = mine.area_id and p.place = new.place)) and (p.theme_id, p.from_month) <> (new.theme_id, new.from_month)
      and p.from_month <= coalesce(new.to_month, 'infinity') and new.from_month <= coalesce(p.to_month, 'infinity')) then
    raise exception 'That place is taken in those months' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger guard before insert or update on theme_position for each row execute function guard_position();

create function guard_signal() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
begin
  if tg_op = 'DELETE' then raise exception 'A signal is rejected with a reason, never deleted' using errcode = 'restrict_violation'; end if;
  if tg_op = 'UPDATE' then
    if (to_jsonb(new) - '{removed_in,removed_reason}'::text[]) is distinct from (to_jsonb(old) - '{removed_in,removed_reason}'::text[]) then
      raise exception 'A signal is rejected and added again, never edited' using errcode = 'restrict_violation';
    end if;
    if not is_owner() then raise exception 'Only the owner takes a signal back' using errcode = 'insufficient_privilege'; end if;
    if exists (select from issue where month in (old.removed_in, new.removed_in) and frozen_at is not null) then
      raise exception 'That month is finished. Take the signal back in the open month' using errcode = 'restrict_violation';
    end if;
    return new;
  end if;
  if (select frozen_at from issue where month = new.issue_id) is not null then
    raise exception 'That month is finished, so its signals are fixed. New evidence belongs to this month' using errcode = 'restrict_violation';
  end if;
  if new.removed_in is not null then raise exception 'A new signal cannot start rejected' using errcode = 'check_violation'; end if;
  if (new.issue_id is null) is distinct from ((select published from evidence where id = new.evidence_id and revision = new.evidence_revision)
      < (select starts_on + interval '1 month' from claim where id = new.claim_id)) then
    raise exception 'Evidence from before the starting outlook is background, and later evidence belongs to a month' using errcode = 'check_violation';
  end if;
  if not exists (select from evidence where id = new.evidence_id and revision = new.evidence_revision and check_result = 'passed' and proof is not null) then
    raise exception 'A signal needs checked evidence with a Proof level' using errcode = 'check_violation';
  end if;
  if not exists (select from claim where id = new.claim_id and published_at is not null and replaced_at is null and answer is null) then
    raise exception 'That claim is not open' using errcode = 'check_violation';
  end if;
  if (select count(distinct c.theme_id) from signal s join claim c on c.id = s.claim_id
      where s.evidence_id = new.evidence_id and c.theme_id <> (select theme_id from claim where id = new.claim_id)) > 1 then
    raise exception 'One piece of evidence bears on at most two themes' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger guard before insert or update or delete on signal for each row execute function guard_signal();

create function guard_outlook_version() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
begin
  if tg_op = 'DELETE' or (new.id, new.rules, new.added_on) is distinct from (old.id, old.rules, old.added_on) or old.approved_on is not null then
    raise exception 'A version of the weights never changes. Add a new one' using errcode = 'restrict_violation';
  end if;
  return new;
end $$;
create trigger guard before update or delete on outlook_version for each row execute function guard_outlook_version();

create function guard_outlook() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
declare previous double precision;
begin
  if (select frozen_at from issue where month = coalesce(new.issue_id, old.issue_id)) is not null then
    raise exception 'A published outlook never changes' using errcode = 'restrict_violation';
  end if;
  if tg_op = 'DELETE' then return old; end if; -- an open month is worked out again from its signals
  select after into previous from outlook where claim_id = new.claim_id and issue_id < new.issue_id order by issue_id desc limit 1;
  if abs(new.before - coalesce(previous, (select starting_outlook from claim where id = new.claim_id))) > 1e-9 then
    raise exception 'An outlook starts where the month before ended' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger guard before insert or update or delete on outlook for each row execute function guard_outlook();

create function guard_open_month() returns trigger language plpgsql set search_path = tracker, pg_temp as $$
begin
  if exists (select from issue where month in ((to_jsonb(old) ->> 'issue_id')::date, (to_jsonb(new) ->> 'issue_id')::date) and frozen_at is not null) then
    raise exception 'That month is finished, so it never changes' using errcode = 'restrict_violation';
  end if;
  return coalesce(new, old);
end $$;
create trigger guard before insert or update or delete on origin_effect for each row execute function guard_open_month();
create trigger guard before insert or update or delete on takeaway for each row execute function guard_open_month();

-- What readers see ----------------------------------------------------------------------------------------------
create view pilot.areas as select * from area;
create view pilot.themes as
  select t.id, t.area_id, t.name, t.short_name, t.meaning, t.joined_because, t.reader_question, t.state, p.place, p.from_month, p.to_month,
         c.id as claim_id, c.wording, c.in_plain_words, c.decided_by, c.deciding_reading, c.threshold, c.ends_on, c.starts_on, c.answer, c.answered_on, c.void_reason
  from theme t left join claim c on c.theme_id = t.id and c.published_at is not null and c.replaced_at is null
  left join lateral (select * from theme_position where theme_id = t.id order by from_month desc limit 1) p on true;
create view pilot.outlooks as
  select c.theme_id || ':' || o.issue_id as id, c.theme_id, o.claim_id, o.issue_id, o.before, o.after, o.low, o.high, o.independent, o.enough, o.version, o.working
  from outlook o join claim c on c.id = o.claim_id;
create view pilot.signals as
  select g.id, c.theme_id, g.claim_id, g.issue_id, g.direction, g.bearing, g.vendor, g.removed_in, g.removed_reason, o.what as origin, e.proof,
         e.item_id, e.finding, e.figure, e.unit, e.sample, e.period, e.url, e.published, s.publisher, s.lane = 'person_only' as person_only
  from signal g join claim c on c.id = g.claim_id join origin_group o on o.id = g.origin_id
  join evidence e on e.id = g.evidence_id and e.revision = g.evidence_revision join source s on s.id = e.source_id;
create view pilot.milestones as select * from milestone;
create view pilot.takeaways as select * from takeaway where review_state <> 'rejected';
create view pilot.theme_changes as select * from theme_change;

-- Closing a month also copies its radar.
alter function freeze_issue(date, jsonb) rename to freeze_records;
create function freeze_issue(wanted date, not_read jsonb default '[]') returns integer language plpgsql set search_path = tracker, pg_temp as $$
declare copied integer;
begin
  insert into issue (month) values (wanted) on conflict do nothing;
  if (select frozen_at from issue where month = wanted) is null then
    insert into issue_record (issue_id, record_type, record_id, person_only, copy)
      select wanted, 'theme', v.id, false, to_jsonb(v) from pilot.themes v where v.state <> 'retired'
      union all select wanted, 'outlook', v.id, false, to_jsonb(v) from pilot.outlooks v where v.issue_id = wanted
      union all select wanted, 'signal', v.id::text, v.person_only, to_jsonb(v) from pilot.signals v where v.issue_id = wanted or v.removed_in = wanted
      union all select wanted, 'milestone', v.id::text, false, to_jsonb(v) from pilot.milestones v
      union all select wanted, 'takeaway', v.id::text, false, to_jsonb(v) from pilot.takeaways v where v.issue_id = wanted;
    get diagnostics copied = row_count;
  end if;
  return freeze_records(wanted, not_read) + coalesce(copied, 0);
end $$;

-- Who can do what -----------------------------------------------------------------------------------------------
-- Only the monthly run's code writes an outlook. The owner can reject a signal, but nobody can type an outlook in.
grant select on counted_origin, area, theme, theme_position, theme_change, claim, measure, measure_reading, origin_group, signal, outlook_version, outlook, origin_effect, milestone, takeaway to owner, pipeline;
grant insert, update on theme, theme_position, claim, outlook_version, milestone, takeaway to owner;
grant insert on theme_change, measure, measure_reading, origin_group, counted_origin to owner;
grant update (removed_in, removed_reason) on signal to owner;
grant insert on theme, theme_position, theme_change, measure_reading, origin_group, signal to pipeline;
grant insert, update on milestone, takeaway to pipeline;
grant insert, update, delete on outlook, origin_effect to pipeline;
grant usage on all sequences in schema tracker to owner, pipeline;
grant select on pilot.areas, pilot.themes, pilot.outlooks, pilot.signals, pilot.milestones, pilot.takeaways, pilot.theme_changes to reader, owner, pipeline, desk;
