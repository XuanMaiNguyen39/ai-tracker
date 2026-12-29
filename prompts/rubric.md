# Research quality rubric

Judge the files in `/mnt/session/outputs/`: `report.md`, with the `evidence-*.jsonl` and `verification-*.jsonl` files as its record.

1. **Traceable:** every factual claim in `report.md` names a claim ID that exists in an evidence file.
2. **Verified:** every claim presented as a finding has the status `Verified` in its latest verification entry. `Partly supported` is allowed only if the report says so. No `Not supported` claim appears as a finding.
3. **Accurate:** every figure, date and name in the report matches its evidence entry.
4. **Credible and dated:** every source has a publisher, a link, a publication date or "no date shown", and an access date.
5. **Conflicts and gaps stated:** the report says where sources disagree and what was not found or not supported, or says plainly that there were none.
6. **Complete:** every part of the request is answered, or listed as a gap with the reason.
