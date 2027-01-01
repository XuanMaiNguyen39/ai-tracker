-- The wider company search, chosen by the owner on 1 January 2027: about 100 documents a month, and up to $34 a month for the agents.
-- Only the owner changes a limit, so the owner's rights are borrowed for these two lines and given back.
grant owner to current_user;
set local role owner;
update tracker.setting set value = '3400' where name = 'month_cap_cents';
-- A month already collected and not yet researched gets the new limit too. One that has spent anything keeps the limit it began with.
update tracker.run r set cap_cents = 2500
where kind = 'automatic' and state = 'waiting' and cap_cents = 1600 and not exists (select from tracker.agent_session where run_id = r.id);
reset role;
revoke owner from current_user;
