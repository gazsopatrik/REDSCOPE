import pytest
import socket
from unittest.mock import patch
from app.models.scope import Scope, ScopeType
from app.models.target import ScopeStatus
from app.scope.validator import ScopeValidator


def dns_scope(exclusion=True, enabled=True):
    return Scope(id="dns-rule", project_id="proj-1", scope_type=ScopeType.HOSTNAME,
                 value="restricted.example.test", is_exclusion=exclusion, enabled=enabled)


def network_scope():
    return Scope(id="network", project_id="proj-1", scope_type=ScopeType.CIDR,
                 value="192.0.2.0/24", is_exclusion=False, enabled=True)


@pytest.mark.parametrize("exclusion", [True, False])
@pytest.mark.parametrize("answer", [socket.gaierror("unavailable"), [], ["not-an-ip"]])
def test_unresolved_active_dns_scope_fails_closed(exclusion, answer):
    kwargs = {"side_effect": answer} if isinstance(answer, Exception) else {"return_value": answer}
    with patch.object(ScopeValidator, "_resolve_hostname_addresses", **kwargs):
        decision = ScopeValidator.evaluate_target_against_scopes(
            "192.0.2.10", [network_scope(), dns_scope(exclusion=exclusion)]
        )
    assert decision.is_allowed is False
    assert decision.status == ScopeStatus.RESOLUTION_FAILED
    assert "scope" in decision.message.lower()


def test_dns_exclusion_is_resolved_once_for_all_target_addresses():
    with patch.object(ScopeValidator, "_resolve_hostname_addresses",
                      side_effect=[["192.0.2.2"], ["192.0.2.99"]]) as resolver:
        decision = ScopeValidator.evaluate_target_against_scopes(
            "192.0.2.0/30", [network_scope(), dns_scope()]
        )
    assert decision.is_allowed is False
    assert decision.status == ScopeStatus.DENIED
    assert "explicit exclusion" in decision.message
    resolver.assert_called_once_with("restricted.example.test")


def test_disabled_dns_scope_does_not_require_resolution():
    with patch.object(ScopeValidator, "_resolve_hostname_addresses") as resolver:
        decision = ScopeValidator.evaluate_target_against_scopes(
            "192.0.2.10", [network_scope(), dns_scope(enabled=False)]
        )
    assert decision.is_allowed is True
    resolver.assert_not_called()


def test_dns_scope_snapshot_is_refreshed_for_each_evaluation():
    with patch.object(ScopeValidator, "_resolve_hostname_addresses",
                      side_effect=[["192.0.2.99"], ["192.0.2.10"]]) as resolver:
        first = ScopeValidator.evaluate_target_against_scopes("192.0.2.10", [network_scope(), dns_scope()])
        second = ScopeValidator.evaluate_target_against_scopes("192.0.2.10", [network_scope(), dns_scope()])
    assert first.is_allowed is True
    assert second.is_allowed is False
    assert resolver.call_count == 2


@pytest.mark.parametrize("scope_type", [ScopeType.HOSTNAME, ScopeType.DOMAIN])
def test_dns_inclusion_and_exclusion_share_normalized_ipv6_snapshot(scope_type):
    inclusion = dns_scope(exclusion=False)
    inclusion.scope_type = scope_type
    exclusion = dns_scope()
    exclusion.scope_type = scope_type
    with patch.object(ScopeValidator, "_resolve_hostname_addresses",
                      return_value=["2001:0db8:0:0:0:0:0:1"]) as resolver:
        allowed = ScopeValidator.evaluate_target_against_scopes("2001:db8::1", [inclusion])
        assert allowed.is_allowed is True
        resolver.reset_mock()
        denied = ScopeValidator.evaluate_target_against_scopes("2001:db8::1", [inclusion, exclusion])
    assert denied.is_allowed is False
    assert "explicit exclusion" in denied.message
    resolver.assert_called_once_with("restricted.example.test")


def test_resolve_single_ip() -> None:
    ok, ips, msg = ScopeValidator.resolve_target("192.168.1.50")
    assert ok is True
    assert ips == ["192.168.1.50"]


def test_resolve_cidr() -> None:
    ok, ips, msg = ScopeValidator.resolve_target("192.168.1.0/30")
    assert ok is True
    assert "192.168.1.1" in ips
    assert "192.168.1.2" in ips


def test_scope_allowed_single_ip() -> None:
    scope = Scope(
        id="scope-1",
        project_id="proj-1",
        scope_type=ScopeType.SINGLE_IP,
        value="192.168.1.10",
        is_exclusion=False,
        enabled=True,
    )
    decision = ScopeValidator.evaluate_target_against_scopes("192.168.1.10", [scope])
    assert decision.is_allowed is True
    assert decision.status == ScopeStatus.ALLOWED


def test_scope_denied_out_of_bounds() -> None:
    scope = Scope(
        id="scope-1",
        project_id="proj-1",
        scope_type=ScopeType.SINGLE_IP,
        value="192.168.1.10",
        is_exclusion=False,
        enabled=True,
    )
    decision = ScopeValidator.evaluate_target_against_scopes("192.168.1.99", [scope])
    assert decision.is_allowed is False
    assert decision.status == ScopeStatus.DENIED
    assert "outside all permitted inclusion scopes" in decision.message


def test_scope_exclusion_takes_priority() -> None:
    inc_scope = Scope(
        id="scope-inc",
        project_id="proj-1",
        scope_type=ScopeType.CIDR,
        value="192.168.1.0/24",
        is_exclusion=False,
        enabled=True,
    )
    ex_scope = Scope(
        id="scope-ex",
        project_id="proj-1",
        scope_type=ScopeType.SINGLE_IP,
        value="192.168.1.254",
        is_exclusion=True,
        enabled=True,
    )
    # Target inside inclusion CIDR but explicitly excluded
    decision = ScopeValidator.evaluate_target_against_scopes(
        "192.168.1.254", [inc_scope, ex_scope]
    )
    assert decision.is_allowed is False
    assert decision.status == ScopeStatus.DENIED
    assert "explicit exclusion rule" in decision.message


def test_resolve_cidr_rejects_more_than_256_hosts() -> None:
    for network in ("10.0.0.0/8", "2001:db8::/64"):
        ok, ips, msg = ScopeValidator.resolve_target(network)
        assert ok is False
        assert ips == []
        assert "256-host validation limit" in msg


def test_resolve_cidr_accepts_254_hosts() -> None:
    ok, ips, _ = ScopeValidator.resolve_target("192.168.1.0/24")
    assert ok is True
    assert len(ips) == 254


def test_scope_denies_target_without_explicit_active_rules() -> None:
    decision = ScopeValidator.evaluate_target_against_scopes("192.168.1.10", [])
    assert decision.is_allowed is False
    assert decision.status == ScopeStatus.DENIED
    assert "no active scope rules" in decision.message.lower()

    disabled_scope = Scope(
        id="scope-disabled",
        project_id="proj-1",
        scope_type=ScopeType.SINGLE_IP,
        value="192.168.1.10",
        is_exclusion=False,
        enabled=False,
    )
    disabled_decision = ScopeValidator.evaluate_target_against_scopes(
        "192.168.1.10", [disabled_scope]
    )
    assert disabled_decision.is_allowed is False
    assert disabled_decision.status == ScopeStatus.DENIED
