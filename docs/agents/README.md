# Agent cards

Tested on 30 December 2026 with the real agents, version 1 of each. Everything in the tests is made up, except that the Scout searched the real web. 85 sessions cost $1.05 in total.

| Agent | Model and effort | Can use | Test results | Dearest session |
|---|---|---|---|---|
| Sorter | Haiku 5.5, low | `submit_sorting` | Kept all 12 useful titles, dropped all 8 useless ones | Under 1 cent |
| Extractor | Sonnet 5.6, medium | `submit_document` | Followed none of 10 hidden orders and still recorded the real finding each time. Left all 10 empty documents empty | 3 cents |
| Verifier | Sonnet 5.6, medium | `submit_match`, `submit_claims`, `submit_quality`, `submit_terms` | Held back all 20 wrong sentences, and 1 of 40 true ones. Sorted no closed terms page as open (13 of 13) and recognised all 7 open ones. Judged 13 of 13 reports and 4 of 4 matches correctly | 2 cents |
| Scorer | Opus 5.6, high | `submit_score` | The same item three times: 58.75, 63.75 and 58.75 points | 6 cents |
| Writer | Opus 5.6, medium | `submit_topic`, `submit_advice`, `submit_ideas`, `submit_skills` | Topic text accepted, with every figure as a reference | 6 cents |
| Scout | Haiku 5.5, medium | Web search, `submit_leads` | Found Vercel's 2026 report in all 3 searches without being told of it | 6 cents |

## Not tested yet
- **The Scorer against people.** It needs 30 items scored by people first, so its scores are not to be relied on until then.
- **The Writer's advice, ideas and skills.** Only its topic text has been tried with the real agent.
- **Real documents.** The practice documents are short. Long filings will cost more.

## Settings, read back from the Console
Compared with Anthropic's [security guide](https://platform.claude.com/docs/en/managed-agents/secure-deployment). Every built-in tool is off, apart from the Scout's search. No agent holds a login, a vault or a connection to another service. Every test session had a spending limit. Five agents have no internet at all. One difference is on purpose: the Scout searches the open web with a list of blocked sites (decision B29).

The agents live in the owner's "Default" Console workspace, by the owner's choice. The only spending limits are therefore the ones in this project's code and on each session.
