"""Offline regression tests for SSH identification evidence."""
import unittest
from unittest.mock import AsyncMock, Mock, patch

from app.validators.ssh_validator import SSHValidator


class SSHBannerTests(unittest.IsolatedAsyncioTestCase):
    async def check_banner(self, banner):
        reader = Mock()
        reader.readline = AsyncMock(return_value=banner)
        writer = Mock()
        writer.wait_closed = AsyncMock()
        with patch(
            "app.validators.ssh_validator.asyncio.open_connection",
            new=AsyncMock(return_value=(reader, writer)),
        ):
            result = await SSHValidator().validate("192.0.2.10", 22, {})
        writer.close.assert_called_once()
        writer.wait_closed.assert_awaited_once()
        return result

    async def test_empty_response_is_inconclusive(self):
        result = await self.check_banner(b"")
        self.assertFalse(result.passed)
        self.assertEqual(result.status, "inconclusive")
        self.assertEqual(result.confidence_delta, 0)

    async def test_non_ssh_and_malformed_responses_do_not_add_confidence(self):
        for banner in (
            b"HTTP/1.1 200 OK\r\n",
            b"Error: SSH-2.0-OpenSSH_9.0\r\n",
            b"SSH-2.0-\r\n",
            b"SSH-2.0\r\n",
            b"SSH-2.0-OpenSSH\x00\r\n",
            b"SSH-2.0-\xff\r\n",
        ):
            with self.subTest(banner=banner):
                result = await self.check_banner(banner)
                self.assertFalse(result.passed)
                self.assertEqual(result.status, "inconclusive")
                self.assertFalse(result.evidence["is_ssh2"])
                self.assertEqual(result.confidence_delta, 0)

    async def test_ssh2_identification_with_comment(self):
        result = await self.check_banner(b"SSH-2.0-OpenSSH_9.0 Debian\r\n")
        self.assertTrue(result.passed)
        self.assertEqual(result.status, "passed")
        self.assertTrue(result.evidence["is_ssh2"])
        self.assertEqual(result.confidence_delta, 15)
        self.assertIn("Algorithms and host keys were not audited", result.summary)

    async def test_ssh_compatibility_identification(self):
        result = await self.check_banner(b"SSH-1.99-example\r\n")
        self.assertTrue(result.passed)
        self.assertTrue(result.evidence["is_ssh2"])

    async def test_legacy_banner_does_not_claim_ssh2(self):
        result = await self.check_banner(b"SSH-1.5-example\r\n")
        self.assertTrue(result.passed)
        self.assertFalse(result.evidence["is_ssh2"])

    async def test_timeout_still_closes_connection(self):
        reader = Mock()
        reader.readline = AsyncMock(side_effect=TimeoutError("banner timeout"))
        writer = Mock()
        writer.wait_closed = AsyncMock()
        with patch(
            "app.validators.ssh_validator.asyncio.open_connection",
            new=AsyncMock(return_value=(reader, writer)),
        ):
            result = await SSHValidator().validate("192.0.2.10", 22, {})
        self.assertFalse(result.passed)
        self.assertEqual(result.status, "failed")
        self.assertEqual(result.confidence_delta, 0)
        writer.close.assert_called_once()
        writer.wait_closed.assert_awaited_once()


if __name__ == "__main__":
    unittest.main()
