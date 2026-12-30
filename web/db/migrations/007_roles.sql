-- Two roles for the owner's desk on the website. This file runs as the login itself, because only it may hand out the roles it made.
-- desk: what the website uses. It reads the desk's views and calls its few functions, and nothing else.
-- desk_actions: owns those functions, so they act for the owner. Nobody is given this role.
do $$
declare name text;
begin
  foreach name in array array['desk', 'desk_actions'] loop
    if not exists (select from pg_roles where rolname = name) then execute format('create role %I nologin', name); end if;
  end loop;
  grant owner to desk_actions;
  if exists (select from pg_roles where rolname = 'website') then grant desk to website; end if;
end $$;
create schema desk authorization migrator;
