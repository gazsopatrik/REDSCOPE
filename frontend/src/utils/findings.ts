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


export const findingSortLabels = {
  risk_desc: 'Highest risk first',
  confidence_asc: 'Lowest confidence first',
  confidence_desc: 'Highest confidence first',
  title: 'Title (A–Z)',
} as const;

export type FindingSort = keyof typeof findingSortLabels;

/** Sort a copy so React Query's cached data retains its original order. */
export function sortFindings(findings: Finding[], sort: FindingSort): Finding[] {
  return [...findings].sort((a, b) => {
    if (sort === 'title') return a.title.localeCompare(b.title, 'en', { sensitivity: 'base' });
    const key = sort === 'risk_desc' ? 'risk_score' : 'confidence_score';
    const left = a[key];
    const right = b[key];
    // Missing/non-finite scores belong last, even in ascending order.
    if (!Number.isFinite(left)) return Number.isFinite(right) ? 1 : 0;
    if (!Number.isFinite(right)) return -1;
    return sort === 'confidence_asc' ? left - right : right - left;
  });
}
