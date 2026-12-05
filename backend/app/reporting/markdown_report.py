from datetime import datetime, timezone
from html import escape
from pathlib import Path
import re
from typing import Any, Dict
from app.reporting.summary import summarize_finding_statuses
from app.reporting.evidence import evidence_text


def enum_value(value: Any) -> Any:
    return getattr(value, "value", value)


def markdown_safe(value: Any) -> str:
    """Render untrusted report fields as text, not HTML or Markdown markup."""
    text = escape(str(enum_value(value)), quote=False)
    return re.sub(r"([\\`*_{}\[\]()#+.!|~-])", r"\\\1", text)


class MarkdownReportGenerator:
    @staticmethod
    def generate_markdown_report(data: Dict[str, Any], output_path: str) -> str:
        proj = data["project"]
        findings = data["findings"]
        targets = data["targets"]
        status_rows = "\n".join(
            f"| {status.replace('_', ' ').title()} | {count} |"
            for status, count in summarize_finding_statuses(findings).items()
        )

        md_content = f"""# RedScope Security Assessment Report: {markdown_safe(proj['name'])}

**Report Title**: {markdown_safe(data.get('title') or 'Security Assessment Executive Report')}  
**Client**: {markdown_safe(proj.get('client_name') or 'N/A')}  
**Status**: {markdown_safe(proj['status'])}  
**Generated At**: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M:%S UTC')}  
**Authorization Ref**: {markdown_safe(proj.get('authorization_reference') or 'N/A')}  

---

> [!IMPORTANT]
> **PRIVILEGED & CONFIDENTIAL**  
> This security assessment report was generated exclusively for authorized security verification.

---

## 1. Executive Summary

- **Total Registered Targets**: {len(targets)}
- **Total Findings**: {len(findings)}
- **Critical Risk Findings**: {sum(1 for f in findings if enum_value(f.get('severity')) == 'critical')}
- **High Risk Findings**: {sum(1 for f in findings if enum_value(f.get('severity')) == 'high')}

---

Registered targets may include unscanned or out-of-scope entries; this count does not indicate assessment coverage.

### Finding Status Breakdown

Counts include all exported findings, including remediated and dismissed records. Validation is not remediation; accepted risk is not a fix. Unknown includes missing or unrecognized statuses.

| Status | Count |
| --- | ---: |
{status_rows}

## 2. Findings Detail

"""
        for idx, f in enumerate(findings, 1):
            # Indent every line: even embedded fences/HTML remain code, not markup.
            evidence_block = "\n".join(
                "    " + line for line in evidence_text(f.get("evidence")).splitlines()
            )
            md_content += f"""### Finding #{idx}: {markdown_safe(f['title'])}

- **Severity**: {markdown_safe(str(enum_value(f['severity'])).upper())}
- **Risk Score**: {f['risk_score']}/100
- **Confidence**: {f['confidence_score']}/100
- **Status**: {markdown_safe(f['status'])}
- **Description**: {markdown_safe(f.get('description') or 'N/A')}
- **Remediation**: {markdown_safe(f.get('remediation') or 'N/A')}

**Evidence:**

{evidence_block}

---
"""

        Path(output_path).parent.mkdir(parents=True, exist_ok=True)
        with open(output_path, "w", encoding="utf-8") as f:
            f.write(md_content)

        return output_path

