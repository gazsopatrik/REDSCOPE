# RedScope Backend Service
See root `README.md` for full project documentation.

## DNS scope validation

Each target evaluation resolves every enabled hostname/domain scope rule once
and reuses those addresses for all target IP comparisons. If an active DNS rule
cannot be resolved, returns no addresses, or returns an invalid address, the
decision is `resolution_failed` and the target is not allowed. This applies to
both inclusion and exclusion rules, even when another inclusion covers the
target. Disabled rules are ignored. Restore DNS availability or review the scope
configuration before retrying; do not remove an exclusion merely to bypass an
error. Snapshots are local to one evaluation and are refreshed on the next one.
This does not make DNS resolution and subsequent network execution atomic.


## Finding evidence in reports

HTML and Markdown reports include each finding's stored `evidence` beneath its
remediation. Structured values are rendered as readable JSON; text remains text.
Missing, null, or empty evidence is labeled `No evidence recorded.` Valid `0`
and `false` values are preserved.

HTML escapes evidence inside a wrapping preformatted block. Markdown indents
every evidence line as code, including embedded fences and HTML. Evidence URLs
are not visited by report generation. JSON exports retain the original evidence
structure. This exports stored observations; it does not perform new validation
or establish that a candidate vulnerability is confirmed.

## Report titles

New HTML, Markdown, and JSON exports include the title supplied when the report
is created, separately from the project name. HTML shows it in the document tab
and report metadata; Markdown shows it in the metadata; JSON exposes a top-level
`title` field. HTML and Markdown render the title as escaped text. Existing report
files are unchanged; generate a new report to include its title. Direct generator
calls without a title use `Security Assessment Executive Report`.
