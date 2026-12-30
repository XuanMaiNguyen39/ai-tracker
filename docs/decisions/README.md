# Decision log

Decisions D1 to D16 and the owner's decisions of 30 December 2026 are recorded, with reasons, in the
[architecture's "Decisions and coverage" tab](https://claude.ai/artifact/LYfoCZyURu99XzW1bhsyN1#87b38aef-a9cd).
They are not copied here, so there is one version of each. Decisions made while building are added below.

| # | Date | Decision | Why |
|---|---|---|---|
| B1 | 2026-12-30 | The confidential-names list stays in an untracked file, `.confidential-names` | The list is itself confidential |
| B2 | 2026-12-30 | Protection is set to "All Deployments" before anything is deployed | Vercel's default leaves the production address open to anyone ([docs](https://vercel.com/docs/deployment-protection)) |
| B3 | 2026-12-30 | Package 0 uses Vercel's free plan. Pro starts with the first scheduled run (D14) | "All Deployments" protection is on every plan, so the gate can be met at no cost |
