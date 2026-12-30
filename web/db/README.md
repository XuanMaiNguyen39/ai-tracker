# The database

- `migrations/`: numbered steps that build the database. Never edit one that has run online. Add a new one.
  1. roles, 2. tables, 3. rules, 4. what readers may see, 5. who may do what
- `migrate.ts`: runs the steps that have not run yet.
- `sample.ts`: made-up data for the tests. For throwaway databases only.
- `trial.ts`: loads the real trial records from `private/trial.json`, which is not in Git.
- `local.ts`: builds a throwaway database on this Mac from either one.
- `online.ts`: the owner runs it once to fill a new Neon database and connect the website. It asks for the address with typing hidden.

| Role | Can |
|---|---|
| `reader` | See the reading screens. No notes, quotes, stored passages or clearance details |
| `public_reader` | See the stricter set, for a public site. Nothing from a source only the owner may read |
| `owner` | Read everything. Write notes, reviews, clearances and settings |
| `pipeline` | Write records and issues. Cannot open quotes or unsaved notes, review, or clear a source |
| `migrator` | Build and change the tables |
