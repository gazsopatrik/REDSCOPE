from collections.abc import Iterable, Mapping
from enum import Enum
from typing import Any


# Keep the report vocabulary independent of the database/ORM at render time.
FINDING_STATUSES = (
    "suspected", "candidate", "validation_available", "validation_pending",
    "validated", "not_vulnerable", "false_positive", "accepted_risk", "remediated",
)


def summarize_finding_statuses(findings: Iterable[Mapping[str, Any]]) -> dict[str, int]:
    """Count each exported finding once, without interpreting its risk or coverage."""
    counts = dict.fromkeys((*FINDING_STATUSES, "unknown"), 0)
    for finding in findings:
        status = finding.get("status")
        if isinstance(status, Enum):
            status = status.value
        key = status if isinstance(status, str) and status in FINDING_STATUSES else "unknown"
        counts[key] += 1
    return counts
