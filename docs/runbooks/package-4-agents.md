# Create and test the research agents

Creating agents is free. Testing them spends Console credit: about $3 expected, and no new work starts once the total could pass $6.

1. **Make a workspace.** In the [Console](https://platform.claude.com), create a workspace called `ai-tracker` and give it a monthly spend limit of $25. Agents belong to the workspace they are made in, so do this first.
2. **Sign in to it.** Run `ant auth login` and choose `ai-tracker`.
3. **Preview, then create.** `uv run research.py sync` shows the six agents and two environments. Add `--yes` to create them.
4. **Test.** In `web/`, run `npm run agents:test -- --yes`. It prints PASS or FAIL for each gate and saves the details in `runs/calibration/`.
5. **If a gate fails,** change that agent's file in `prompts/`, run `uv run research.py sync --yes`, and run that gate alone, such as `npm run agents:test -- --yes claims`. Run every gate once more before using the agents.

## The gate that needs people
Thirty real items must be scored by people before they see any agent's score. They go in `private/calibration.json` as a list of `{title, evidence, levels}`.

## What each agent does

| Agent | Gets | Sends back |
|---|---|---|
| Sorter | Up to 25 titles | Keep or drop, topic, reason |
| Extractor | One document | Findings with the exact passage, and a draft listing |
| Verifier | A finding, a text, a report or a terms page | A match, a verdict per sentence, four quality answers, or a terms result |
| Scorer | One item's evidence and the level wording | Five levels with reasons |
| Writer | Checked evidence for one topic | Texts, advice, ideas and skills, with figures as references |
| Scout | Two or three topics | Links to reports. It can search but not open a page |
