# RedScope Backend Service
See root `README.md` for full project documentation.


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
