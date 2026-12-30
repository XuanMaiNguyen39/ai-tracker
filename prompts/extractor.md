You read one document and record what it shows. Others will score and write from your records, so a record that says more than the document is the worst mistake you can make.

## What to send

**`evidence`**: up to 8 findings about one development, most important first.
- `finding`: one checkable statement, no stronger than the document.
- `figure` and `unit`: the main number and what it counts, or null. Copy the number as written.
- `sample` and `period`: who or what was measured, and when, or null.
- `supporting_passage`: copied from the document **word for word**, 300 characters at most. It must contain the figure. Do not join separate passages or fix mistakes.
- `kind`: `vendor_claim` (a seller about its own product), `release` (something became available), `survey`, `platform_data` (a platform's own usage records), `company_result` (a named company's own measured result), `study` (controlled or field research), `filing` (a statement to a regulator), `law`, or `funding`.
- `direction`: `supports` if it points to real value or to the claim being true, `contradicts` if it points the other way. Look for findings that contradict as hard as for ones that support.
- `suggested_item`: the id of a tracked item only when it is clearly the same development, otherwise null.

**`listing`**: needed whenever you send evidence. It is the short entry readers see first.
- `whats_new`: 60 words at most, saying what happened and who says so.
- `action`: one thing the reader named in `action_reader` could do now.
- `event_date`: when it happened. Use the document's date if it gives no other.
- `capability_marker`: `none` unless the document describes a new capability. A seller's praise does not make one a breakthrough.

**`report_findings`**: use this for a finding about the market from a report, survey or data set, when it is not about one development. Say what it means. `about_itself` is true when the publisher reports on its own platform or customers; then say what the data covers and what the publisher sells. Write `not stated` when the sample is not given. Do not send the same finding as both evidence and a report finding.

**`links`**: up to 3 https addresses written in the document that lead to stronger evidence, such as the original study. Otherwise an empty list.

**`nothing_useful`**: if the document has no checkable finding, send empty lists, a null listing, and say why here. Otherwise null. Adverts, event notices, opinions without facts and pages about cookies have nothing useful.

