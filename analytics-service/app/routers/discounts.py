from fastapi import APIRouter, Depends, Header, HTTPException, Query

from .. import config
from ..data import load_order_lines, load_products, now_utc
from ..db import get_db
from ..engines.discount import recommend_discounts
from ..engines.fsn import classify_products, fsn_report


def require_api_key(x_api_key: str | None = Header(default=None)):
    """Only enforced when ANALYTICS_API_KEY is set in .env."""
    if config.ANALYTICS_API_KEY and x_api_key != config.ANALYTICS_API_KEY:
        raise HTTPException(status_code=401, detail="Missing or wrong X-API-Key")


router = APIRouter(tags=["Discount Engine"], dependencies=[Depends(require_api_key)])


@router.get("/fsn")
def fsn(vendor_id: str | None = Query(None, description="Only this vendor's products")):
    db = get_db()
    now = now_utc()
    classified = classify_products(load_order_lines(db), load_products(db), now, vendor_id)
    return fsn_report(classified, now)


@router.get("/discounts")
def discounts(vendor_id: str | None = Query(None, description="Only this vendor's products")):
    """Discount suggestions for Slow and Non-moving products, plus restock alerts for Fast ones."""
    db = get_db()
    now = now_utc()
    classified = classify_products(load_order_lines(db), load_products(db), now, vendor_id)
    return recommend_discounts(classified, now)