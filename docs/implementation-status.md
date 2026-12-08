# Implementation Status and Limitations

This describes the source reviewed on 2026-12-01 at commit `125189df1196fa0f7bf3494bf476910352bd2bc0`, with the candidate CVSS fallback behavior updated on 2026-12-02. It is a code inventory, not evidence of a successful end-to-end deployment or live assessment. Recheck the linked modules when changing a workflow.

## What the current paths do

| Area | Present in source | Important boundary |
| --- | --- | --- |
| Scan lifecycle | [ScanService](../backend/app/services/scan_service.py) checks target ownership and scope, dispatches Nmap, parses XML, and stores hosts/services and completion or failure state. | The background worker does not call `AnalysisService`. A completed scan does not imply CVE correlation or finding generation. |
| Background execution | The scan service uses `asyncio.create_task` inside the application process. | This is not a durable job queue. Do not assume restart recovery or resumable jobs. |
| Candidate generation | [AnalysisService](../backend/app/services/analysis_service.py) normalizes a service, looks up CVEs, and stores candidate findings when invoked. | Its existence does not connect it to scan completion. Candidates require applicability review. |
| Intelligence | [CVEProvider](../backend/app/intelligence/cve_provider.py) contains three product/version entries; [EPSSProvider](../backend/app/intelligence/epss_provider.py) uses a simulated map and default; [KEVProvider](../backend/app/intelligence/kev_provider.py) uses a fixed set. | No provider here downloads current feeds. These values are not current threat intelligence. Unknown products or versions can return no matches. |
| Risk scoring | [RiskEngine](../backend/app/scoring/risk_engine.py) implements a weighted calculation with a breakdown. | Candidate generation uses `cvss_score * 10`, with a fallback of 50 only when CVSS is missing, and confidence of 90 or 70. Zero CVSS remains zero. It does not invoke RiskEngine. Previously stored scores are not recalculated by this fix. |
| Validation | [ValidationService](../backend/app/services/validation_service.py) requires approved state and rechecks scope before running a plugin. | [The workbench](../frontend/src/pages/Validations.tsx) displays illustrative examples only; it does not fetch tasks or submit approvals. |
| SSH coverage | [SSHValidator](../backend/app/validators/ssh_validator.py) reads and checks an identification line. | It does not audit host keys or negotiate algorithms. A passed banner check is not proof of vulnerability exploitability or secure configuration. |
| Reporting | [ReportService](../backend/app/services/report_service.py) gathers stored project findings and generates HTML, JSON, or Markdown. | Reports do not initiate discovery or analysis. Empty findings do not establish that the registered targets were assessed or are safe. |
| Audit trail | [AuditService](../backend/app/services/audit_service.py) inserts and commits event rows. | This service does not implement a cryptographic integrity chain or write-once storage. Database access controls and integrity assurance need separate consideration. |

## Interpreting results

- Treat stored findings as triage records, with attention to their source, status, and evidence.
- A zero-match result from the bundled CVE table is a coverage limitation, not a clean bill of health.
- CVE lookup requires a complete product-name match (case-insensitive) and an exact version. The vendor-independent fallback uses the same product/version requirements; substrings such as `notnginx` do not match `nginx`. Product aliases must be normalized before lookup. This is not version-range matching or proof of applicability.
- Do not interpret risk scores already stored by candidate generation as the output of the separate multi-factor engine.
- Validation success describes the specific plugin check. In particular, banner identification does not confirm a CVE.
- Status counts in reports include remediated and dismissed records. Accepted risk is distinct from remediation.
- The [safe validation policy](safe-validation-policy.md) defines permitted behavior; its category list is not proof that every listed check is implemented.

## Integration priorities and acceptance evidence

1. Connect scan completion to candidate analysis with explicit failure handling and regression coverage for repeated processing.
2. Replace sample intelligence with versioned, attributable data and explicit freshness/coverage indicators before treating it as operational intelligence.
3. Integrate the scoring modules into the persistence path, preserving valid zero inputs and recording the factors used.
4. Connect the validation workbench to the approval workflow without weakening approval or scope checks.
5. Exercise the full workflow in an isolated, explicitly authorized lab: scan completion, candidate creation, approval and rejection paths, persisted results, report generation, and restart/failure behavior.

Unit tests and frontend builds verify narrower properties. They do not substitute for the lab acceptance above. No live scan is required to maintain this inventory, and this documentation update does not claim that such an assessment was performed.


## Finding details in the frontend

The Findings table provides a native **View details** disclosure for each stored
finding. It shows the description and structured evidence from the existing API
response, with explicit placeholders when either is missing. Evidence is rendered
as escaped text, preserving nested values, zero and false; URLs are not opened.
This view does not launch a scan or validation or change the finding's status.

Manual UI checks: expand/collapse details with the keyboard, review a long evidence
value at narrow widths, and scroll the focusable evidence block. Confirm missing
evidence is distinguished from a confirmed result. Rendering tests cover content,
missing values and hostile markup; they do not establish browser layout behavior.


## Target scope verification feedback

The Targets page disables every **Verify Scope** button while a verification
request is pending and marks the requested row as **Verifying...**. A live status
message explains that displayed results remain from the previous check until
refreshed. API failures appear in an escaped alert with retry guidance; they do
not turn an existing scope result into a new decision. On success, the targets
query is invalidated so the server's stored decision can be fetched again.

Manual UI checks: use a delayed API response to confirm only one verification is
started at a time; simulate an API failure, confirm the alert is announced, then
retry. Check keyboard navigation and narrow layouts. Rendering tests use mocked
query/mutation state and check row IDs, disabled controls, error escaping and
cache invalidation. They do not execute DNS lookups, scans or live assessments.

## Custom report titles

The Reports Center accepts an optional title for HTML, JSON and Markdown exports.
Leading/trailing whitespace is removed. Empty input uses the project name plus
`Assessment`, capped at 255 characters to match the report API limit. The input
also has a 255-character limit. Switching projects clears the custom title.

Each generation request captures its project, title and format. The project and
title controls remain disabled while generation is pending; successful completion
refreshes the report list for the request's project. Titles label stored findings;
they do not change report contents or initiate any assessment.

Manual checks: enter a title, export each format and compare the title in the
list and downloaded report; try a blank title and switch projects; check keyboard
navigation and narrow layouts. Offline rendering/callback tests cover request
payloads, fallback titles, escaping, disabled controls and cache invalidation.
They do not substitute for browser or API-to-download integration testing.
