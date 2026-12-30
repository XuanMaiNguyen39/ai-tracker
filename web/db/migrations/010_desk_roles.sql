-- Gives the desk's two functions to desk_actions, so they act for the owner while the website itself never does.
-- The login holds the role only while it does this.
do $$ begin
  execute format('grant desk_actions to %I', current_user);
  grant create on schema desk to desk_actions;
end $$;
alter function desk.review(text, text, text, text, text) owner to desk_actions;
alter function desk.finish_month(date) owner to desk_actions;
revoke create on schema desk from desk_actions;
do $$ begin execute format('revoke desk_actions from %I', current_user); end $$;
