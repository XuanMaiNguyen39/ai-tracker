-- Gives the desk's new functions to desk_actions, as 010 did for the first two. The login holds the role only while it does this.
do $$
declare f regprocedure;
begin
  execute format('grant desk_actions to %I', current_user);
  grant create on schema desk to desk_actions;
  revoke all on all functions in schema desk from public;
  grant execute on all functions in schema desk to desk;
  grant usage on schema desk to owner; -- the monthly run closes a month past its time before it starts
  grant execute on function desk.close_what_is_due() to owner;
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'desk'::regnamespace and pg_get_userbyid(p.proowner) <> 'desk_actions' loop
    execute format('alter function %s owner to desk_actions', f);
  end loop;
  revoke create on schema desk from desk_actions;
  grant usage on schema desk to desk_actions; -- one function calls another
  execute format('revoke desk_actions from %I', current_user);
end $$;

-- Finishing by hand still waits for a run that is going. Only the closing itself is now shared with the automatic close.
do $$ begin execute format('grant desk_actions to %I', current_user); grant create on schema desk to desk_actions; end $$;
create or replace function desk.finish_month(wanted date) returns integer language plpgsql security definer set search_path = tracker, pg_temp as $$
begin
  if not exists (select from issue where month = wanted) then raise exception 'There is no such month' using errcode = 'no_data_found'; end if;
  if exists (select from issue where month = wanted and frozen_at is not null) then raise exception 'This month is already finished' using errcode = 'check_violation'; end if;
  if exists (select from run where covers_month = wanted and kind in ('automatic', 'one_click') and state not in ('finished', 'stopped')) then raise exception 'A run for this month has not finished yet' using errcode = 'check_violation'; end if;
  return close_month(wanted);
end $$;

revoke create on schema desk from desk_actions;
do $$ begin execute format('revoke desk_actions from %I', current_user); end $$;
