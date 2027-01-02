-- The owner's saved signals: a list for more thinking. It changes nothing about a signal, and only the desk's role can open it.
set search_path = tracker;
create table saved_signal (
  item_id text primary key references item,
  category text not null check (category in ('star', 'idea', 'proof', 'no')), -- interesting, big idea, supporting evidence, not for me
  saved_at timestamptz not null default now()
);
grant select, insert, update, delete on saved_signal to owner;

-- A signal merged into another counts as the other one.
create view desk.saved_signals as
  select distinct on (coalesce(i.merged_into, i.id)) coalesce(i.merged_into, i.id) as id, v.category, v.saved_at
  from saved_signal v join item i on i.id = v.item_id order by coalesce(i.merged_into, i.id), v.saved_at desc;
grant select on desk.saved_signals to desk;

-- Saves a signal under one category, or takes it off when no category is given.
create function desk.save_signal(wanted_id text, wanted_category text) returns void language plpgsql security definer set search_path = tracker, pg_temp as $$
begin
  if not exists (select from item where id = wanted_id and merged_into is null and status not in ('candidate', 'rejected')) then raise exception 'There is no such signal' using errcode = 'no_data_found'; end if;
  delete from saved_signal where item_id in (select id from item where merged_into = wanted_id);
  if wanted_category is null then delete from saved_signal where item_id = wanted_id;
  else insert into saved_signal (item_id, category) values (wanted_id, wanted_category) on conflict (item_id) do update set category = excluded.category;
  end if;
end $$;
revoke all on function desk.save_signal(text, text) from public;
grant execute on function desk.save_signal(text, text) to desk;
