import json
from typing import Any


def evidence_text(value: Any) -> str:
    """Format stored evidence without interpreting it as markup or visiting URLs."""
    if value is None or value == {} or value == [] or value == "":
        return "No evidence recorded."
    if isinstance(value, str):
        return value
    return json.dumps(value, ensure_ascii=False, indent=2, default=str)
