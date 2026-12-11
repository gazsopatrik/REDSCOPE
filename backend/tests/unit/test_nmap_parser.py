import tempfile
from pathlib import Path
from app.scanners.nmap_parser import NmapXMLParser

SAMPLE_NMAP_XML = """<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE nmaprun>
<nmaprun scanner="nmap" args="nmap -sV -oX sample.xml 192.168.1.50" version="7.94">
  <host starttime="1700000000" endtime="1700000010">
    <status state="up" reason="echo-reply" reason_ttl="64"/>
    <address addr="192.168.1.50" addrtype="ipv4"/>
    <address addr="00:11:22:33:44:55" addrtype="mac" vendor="Acme Corp"/>
    <hostnames>
      <hostname name="server.lab.local" type="user"/>
    </hostnames>
    <ports>
      <port protocol="tcp" portid="80">
        <state state="open" reason="syn-ack" reason_ttl="64"/>
        <service name="http" product="nginx" version="1.22.1" extrainfo="Ubuntu" conf="10">
          <cpe>cpe:/a:nginx:nginx:1.22.1</cpe>
        </service>
      </port>
      <port protocol="tcp" portid="443">
        <state state="open" reason="syn-ack" reason_ttl="64"/>
        <service name="https" product="nginx" version="1.22.1" tunnel="ssl" conf="10">
          <cpe>cpe:/a:nginx:nginx:1.22.1</cpe>
        </service>
      </port>
    </ports>
    <os>
      <osmatch name="Linux 5.15" accuracy="98"/>
    </os>
  </host>
</nmaprun>
"""


def parse_temp_xml(content: str):
    with tempfile.NamedTemporaryFile("w", suffix=".xml", delete=False) as f:
        f.write(content)
        temp_path = f.name

    try:
        return NmapXMLParser.parse_xml_file(temp_path)
    finally:
        Path(temp_path).unlink(missing_ok=True)


def test_parse_sample_nmap_xml() -> None:
    parsed = parse_temp_xml(SAMPLE_NMAP_XML)
    assert len(parsed.hosts) == 1

    host = parsed.hosts[0]
    assert host.ip_address == "192.168.1.50"
    assert host.hostname == "server.lab.local"
    assert host.mac_address == "00:11:22:33:44:55"
    assert host.os_name == "Linux 5.15"
    assert len(host.services) == 2

    s80 = [s for s in host.services if s.port == 80][0]
    assert s80.protocol == "tcp"
    assert s80.service_name == "http"
    assert s80.product == "nginx"
    assert s80.version == "1.22.1"
    assert s80.cpe == "cpe:/a:nginx:nginx:1.22.1"

    s443 = [s for s in host.services if s.port == 443][0]
    assert s443.tunnel == "ssl"


def test_malformed_service_metadata_does_not_abort_host_parsing() -> None:
    malformed_xml = """<nmaprun>
      <host>
        <status state="up"/>
        <address addr="192.168.1.50" addrtype="ipv4"/>
        <ports>
          <port protocol="tcp" portid="invalid">
            <state state="open"/>
            <service name="broken"/>
          </port>
          <port protocol="tcp" portid="70000">
            <state state="open"/>
            <service name="out-of-range"/>
          </port>
          <port protocol="tcp" portid="443">
            <state state="open"/>
            <service name="https" conf="NaN"/>
          </port>
          <port protocol="tcp" portid="8443">
            <state state="open"/>
            <service name="https-alt" conf="15"/>
          </port>
        </ports>
      </host>
    </nmaprun>"""

    parsed = parse_temp_xml(malformed_xml)
    services = parsed.hosts[0].services

    assert [service.port for service in services] == [443, 8443]
    assert services[0].confidence == 0.0
    assert services[1].confidence == 1.0


def test_missing_status_does_not_invent_up_host_or_open_port() -> None:
    xml = """<nmaprun>
      <host>
        <address addr="192.0.2.10" addrtype="ipv4"/>
        <ports>
          <port protocol="tcp" portid="22"><service name="ssh"/></port>
          <port protocol="tcp" portid="80"><state state="closed"/></port>
          <port protocol="tcp" portid="443"><state state="open"/><service name="https"/></port>
        </ports>
      </host>
    </nmaprun>"""

    parsed = parse_temp_xml(xml)
    assert parsed.hosts[0].state == "unknown"
    assert [service.port for service in parsed.hosts[0].services] == [443]



def test_missing_service_confidence_is_not_reported_as_certain() -> None:
    for service in ('', '<service name="https"/>', '<service name="https" conf=""/>'):
        xml = f"""<nmaprun><host>
          <address addr="192.0.2.10" addrtype="ipv4"/>
          <ports><port protocol="tcp" portid="443"><state state="open"/>{service}</port></ports>
        </host></nmaprun>"""
        parsed = parse_temp_xml(xml)
        assert len(parsed.hosts[0].services) == 1
        assert parsed.hosts[0].services[0].confidence == 0.0


def test_explicit_service_confidence_preserves_nmap_scale() -> None:
    for raw, expected in [('0', 0.0), ('3', 0.3), ('10', 1.0), ('-1', 0.0),
                          ('11', 1.0), ('invalid', 0.0), ('inf', 0.0)]:
        xml = f"""<nmaprun><host>
          <address addr="192.0.2.10" addrtype="ipv4"/>
          <ports><port protocol="tcp" portid="443"><state state="open"/>
            <service name="https" conf="{raw}"/>
          </port></ports>
        </host></nmaprun>"""
        assert parse_temp_xml(xml).hosts[0].services[0].confidence == expected


def test_parsed_service_default_does_not_invent_confidence() -> None:
    from app.scanners.nmap_parser import ParsedService
    assert ParsedService(protocol="tcp", port=443, state="open").confidence == 0.0


def test_os_accuracy_preserves_valid_percentages_and_unknown_values() -> None:
    cases = [
        (None, None), ("", None), ("invalid", None), ("NaN", None),
        ("inf", None), ("98.5", None), ("-1", None), ("101", None),
        ("999999999999999999999999999999", None),
        ("0", 0), ("1", 1), ("98", 98), ("100", 100),
    ]
    for raw, expected in cases:
        attribute = '' if raw is None else f' accuracy="{raw}"'
        xml = f"""<nmaprun><host>
          <address addr="192.0.2.10" addrtype="ipv4"/>
          <os><osmatch name="Example OS"{attribute}/></os>
          <ports><port protocol="tcp" portid="443"><state state="open"/>
            <service name="https" conf="10"/>
          </port></ports>
        </host></nmaprun>"""
        host = parse_temp_xml(xml).hosts[0]
        assert host.os_accuracy == expected, f"accuracy={raw!r}"
        assert host.os_name == "Example OS"
        assert [(service.port, service.confidence) for service in host.services] == [(443, 1.0)]


def test_absent_os_match_does_not_invent_os_metadata() -> None:
    for os_xml in ('', '<os/>'):
        xml = f'<nmaprun><host><address addr="192.0.2.10" addrtype="ipv4"/>{os_xml}</host></nmaprun>'
        host = parse_temp_xml(xml).hosts[0]
        assert host.os_name is None
        assert host.os_accuracy is None


def test_non_nmap_xml_is_rejected_instead_of_returning_an_empty_scan() -> None:
    import pytest

    for xml in (
        '<html><body>Proxy error</body></html>',
        '<error>Scanner unavailable</error>',
        '<report><nmaprun/></report>',
        '<host><address addr="192.0.2.10" addrtype="ipv4"/></host>',
    ):
        with pytest.raises(ValueError, match="Expected an Nmap XML document with nmaprun root"):
            parse_temp_xml(xml)


def test_empty_nmap_output_remains_a_valid_empty_result() -> None:
    for xml in (
        '<nmaprun/>',
        '<?xml version="1.0"?><!DOCTYPE nmaprun><nmaprun><runstats/></nmaprun>',
    ):
        assert parse_temp_xml(xml).hosts == []


def test_malformed_xml_and_entity_expansion_are_still_rejected() -> None:
    import pytest
    from xml.etree.ElementTree import ParseError
    from defusedxml.common import DefusedXmlException

    with pytest.raises(ParseError):
        parse_temp_xml('<nmaprun>')
    with pytest.raises(DefusedXmlException):
        parse_temp_xml('<!DOCTYPE nmaprun [<!ENTITY value "expanded">]><nmaprun>&value;</nmaprun>')


def test_missing_or_blank_protocol_does_not_invent_tcp_service() -> None:
    for attribute in ('', ' protocol=""', ' protocol="   "'):
        xml = f'''<nmaprun><host>
          <address addr="192.0.2.10" addrtype="ipv4"/>
          <ports>
            <port{attribute} portid="443"><state state="open"/>
              <service name="https" conf="10"/>
            </port>
            <port protocol="udp" portid="53"><state state="open"/>
              <service name="domain" conf="10"/>
            </port>
          </ports>
        </host></nmaprun>'''
        result = parse_temp_xml(xml)
        assert len(result.hosts) == 1
        assert [(service.protocol, service.port) for service in result.hosts[0].services] == [('udp', 53)]


def test_explicit_protocols_keep_distinct_services_on_the_same_port() -> None:
    xml = '''<nmaprun><host><address addr="192.0.2.10" addrtype="ipv4"/>
      <ports>
        <port protocol="tcp" portid="53"><state state="open"/><service name="domain"/></port>
        <port protocol="udp" portid="53"><state state="open"/><service name="domain"/></port>
        <port protocol="sctp" portid="53"><state state="open"/><service name="example"/></port>
      </ports>
    </host></nmaprun>'''
    services = parse_temp_xml(xml).hosts[0].services
    assert [(service.protocol, service.port) for service in services] == [('tcp', 53), ('udp', 53), ('sctp', 53)]
