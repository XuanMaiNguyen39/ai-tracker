# Package 5: the monthly run and your desk

## Each month
1. `npm run collect` in `web/` collects new documents. It is free. Add a month, such as `npm run collect -- 2026-12`, to finish collecting last month.
2. `npm run research` shows how many documents wait and the most it can cost. It spends nothing.
3. `npm run research -- --yes` does the research. Add a number for a smaller limit in dollars, such as `npm run research -- --yes 5`.
4. Open the Owner's desk on the website. Accept, lower or reject what is there. Lowering and rejecting need a reason.
5. Press "Finish the month". This locks the month and cannot be undone.

## If it stops
Run the same command again. Each finished piece is saved, so nothing is paid for twice.

## Before scores appear
The run stops after listing new developments until the Scorer has been compared with people's scores. To compare:
`npm run agents:test -- --yes people`. It needs 30 scored items in `private/calibration.json`.

## Limits
Each agent task has its own limit, the open sources' run $25, the cleared sources' run $4, and all runs in one month $34. A task can pass its limit by one model request.

## Not built yet
Reading notes for the firms only you read, emails and reminders, the weekly search, and the daily watch.
