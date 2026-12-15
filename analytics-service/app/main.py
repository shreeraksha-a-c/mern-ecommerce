from fastapi import FastAPI

from .db import get_db
from .routers import discounts

app = FastAPI(title="Wardrobe AI/Analytics service")


@app.get("/health")
def health():
    try:
        get_db().command("ping")
        return {"status": "ok", "database": "connected"}
    except Exception as exc:
        return {"status": "degraded", "database": f"error: {exc}"}


app.include_router(discounts.router)