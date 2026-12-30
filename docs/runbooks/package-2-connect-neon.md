# Connect the online trial database

About 10 minutes. The free plan is enough. Neon's address contains a password: never paste it in a chat.

1. Sign up at https://neon.com and stay on the Free plan.
2. Create a project called `ai-tracker-trial`: Postgres 18, region AWS US East (N. Virginia), which is where the website runs.
3. Link the app: in `web/`, `neon login`, then `neon init -y --no-agent-setup --org-id ... --project-id ...`. This saves the address in `web/.env.local`, which Git ignores.
4. In Terminal, run `cd ~/Documents/ai-tracker/web && npm run db:online`. It uses the saved address. Without one, it asks you to paste the string from Neon's **Connect** button, and nothing shows while you paste.
5. It ends with "Done". The website must then be put online again to pick up the new setting.

If it stops, read the message. It is safe to run again: records are loaded only once, and the website gets a new password.
This database is for the trial only. The real one starts empty.
