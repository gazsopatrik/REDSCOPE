import type { Finding, FindingStatus } from '../types';

export const findingStatusLabels: Record<FindingStatus, string> = {
  "suspected": "Suspected",
  "candidate": "Candidate",
  "validation_available": "Validation available",
  "validation_pending": "Validation pending",
  "validated": "Validated",
  "not_vulnerable": "Not vulnerable",
  "false_positive": "False positive",
  "accepted_risk": "Accepted risk",
  "remediated": "Remediated"
};

export function filterFindings(findings: Finding[], severity: string, query: string, status: FindingStatus | 'all' = 'all'): Finding[] {
  const term = query.trim().toLowerCase();
  return findings.filter((finding) =>
    (severity === 'all' || finding.severity.toLowerCase() === severity.toLowerCase()) &&
    (status === 'all' || finding.status === status) &&
    (!term || [finding.title, finding.description, finding.remediation]
      .some((value) => value?.toLowerCase().includes(term)))
  );
}
