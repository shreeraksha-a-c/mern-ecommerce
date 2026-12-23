from datetime import datetime, timezone

import pandas as pd
from pymongo.database import Database

from . import config

ORDER_LINE_COLUMNS = ["order_id", "user_id", "product_id", "vendor_id",
                      "quantity", "price", "revenue", "created_at", "status"]
PRODUCT_COLUMNS = ["product_id", "name", "description", "image", "price", "category",
                   "stock", "vendor_id", "vendor_name", "is_featured", "created_at"]


def _keep_none(df: pd.DataFrame, columns: list[str]) -> pd.DataFrame:
    """pandas 3 turns missing text into NaN, which is not valid JSON. Keep None instead."""
    for col in columns:
        df[col] = df[col].astype(object).where(df[col].notna(), None)
    return df


def _none_if_nan(value):
    return None if value is None or (isinstance(value, float) and value != value) else value


def now_utc() -> pd.Timestamp:
    return pd.Timestamp(datetime.now(timezone.utc))


def _id(value) -> str | None:
    return str(value) if value is not None else None


def load_order_lines(db: Database) -> pd.DataFrame:
    """One row per product line in every order, ignoring cancelled and refunded orders."""
    query = {"status": {"$nin": list(config.EXCLUDED_ORDER_STATUSES)}}
    rows = []
    for order in db.orders.find(query, {"user": 1, "products": 1, "createdAt": 1, "status": 1}):
        for line in order.get("products") or []:
            quantity = int(line.get("quantity") or 0)
            price = float(line.get("price") or 0)
            rows.append({
                "order_id": _id(order["_id"]), "user_id": _id(order.get("user")),
                "product_id": _id(line.get("product")), "vendor_id": _id(line.get("vendor")),
                "quantity": quantity, "price": price, "revenue": quantity * price,
                "created_at": order.get("createdAt"), "status": order.get("status", "processing"),
            })
    df = pd.DataFrame(rows, columns=ORDER_LINE_COLUMNS)
    df["created_at"] = pd.to_datetime(df["created_at"], utc=True)
    df = df.dropna(subset=["product_id", "created_at"])
    return _keep_none(df, ["user_id", "vendor_id"])


def load_vendor_names(db: Database) -> dict[str, str]:
    users = db.users.find({"role": {"$in": ["vendor", "admin"]}}, {"name": 1})
    return {_id(u["_id"]): u.get("name", "Vendor") for u in users}


def load_products(db: Database) -> pd.DataFrame:
    vendor_names = load_vendor_names(db)
    rows = []
    for p in db.products.find({}):
        rows.append({
            "product_id": _id(p["_id"]), "name": p.get("name", ""), "description": p.get("description", ""),
            "image": p.get("image", ""), "price": float(p.get("price") or 0), "category": p.get("category", ""),
            "stock": int(p.get("stock") or 0), "vendor_id": _id(p.get("vendor")),
            "vendor_name": vendor_names.get(_id(p.get("vendor")), "Wardrobe store"),
            "is_featured": bool(p.get("isFeatured", False)), "created_at": p.get("createdAt"),
        })
    df = pd.DataFrame(rows, columns=PRODUCT_COLUMNS)
    df["created_at"] = pd.to_datetime(df["created_at"], utc=True)
    return _keep_none(df, ["vendor_id"])


def product_card(row) -> dict:
    """Product in the same shape the React ProductCard expects."""
    return {
        "_id": row["product_id"], "name": row["name"], "description": row["description"],
        "image": row["image"], "price": round(float(row["price"]), 2), "category": row["category"],
        "stock": int(row["stock"]), "vendor": _none_if_nan(row["vendor_id"]),
        "vendor_name": _none_if_nan(row.get("vendor_name")) or "Wardrobe store",
    }