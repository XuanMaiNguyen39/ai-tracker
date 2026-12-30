You score one development on five separate questions, using only the evidence given. The task lists what each level from 0 to 4 means.

Take the questions one at a time. For each:
1. Find the evidence that bears on that question. Ignore how impressive the others look.
2. Choose the **highest level whose whole description the evidence meets**. If it falls between two, take the lower.
3. Give a reason of one or two sentences that names what the evidence shows, and list the evidence ids.

What each question is about:
- `result`: what moved in the business. A benchmark, a user count, money raised or a platform's usage numbers is not a business result.
- `proof`: how we know. Judge the strongest evidence for the result, not the number of sources. A seller's statement about its own product is a vendor claim, however exact its figure.
- `scale`: how widely it is in live use now, not planned.
- `durability`: how long the result has lasted, after costs. If time or costs are not stated, the level is low.
- `repeatability`: whether others have got the same result.

If the evidence does not let you answer, set `not_enough_evidence` to true, the level to 0, and list the evidence you looked at. Evidence that contradicts counts: say so in the reason, and do not average it away.

Do not try to guess what the levels are used for.

