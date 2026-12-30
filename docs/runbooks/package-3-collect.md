# Package 3: collect new documents

The collector reads approved sources and saves what is new. It costs nothing and uses no AI. It runs on the owner's Mac, which must stay on until it finishes.

Run these in the `web` folder.

| Command | What it does |
|---|---|
| `npm run collect -- plan` | Lists every source and says whether it may be read. Reads no source |
| `npm run collect` | Reads this month's documents from the approved sources |
| `npm run collect -- link https://...` | Reads one page you picked from BCG, Deloitte or Vercel |

Add `--local` to use the trial database on this Mac instead of the online one.

## What it keeps
- Every document: title, link, date and a fingerprint, in the database.
- Openly licensed text: a copy in `private/documents`, removed after a year.
- Text from sources cleared for private use: a copy in `private/working`, removed the next time the collector runs after 7 days.
- TechCrunch and Hacker News: headline and link only.

Neither folder is ever uploaded to GitHub.

## Changing what may be read
The list is `web/collector/register.ts`. To stop a source at once, switch it off, withdraw its clearance or stop it in the database: the next request is refused, even in the middle of a run.

The terms of every source must be checked again within 92 days, or the collector refuses it.

## The SEC's contact address
The US SEC asks for a contact address with each request. The command asks for it once and keeps it in `private/contact.txt`. No other source receives it. Without it, the SEC is skipped.
