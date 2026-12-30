# Package 0: what the owner does

Only the owner can create accounts, accept terms and enter passwords. Nothing here costs money.
Never paste a password or key into a chat or a file in this project.

1. **GitHub:** sign in on this Mac with `gh auth login`. The build uploads to the existing `ai-tracker` repository, which is public. Done.
2. **Vercel:** sign up on the free Hobby plan, then sign in on this Mac with `npx --yes vercel@69.11.0 login`.
3. **Project mailbox:** create an email address used only by the tracker. It is the contact address sent to the SEC. The SEC feed stays off until it exists.
4. **Vercel support:** ask whether the collector is allowed. Suggested text:
   > We plan a private app on Vercel. Once a month, plus a small daily check, it reads about ten official feeds and APIs (such as arXiv, SEC EDGAR and the US Federal Register) from Vercel Sandbox, within each publisher's terms and rate limits. Your fair-use page lists "scrapers" as never fair use. Is this allowed?

Neon, Resend, Healthchecks.io and Console credit are not needed for this gate.

## Then the build does, in this order
1. Create the Vercel project and set Deployment Protection to **All Deployments**.
2. Only after that, deploy the sign-in page.
3. Open every address in a signed-out browser. The gate passes if each one shows only a sign-in page, and the owner can sign in.
