# Product documents

The readable versions are Claude Docs. They need the owner's sign-in.

- [Architecture](https://claude.ai/artifact/LYfoCZyURu99XzW1bhsyN1): how it is built, build packages and gates
- [Product specification](https://claude.ai/artifact/569BWYMY16RvDjJNBxFnLj): what it must do
- [Design handoff](https://claude.ai/artifact/S9V8whpT7MMrMDuMod27G5) and [design canvas](https://claude.ai/artifact/Y3eBpuR1isW5vFUm9WhP1K)

If the first two disagree, the specification wins unless the change is listed in the architecture's "Decisions and coverage" tab.

## Known differences (30 December 2026)
Specification draft 2 follows the approved design. The owner has not yet formally approved the draft itself. Until the architecture is updated, use the specification for these:
- Reader pages are Dashboard, Evidence map, Ideas and Skills. SC-04, SC-05 and SC-08 are retired, so don't build the topics, capabilities, track record or compare addresses.
- An item can be "Listed" (shown as "Not scored yet") as soon as it has a source. A score is optional.
- New records: report finding, reader advice, topic reading. New item fields include `event_date`, `organisation`, `start_up` and the calculated `on_map` (label Watch or better).
- FR-38 to FR-46 are new. FR-20 (filters) is now Should; FR-21 (evidence map) is now Must.
- Defaults to confirm at the package 1 gate: the calendar shows twelve months, and at most five developments are highlighted per month.
- Not drawn yet: filters, search, the desk with ten reading sources, a start-up item.
