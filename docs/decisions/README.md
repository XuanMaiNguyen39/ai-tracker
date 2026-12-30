# Decision log

Decisions D1 to D16 and the owner's decisions of 30 December 2026 are recorded, with reasons, in the
[architecture's "Decisions and coverage" tab](https://claude.ai/artifact/LYfoCZyURu99XzW1bhsyN1#87b38aef-a9cd).
They are not copied here, so there is one version of each. Decisions made while building are added below.

| # | Date | Decision | Why |
|---|---|---|---|
| B1 | 2026-12-30 | The confidential-names list stays in an untracked file, `.confidential-names` | The list is itself confidential |
| B2 | 2026-12-30 | Protection is set to "All Deployments" before anything is deployed | Vercel's default leaves the production address open to anyone ([docs](https://vercel.com/docs/deployment-protection)) |
| B3 | 2026-12-30 | Package 0 uses Vercel's free plan. Pro starts with the first scheduled run (D14) | "All Deployments" protection is on every plan, so the gate can be met at no cost |
| B4 | 2026-12-30 | Sign in with Vercel uses a one-time code check (PKCE) and no client secret. It asks for the account id only | One less key to store and replace. Only the owner's id is let in |
| B5 | 2026-12-30 | Sign-in is checked before every request and again inside each page | One missed check does not expose a page |
| B6 | 2026-12-30 | The GitHub repository is public, and work is only ever added to it | The owner's choice. The website and its data stay private. Checks run on uploads by the owner's account, not on strangers' proposals |
