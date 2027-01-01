# Package 5: the monthly run and your desk

## Each month
1. `npm run collect` in `web/` collects new documents. It is free. Add a month, such as `npm run collect -- 2026-12`, to finish collecting last month.
2. `npm run research` shows how many documents wait and the most it can cost. It spends nothing.
3. `npm run research -- --yes` does the research. Add a number for a smaller limit in dollars, such as `npm run research -- --yes 5`.
4. Open the Owner's desk on the website. Accept, lower or reject what is there. Lowering and rejecting need a reason.
5. Press "Finish the month". This locks the month and cannot be undone.

## Putting a month's signals on the pages
1. Write `private/online/<month>.json`: a rating, a theme, evidence and words for each new development, and any new takeaway, milestone, market move, idea or skill. The shape is in `web/db/month.ts`.
2. `npm run month -- 2026-12 check` in `web/`. The checker compares every sentence about a development with its source. It costs about 2 cents for each development. Correct what it refuses and run it again: only new sentences are checked.
3. Try it on a Neon copy: set `DATABASE_URL` to the copy for the next command.
4. `npm run month -- 2026-12 add`. Everything goes in at once or not at all. It stops if a sentence was not passed, or if any theme's chance would move. Run it once only for each database.

## If it stops
Run the same command again. Each finished piece is saved, so nothing is paid for twice.

## Before scores appear
The run stops after listing new developments until the Scorer has been compared with people's scores. To compare:
`npm run agents:test -- --yes people`. It needs 30 scored items in `private/calibration.json`.

## Limits
Each agent task has its own limit, the open sources' run $25, the cleared sources' run $4, and all runs in one month $34. A task can pass its limit by one model request.

## Not built yet
Reading notes for the firms only you read, emails and reminders, the weekly search, and the daily watch.
