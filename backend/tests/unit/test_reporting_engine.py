import json
from enum import Enum
import tempfile
from pathlib import Path
from app.reporting.html_report import HTMLReportGenerator
from app.reporting.json_report import JSONReportGenerator
from app.reporting.markdown_report import MarkdownReportGenerator
from app.reporting.summary import summarize_finding_statuses


def get_mock_report_data() -> dict:
    return {
        "project": {
            "id": "p-100",
            "name": "Acme Security Audit",
            "client_name": "Acme Corp",
            "status": "active",
            "authorization_reference": "AUTH-123",
        },
        "scopes": [{"value": "192.168.1.0/24"}],
        "targets": [{"target_value": "192.168.1.10"}],
        "findings": [
            {
                "title": "CVE-2023-44487 HTTP/2 Rapid Reset",
                "severity": "high",
                "risk_score": 75.0,
                "confidence_score": 90.0,
                "status": "candidate",
                "description": "HTTP/2 DoS vulnerability",
                "remediation": "Update nginx",
            }
        ],
    }


def test_html_report_generator() -> None:
    data = get_mock_report_data()
    with tempfile.NamedTemporaryFile("w", suffix=".html", delete=False) as f:
        temp_path = f.name

    try:
        out = HTMLReportGenerator.generate_html_report(data, temp_path)
        assert Path(out).exists()
        content = Path(out).read_text(encoding="utf-8")
        assert "Acme Security Audit" in content
        assert "CVE-2023-44487" in content
        assert "HTTP/2 DoS vulnerability" in content
        assert "Update nginx" in content
    finally:
        Path(temp_path).unlink(missing_ok=True)


def test_html_report_escapes_untrusted_values() -> None:
    data = get_mock_report_data()
    data["project"]["name"] = "<script>alert('project')</script>"
    data["findings"][0]["title"] = "<img src=x onerror=alert('finding')>"
    data["findings"][0]["description"] = "<script>alert('description')</script>"
    data["findings"][0]["remediation"] = "<img src=x onerror=alert('remediation')>"
    with tempfile.NamedTemporaryFile("w", suffix=".html", delete=False) as f:
        temp_path = f.name

    try:
        HTMLReportGenerator.generate_html_report(data, temp_path)
        content = Path(temp_path).read_text(encoding="utf-8")
        assert "<script>" not in content
        assert "<img src=x" not in content
        assert "&lt;script&gt;" in content
        assert "&lt;img src=x" in content
        assert "&lt;script&gt;alert" in content
        assert content.count("&lt;img src=x") == 2
    finally:
        Path(temp_path).unlink(missing_ok=True)


def test_markdown_report_generator() -> None:
    data = get_mock_report_data()
    with tempfile.NamedTemporaryFile("w", suffix=".md", delete=False) as f:
        temp_path = f.name

    try:
        out = MarkdownReportGenerator.generate_markdown_report(data, temp_path)
        assert Path(out).exists()
        content = Path(out).read_text(encoding="utf-8")
        assert "RedScope Security Assessment Report" in content
        assert r"CVE\-2023\-44487" in content
    finally:
        Path(temp_path).unlink(missing_ok=True)


def test_markdown_report_escapes_raw_html() -> None:
    data = get_mock_report_data()
    data["project"]["name"] = "<script>alert('project')</script>"
    data["findings"][0]["description"] = "<img src=x onerror=alert('finding')>"
    with tempfile.NamedTemporaryFile("w", suffix=".md", delete=False) as f:
        temp_path = f.name

    try:
        MarkdownReportGenerator.generate_markdown_report(data, temp_path)
        content = Path(temp_path).read_text(encoding="utf-8")
        assert "<script>" not in content
        assert "<img src=x" not in content
        assert "&lt;script&gt;" in content
        assert "&lt;img src=x" in content
    finally:
        Path(temp_path).unlink(missing_ok=True)


def test_json_report_generator() -> None:
    data = get_mock_report_data()
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
        temp_path = f.name

    try:
        out = JSONReportGenerator.generate_json_report(data, temp_path)
        assert Path(out).exists()
        content = Path(out).read_text(encoding="utf-8")
        assert "redscope_version" in content
        assert "Acme Security Audit" in content
    finally:
        Path(temp_path).unlink(missing_ok=True)


def test_json_report_omits_sqlalchemy_state() -> None:
    data = get_mock_report_data()
    for collection in ("scopes", "targets", "findings"):
        data[collection][0]["_sa_instance_state"] = object()

    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as f:
        temp_path = f.name

    try:
        JSONReportGenerator.generate_json_report(data, temp_path)
        payload = json.loads(Path(temp_path).read_text(encoding="utf-8"))
        assert payload["scopes"][0]["value"] == "192.168.1.0/24"
        assert payload["targets"][0]["target_value"] == "192.168.1.10"
        assert payload["findings"][0]["title"] == "CVE-2023-44487 HTTP/2 Rapid Reset"
        assert "_sa_instance_state" not in Path(temp_path).read_text(encoding="utf-8")
    finally:
        Path(temp_path).unlink(missing_ok=True)


class Severity(str, Enum):
    HIGH = "high"


class Status(str, Enum):
    CANDIDATE = "candidate"


def test_report_generators_render_enum_values(tmp_path) -> None:
    data = get_mock_report_data()
    data["findings"][0]["severity"] = Severity.HIGH
    data["findings"][0]["status"] = Status.CANDIDATE
    html_path = tmp_path / "report.html"
    md_path = tmp_path / "report.md"
    HTMLReportGenerator.generate_html_report(data, str(html_path))
    MarkdownReportGenerator.generate_markdown_report(data, str(md_path))
    html = html_path.read_text(encoding="utf-8")
    markdown = md_path.read_text(encoding="utf-8")
    assert "badge-high" in html
    assert "Severity.HIGH" not in html + markdown
    assert "Status.CANDIDATE" not in html + markdown
    assert "Critical Risk Findings**: 0" in markdown
    assert "High Risk Findings**: 1" in markdown


def test_html_report_includes_confidence_without_losing_zero(tmp_path) -> None:
    data = get_mock_report_data()
    for confidence in (90.0, 0.0):
        data["findings"][0]["confidence_score"] = confidence
        path = tmp_path / "confidence.html"
        HTMLReportGenerator.generate_html_report(data, str(path))
        content = path.read_text(encoding="utf-8")
        assert "<th>Confidence</th>" in content
        assert f"<td>{confidence}/100</td>" in content
        assert 'colspan="5"' in content


def test_html_report_marks_unavailable_confidence(tmp_path) -> None:
    data = get_mock_report_data()
    for missing in (False, True):
        if missing:
            data["findings"][0].pop("confidence_score", None)
        else:
            data["findings"][0]["confidence_score"] = None
        path = tmp_path / "missing-confidence.html"
        HTMLReportGenerator.generate_html_report(data, str(path))
        content = path.read_text(encoding="utf-8")
        assert "<td>N/A</td>" in content
        assert "None/100" not in content



def test_markdown_report_neutralizes_links_images_and_headings(tmp_path) -> None:
    data = get_mock_report_data()
    payload = "![tracking](https://example.test/pixel)\n# Forged heading\n[click](https://example.test/)"
    data["project"]["name"] = payload
    data["findings"][0]["description"] = payload
    data["findings"][0]["remediation"] = "**fake emphasis** and `code`"
    path = tmp_path / "literal.md"
    MarkdownReportGenerator.generate_markdown_report(data, str(path))
    content = path.read_text(encoding="utf-8")
    assert r"\!\[tracking\]\(https://example\.test/pixel\)" in content
    assert "\n# Forged heading" not in content
    assert r"\# Forged heading" in content
    assert r"\[click\]\(https://example\.test/\)" in content
    assert r"\*\*fake emphasis\*\* and \`code\`" in content
    assert "## 2. Findings Detail" in content


def test_markdown_escape_handles_backslashes_and_list_markers() -> None:
    from app.reporting.markdown_report import markdown_safe
    assert markdown_safe("- item\n1. item\n+ item") == "\\- item\n1\\. item\n\\+ item"
    assert markdown_safe("path" + chr(92) + "file") == "path" + chr(92) * 2 + "file"
    assert markdown_safe("árvíztűrő tükörfúrógép") == "árvíztűrő tükörfúrógép"


def test_status_summary_counts_every_record_without_mutation() -> None:
    findings = [
        {"status": "remediated"}, {"status": "accepted_risk"},
        {"status": "false_positive"}, {"status": "validated"},
        {"status": Status.CANDIDATE}, {"status": "candidate"},
        {}, {"status": None}, {"status": "future_status"}, {"status": []},
    ]
    counts = summarize_finding_statuses(iter(findings))
    assert counts == {
        "suspected": 0, "candidate": 2, "validation_available": 0,
        "validation_pending": 0, "validated": 1, "not_vulnerable": 0,
        "false_positive": 1, "accepted_risk": 1, "remediated": 1, "unknown": 4,
    }
    assert sum(counts.values()) == len(findings)
    assert findings[4]["status"] is Status.CANDIDATE
    assert findings[6] == {}
    assert findings[8]["status"] == "future_status"


def test_all_report_formats_include_consistent_status_counts(tmp_path) -> None:
    data = get_mock_report_data()
    original = data["findings"][0]
    data["findings"] = [dict(original, status=status) for status in (
        Status.CANDIDATE, "remediated", "remediated", "accepted_risk", "false_positive", None,
    )]
    expected = {
        "suspected": 0, "candidate": 1, "validation_available": 0,
        "validation_pending": 0, "validated": 0, "not_vulnerable": 0,
        "false_positive": 1, "accepted_risk": 1, "remediated": 2, "unknown": 1,
    }
    html_path, md_path, json_path = (tmp_path / name for name in ("report.html", "report.md", "report.json"))
    HTMLReportGenerator.generate_html_report(data, str(html_path))
    MarkdownReportGenerator.generate_markdown_report(data, str(md_path))
    JSONReportGenerator.generate_json_report(data, str(json_path))
    html, markdown = html_path.read_text(), md_path.read_text()
    payload = json.loads(json_path.read_text())
    assert payload["finding_status_counts"] == expected
    assert len(payload["findings"]) == 6
    for status, count in expected.items():
        label = status.replace("_", " ").title()
        assert f'<th scope="row">{label}</th><td>{count}</td>' in html
        assert f"| {label} | {count} |" in markdown


def test_empty_report_status_summary_has_explicit_zero_counts(tmp_path) -> None:
    data = get_mock_report_data()
    data["findings"] = []
    counts = summarize_finding_statuses([])
    assert len(counts) == 10
    assert set(counts.values()) == {0}
    path = tmp_path / "empty.json"
    JSONReportGenerator.generate_json_report(data, str(path))
    payload = json.loads(path.read_text())
    assert payload["finding_status_counts"] == counts
    assert payload["findings"] == []


def test_reports_include_structured_evidence_as_inert_text(tmp_path) -> None:
    from html import unescape
    import re
    from markdown_it import MarkdownIt

    data = get_mock_report_data()
    evidence = {"banner": '<script>alert(1)</script>', "matches": ["https://example.test/", "```\n# forged"], "count": 0, "verified": False}
    data["findings"][0]["evidence"] = evidence
    original = json.dumps(data)
    expected = json.dumps(evidence, ensure_ascii=False, indent=2)
    html_path = tmp_path / "report.html"
    md_path = tmp_path / "report.md"
    HTMLReportGenerator.generate_html_report(data, str(html_path))
    MarkdownReportGenerator.generate_markdown_report(data, str(md_path))
    html = html_path.read_text()
    rendered_md = MarkdownIt().render(md_path.read_text())
    assert unescape(re.search(r'<pre class="evidence">(.*?)</pre>', html, re.S).group(1)) == expected
    assert unescape(re.search(r'<pre><code>(.*?)</code></pre>', rendered_md, re.S).group(1)).rstrip('\n') == expected
    for rendered in [html, rendered_md]:
        assert '<script>' not in rendered
        assert '<a href="https://example.test/' not in rendered
    assert json.dumps(data) == original


def test_markdown_evidence_cannot_escape_code_block(tmp_path) -> None:
    from markdown_it import MarkdownIt
    data = get_mock_report_data()
    data["findings"][0]["evidence"] = '```\n\n# forged heading\n<script>alert(1)</script>\n[click](https://example.test/)\n~~~'
    path = tmp_path / 'evidence.md'
    MarkdownReportGenerator.generate_markdown_report(data, str(path))
    rendered = MarkdownIt().render(path.read_text())
    assert '<h1>forged heading</h1>' not in rendered
    assert '<script>' not in rendered
    assert '<a href=' not in rendered
    assert '# forged heading' in rendered
    assert '&lt;script&gt;' in rendered


def test_evidence_missing_and_scalar_values(tmp_path) -> None:
    from app.reporting.evidence import evidence_text
    for value in [None, {}, [], '']:
        assert evidence_text(value) == 'No evidence recorded.'
    for value, expected in [(0, '0'), (False, 'false'), ('árvíztűrő', 'árvíztűrő')]:
        assert evidence_text(value) == expected
    data = get_mock_report_data()  # No evidence field in older stored findings.
    for generator, suffix in [(HTMLReportGenerator.generate_html_report, 'html'), (MarkdownReportGenerator.generate_markdown_report, 'md')]:
        path = tmp_path / f'report.{suffix}'
        generator(data, str(path))
        assert 'No evidence recorded.' in path.read_text()


def test_reports_without_title_keep_a_readable_default(tmp_path) -> None:
    data = get_mock_report_data()
    for generator, suffix in [
        (HTMLReportGenerator.generate_html_report, "html"),
        (MarkdownReportGenerator.generate_markdown_report, "md"),
        (JSONReportGenerator.generate_json_report, "json"),
    ]:
        path = tmp_path / f"legacy.{suffix}"
        generator(data, str(path))
        assert "Security Assessment Executive Report" in path.read_text(encoding="utf-8")
    assert "title" not in data
