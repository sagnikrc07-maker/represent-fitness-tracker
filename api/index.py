"""Vercel Python serverless entrypoint delegating all /api/* routes to PaceHandler."""

import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from server import PaceHandler, _ensure_db_ready  # noqa: E402

_ensure_db_ready()


class handler(PaceHandler):
    """Vercel serverless HTTP handler inheriting PaceHandler."""
    pass
