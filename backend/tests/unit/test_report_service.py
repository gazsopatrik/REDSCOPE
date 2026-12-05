import json
from html import escape, unescape
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock

import pytest
from markdown_it import MarkdownIt
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models.project import Project, ProjectStatus
from app.models.report import ReportFormat
from app.schemas.report import ReportCreate
from app.services.audit_service import AuditService
from app.services.project_service import ProjectService
from app.services.report_service import ReportService


@pytest.mark.asyncio
@pytest.mark.parametrize("report_format", list(ReportFormat))
async def test_report_export_preserves_requested_title(monkeypatch, tmp_path, report_format):
    title = 'December – Árvíztűrő <script>alert(1)</script> [link](https://example.test/)'
    project = Project(id="project-1", name="Separate project name", status=ProjectStatus.ACTIVE)
    monkeypatch.setattr(ProjectService, "get_project_by_id", AsyncMock(return_value=project))
    monkeypatch.setattr(AuditService, "log_event", AsyncMock())
    monkeypatch.setattr(settings, "REPORTS_DIR", tmp_path)
    db = MagicMock(spec=AsyncSession)
    result = MagicMock()
    result.scalars.return_value.all.return_value = []
    db.execute = AsyncMock(return_value=result)

    report = await ReportService.generate_report(
        db, project.id, ReportCreate(title=title, format=report_format)
    )

    assert report.title == title
    content = Path(report.file_path).read_text(encoding="utf-8")
    if report_format == ReportFormat.JSON:
        payload = json.loads(content)
        assert payload["title"] == title
        assert payload["project"]["name"] == project.name
    else:
        rendered = MarkdownIt().render(content) if report_format == ReportFormat.MARKDOWN else content
        assert title in unescape(rendered)
        assert project.name in rendered
        assert "<script>" not in rendered
        assert '<a href="https://example.test/' not in rendered
        if report_format == ReportFormat.HTML:
            assert f"<title>{escape(title)} - {project.name}</title>" in content
            assert f'style="overflow-wrap: anywhere;">{escape(title)}</div>' in content
    db.commit.assert_awaited_once()
    db.refresh.assert_awaited_once_with(report)
