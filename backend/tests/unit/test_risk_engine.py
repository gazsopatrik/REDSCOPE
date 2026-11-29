from app.scoring.risk_engine import RiskEngine


def test_calculate_risk_score_critical() -> None:
    res = RiskEngine.calculate_risk_score(
        cvss_score=9.8,
        epss_score=0.95,
        is_kev=True,
        cpe_match_confidence="exact",
        is_public_exposure=True,
        has_public_poc=True,
        is_validated=True,
    )
    assert res.final_score >= 80.0
    assert res.severity_label == "Critical"
    assert res.kev_points == 15.0
    assert "Risk Score" in res.human_explanation


def test_calculate_risk_score_low() -> None:
    res = RiskEngine.calculate_risk_score(
        cvss_score=2.0,
        epss_score=0.01,
        is_kev=False,
        cpe_match_confidence="low",
        is_public_exposure=False,
        has_public_poc=False,
        is_validated=False,
    )
    assert res.final_score < 40.0
    assert res.severity_label in ("Low", "Informational")


def test_calculate_risk_score_clamps_external_scores() -> None:
    above_range = RiskEngine.calculate_risk_score(cvss_score=15.0, epss_score=2.0)
    at_maximum = RiskEngine.calculate_risk_score(cvss_score=10.0, epss_score=1.0)
    below_range = RiskEngine.calculate_risk_score(cvss_score=-4.0, epss_score=-0.5)
    at_minimum = RiskEngine.calculate_risk_score(cvss_score=0.0, epss_score=0.0)

    assert above_range.final_score == at_maximum.final_score
    assert above_range.cvss_points == 25.0
    assert above_range.epss_points == 20.0
    assert below_range.final_score == at_minimum.final_score
    assert below_range.cvss_points == 0.0
    assert below_range.epss_points == 0.0


def test_calculate_risk_score_rejects_nonfinite_inputs() -> None:
    import math
    import pytest

    for field in ("cvss_score", "epss_score"):
        for value in (math.nan, math.inf, -math.inf):
            with pytest.raises(ValueError, match=f"{field} must be finite or None"):
                RiskEngine.calculate_risk_score(**{field: value})


def test_calculate_risk_score_preserves_zero_and_missing_defaults() -> None:
    zero = RiskEngine.calculate_risk_score(cvss_score=0.0, epss_score=0.0)
    missing = RiskEngine.calculate_risk_score(cvss_score=None, epss_score=None)

    assert zero.cvss_points == 0.0
    assert zero.epss_points == 0.0
    assert missing.cvss_points == 12.5
    assert missing.epss_points == 1.0
    assert missing.final_score > zero.final_score
