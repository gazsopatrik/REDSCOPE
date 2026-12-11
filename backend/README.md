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

## Nmap OS accuracy metadata

The XML parser preserves OS-match accuracy only when it is an integer from 0 to
100, including an explicit zero. Missing, empty, non-integer and out-of-range
values remain `None` (unknown); they are not converted to zero or clamped to a
valid percentage. The OS name and independently parsed services are retained.
This applies to newly parsed output; existing database records are not rewritten.
OS-match accuracy describes the fingerprint estimate, not vulnerability confidence.

## Nmap XML document validation

The parser requires an `nmaprun` document root. Other well-formed XML (for example
an HTML error document or a wrapper containing an embedded `nmaprun`) raises a
`ValueError` instead of becoming an empty successful result. The scan service's
existing parse-error handling marks that scan failed and rolls back parsed records.
A genuine `nmaprun` with no hosts remains a valid empty result; it is not proof
that targets are safe or that assessment coverage is complete.

This is a document-type guard, not full Nmap schema validation or source
authentication. Existing defusedxml protections and malformed-XML rejection stay
in effect. Offline tests cover wrong roots, empty Nmap documents, malformed XML,
entity declarations and the existing host/service fixtures; they launch no scans.

## Missing Nmap port protocols

Open-port records with a missing, empty or whitespace-only `protocol` attribute
are skipped instead of being recorded as TCP. The host and other valid services
remain available, including distinct explicit protocols on the same port number.
Explicit nonblank protocol values are preserved; this check is not full schema
validation. It affects newly parsed output only and does not rewrite existing
records. Skipped incomplete records do not establish that a port is closed or safe.
The regression tests use local XML fixtures and do not contact any target.
