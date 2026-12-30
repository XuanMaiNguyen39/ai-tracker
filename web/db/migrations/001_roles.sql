-- The four roles from the architecture, plus the role a public site would use.
-- They cannot sign in themselves. Login users with passwords are made in Neon and given one of these.
do $$
declare name text;
begin
  foreach name in array array['migrator', 'owner', 'pipeline', 'reader', 'public_reader'] loop
    if not exists (select from pg_roles where rolname = name) then execute format('create role %I nologin', name); end if;
  end loop;
  execute format('grant migrator to %I', current_user);
end $$;

create schema tracker authorization migrator;     -- every record
create schema pilot authorization migrator;       -- what reader pages may see while the owner is the only reader
create schema public_site authorization migrator; -- the stricter set, for a public site

grant usage on schema tracker to owner, pipeline;
grant usage on schema pilot to reader, owner, pipeline;
grant usage on schema public_site to public_reader, owner;
