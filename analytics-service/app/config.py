import os
from pathlib import Path

from dotenv import load_dotenv

SERVICE_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = SERVICE_DIR.parent

# utf-8-sig skips the byte-order mark that Windows editors sometimes add to .env
for env_file in (PROJECT_ROOT / ".env", SERVICE_DIR / ".env"):
    if env_file.exists():
        load_dotenv(env_file, encoding="utf-8-sig", override=False)

MONGO_URI = os.getenv("MONGO_URI", "")
ANALYTICS_API_KEY = os.getenv("ANALYTICS_API_KEY", "")   # optional shared secret with Node
HOST = os.getenv("ANALYTICS_HOST", "127.0.0.1")
PORT = int(os.getenv("ANALYTICS_PORT", "8000"))

# Orders in these states are not real sales, so every engine ignores them
EXCLUDED_ORDER_STATUSES = {"cancelled", "refunded"}