from pymongo import MongoClient
from pymongo.database import Database

from . import config

_db: Database | None = None


def get_db() -> Database:
    global _db
    if _db is None:
        if not config.MONGO_URI:
            raise RuntimeError("MONGO_URI is not set. Add it to the project's .env file.")
        client = MongoClient(config.MONGO_URI, serverSelectionTimeoutMS=5000, tz_aware=True)
        _db = client.get_default_database(default="test")
    return _db


def set_db(db: Database | None) -> None:
    """Swap the database (used by tests)."""
    global _db
    _db = db