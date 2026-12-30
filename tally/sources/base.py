import os
import logging
from typing import Protocol, runtime_checkable, Dict, Any, List

logger = logging.getLogger(__name__)

def resolve_credential(credential_ref: str | None) -> str | None:
    if not credential_ref:
        return None
    # 1. Check environment variables
    val = os.environ.get(credential_ref)
    if val:
        return val
    # 2. Check Dana secret mount path if present
    secret_path = f"/secrets/{credential_ref}"
    if os.path.exists(secret_path):
        try:
            with open(secret_path, "r") as f:
                return f.read().strip()
        except Exception as e:
            logger.warning(f"Failed to read secret from {secret_path}: {e}")
    return None

@runtime_checkable
class SourceAdapter(Protocol):
    def test_query(self, query_spec: Dict[str, Any], credential_ref: str | None) -> Dict[str, Any]:
        """Dry-run test query against source."""
        ...
        
    def sweep(self, source_id: str, query_specs: List[Dict[str, Any]], credential_ref: str | None) -> Dict[str, Any]:
        """Execute sweep and upsert items."""
        ...
