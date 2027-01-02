-- Gives the new function to desk_actions, as 010 and 017 did for the others. The login holds the role only while it does this.
do $$ begin execute format('grant desk_actions to %I', current_user); grant create on schema desk to desk_actions; end $$;
alter function desk.save_signal(text, text) owner to desk_actions;
revoke create on schema desk from desk_actions;
do $$ begin execute format('revoke desk_actions from %I', current_user); end $$;
