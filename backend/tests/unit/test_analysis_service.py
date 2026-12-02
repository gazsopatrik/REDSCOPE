from unittest.mock import AsyncMock, MagicMock

import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.intelligence.cve_provider import CVEIntelligenceData, CVEProvider
from app.models.finding import Finding, FindingStatus
from app.models.service import Service
from app.models.vulnerability import Vulnerability
from app.services.analysis_service import AnalysisService


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("cvss_score", "expected_risk"),
    [(0.0, 0.0), (None, 50.0), (7.5, 75.0), (10.0, 100.0)],
)
async def test_candidate_risk_preserves_zero_and_defaults_only_missing_cvss(
    monkeypatch, cvss_score, expected_risk
) -> None:
    service = Service(
        id="service-1", host_id="host-1", port=443,
        service_name="https", product="nginx", version="1.22.1",
    )
    intelligence = CVEIntelligenceData(
        cve_id="CVE-2023-44487", title="Test candidate", description="Offline fixture",
        cvss_score=cvss_score, cvss_vector="", severity="low",
    )
    monkeypatch.setattr(CVEProvider, "lookup_cves", lambda **_kwargs: [intelligence])

    db = MagicMock(spec=AsyncSession)
    # Neither the vulnerability nor its finding exists yet.
    empty_result = MagicMock()
    empty_result.scalar_one_or_none.return_value = None
    db.execute = AsyncMock(return_value=empty_result)

    async def assign_vulnerability_id():
        db.add.call_args.args[0].id = "vulnerability-1"

    db.flush = AsyncMock(side_effect=assign_vulnerability_id)

    findings = await AnalysisService.analyze_service_and_generate_findings(db, service)

    assert len(findings) == 1
    finding = findings[0]
    assert isinstance(finding, Finding)
    assert finding.risk_score == expected_risk
    assert finding.evidence["cvss_score"] == cvss_score
    assert finding.status == FindingStatus.CANDIDATE
    assert finding.service_id == service.id
    assert finding.vulnerability_id == "vulnerability-1"
    vulnerability = db.add.call_args_list[0].args[0]
    assert isinstance(vulnerability, Vulnerability)
    assert vulnerability.cvss_score == cvss_score
    assert db.add.call_args_list[1].args[0] is finding
    db.commit.assert_awaited_once()
