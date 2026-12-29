
import time
import json
import hashlib
import threading

from copy import deepcopy
from collections import OrderedDict


CACHE_TTL = 60
MAX_CACHE_SIZE = 200

_cache = OrderedDict()
_lock = threading.Lock()


# ==========================================
# CREATE CACHE KEY
# ==========================================

def create_cache_key(question, products, preferences=None):

    product_data = [
        {
            "productId": str(p.get("productId")),
            "name": p.get("name"),
            "description": p.get("description"),
            "category": p.get("category"),
            "genders": p.get("genders", []),
            "price": p.get("price"),
            "stock": p.get("stock"),
            "image": p.get("image")
        }
        for p in products
    ]

    payload = {
        "question": " ".join(question.lower().split()),
        "preferences": preferences or {},
        "products": product_data
    }

    raw = json.dumps(
        payload,
        sort_keys=True,
        ensure_ascii=False
    )

    return hashlib.sha256(
        raw.encode("utf-8")
    ).hexdigest()


# ==========================================
# READ CACHE
# ==========================================

def get_cached_response(key):

    with _lock:

        entry = _cache.get(key)

        if entry is None:
            return None

        expires_at, value = entry

        if time.monotonic() >= expires_at:

            del _cache[key]

            return None

        # Recently accessed entries stay in cache longer.
        _cache.move_to_end(key)

        return deepcopy(value)


# ==========================================
# SAVE CACHE
# ==========================================

def save_cached_response(key, value):

    # Never cache failed or fallback responses.
    if value.get("fallback") or not value.get("success", True):
        return

    with _lock:

        now = time.monotonic()

        expired_keys = [
            k for k, (expiry, _) in _cache.items()
            if expiry <= now
        ]

        for k in expired_keys:
            del _cache[k]

        _cache[key] = (
            now + CACHE_TTL,
            deepcopy(value)
        )

        _cache.move_to_end(key)

        while len(_cache) > MAX_CACHE_SIZE:

            _cache.popitem(last=False)


# ==========================================
# CLEAR CACHE
# ==========================================

def clear_cache():

    with _lock:

        _cache.clear()
