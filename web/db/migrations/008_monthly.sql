-- What the monthly run needs: finished pieces of work, and texts that a later run replaces.
set search_path = tracker;

-- Each finished piece of a run, so a run that stopped carries on and never pays for the same work twice.
create table work (
  run_id text not null references run,
  key text not null, -- such as extract:142
  result jsonb not null,
  done_at timestamptz not null default now(),
  primary key (run_id, key)
);
create trigger history before update or delete on work for each row execute function refuse_change();
grant select on work to owner;
grant select, insert on work to pipeline;

-- A rewritten text replaces the old one on screen. The old one stays on record.
alter table reader_advice add replaced_at timestamptz;
alter table topic_reading add replaced_at timestamptz;
alter table idea add replaced_at timestamptz;
alter table skill add replaced_at timestamptz;
alter table topic_reading drop constraint topic_reading_issue_id_topic_key;
create unique index one_reading_per_topic on topic_reading (issue_id, topic) where replaced_at is null;

-- The four views again, now without replaced texts. Their columns are unchanged.
do $$
declare name text; words text;
begin
  foreach name in array array['advice', 'topic_readings', 'ideas', 'skills'] loop
    words := rtrim(pg_get_viewdef(format('pilot.%I', name)::regclass), ';');
    execute format('create or replace view pilot.%I as %s and %s.replaced_at is null', name, words,
      case name when 'advice' then 'a' when 'topic_readings' then 't' when 'ideas' then 'd' else 'k' end);
  end loop;
end $$;
