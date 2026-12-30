# Product documents

The readable versions are Claude Docs. They need the owner's sign-in.

- [Architecture](https://claude.ai/artifact/LYfoCZyURu99XzW1bhsyN1): how it is built, build packages and gates
- [Product specification](https://claude.ai/artifact/569BWYMY16RvDjJNBxFnLj): what it must do
- [Design handoff](https://claude.ai/artifact/S9V8whpT7MMrMDuMod27G5) and [design canvas](https://claude.ai/artifact/Y3eBpuR1isW5vFUm9WhP1K)

If the first two disagree, the specification wins unless the change is listed in the architecture's "Decisions and coverage" tab.

## Status (30 December 2026)
The architecture matches specification draft 2. The owner has not yet formally approved the draft itself. Defaults to confirm at the package 1 gate: the calendar shows twelve months, and at most five developments are highlighted per month.

Added the same day: the architecture's Discovery plan. It brings a sixth agent (the Scout, web search only, weekly), a lead table, new fields on `source` and `report_finding`, and three owner actions. The automatic run reads 45 documents a month. Read that tab and the updated Data model before building the package 1 database.

For package 3: read the Vendor plan's "Four industry data sources" section. Adapter code summarises large data files before an agent sees them (D22). The Cloudflare token is added by the Vercel Sandbox firewall and never passed to the collector (D23). Cloudflare stays off until its token exists.
