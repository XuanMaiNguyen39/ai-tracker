-- What the collector did with each source in each run: read, missed after three tries, or refused by the policy gate.
set search_path = tracker;

create table collection (
  run_id text not null references run,
  source_id text not null references source,
  result text not null check (result in ('read', 'missed', 'refused')),
  reason text,
  found integer not null default 0 check (found >= 0), -- documents seen
  added integer not null default 0 check (added >= 0 and added <= found), -- documents not seen before
  finished_at timestamptz not null default now(),
  primary key (run_id, source_id),
  constraint anything_but_read_needs_a_reason check (result = 'read' or has_text(reason))
);
grant select on collection to owner;
grant select, insert, update on collection to pipeline;
