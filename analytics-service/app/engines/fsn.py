"""FSN analysis: Fast, Slow and Non-moving products.

    units per day  = units sold in the last 30 days / 30
    days of stock  = current stock / units per day

    Fast        sells out within 30 days at the current pace -> restock soon
    Slow        sells, but stock would last more than 30 days
    Non-moving  no sales in the last 30 days -> dead stock
    New         listed under 14 days ago with no sales yet -> too early to judge
"""

import math

import numpy as np
import pandas as pd

from ..data import product_card

LOOKBACK_DAYS = 30
FAST_MAX_DAYS = 30
NEW_PRODUCT_DAYS = 14

CLASS_ORDER = ["non_moving", "slow", "fast", "new"]
CLASS_LABELS = {"fast": "Fast", "slow": "Slow", "non_moving": "Non-moving", "new": "New"}


def _fsn_class(units_30d, age_days, days_of_stock):
    if units_30d == 0:
        return "new" if age_days < NEW_PRODUCT_DAYS else "non_moving"
    return "fast" if days_of_stock <= FAST_MAX_DAYS else "slow"


def classify_products(lines, products, now, vendor_id=None):
    """One row per product with its FSN class and the numbers behind it."""
    if vendor_id:
        products = products[products["vendor_id"] == vendor_id]
    df = products.copy()
    if df.empty:
        return df.assign(units_30d=[], units_per_day=[], days_of_stock=[], age_days=[],
                         days_since_last_sale=[], fsn=[], stock_value=[])

    recent = lines[lines["created_at"] > now - pd.Timedelta(days=LOOKBACK_DAYS)]
    units = recent.groupby("product_id")["quantity"].sum()
    last_sold = lines.groupby("product_id")["created_at"].max()

    df["units_30d"] = df["product_id"].map(units).fillna(0).astype(int)
    df["age_days"] = ((now - df["created_at"]).dt.total_seconds() / 86400).fillna(10_000)
    # products younger than 30 days are measured over the days they've been listed
    listed_days = df["age_days"].clip(lower=1, upper=LOOKBACK_DAYS)
    df["units_per_day"] = df["units_30d"] / listed_days
    df["days_of_stock"] = np.where(df["units_per_day"] > 0, df["stock"] / df["units_per_day"], np.inf)
    df["days_since_last_sale"] = (now - df["product_id"].map(last_sold)).dt.total_seconds() / 86400
    df["fsn"] = [_fsn_class(u, a, d) for u, a, d in zip(df["units_30d"], df["age_days"], df["days_of_stock"])]
    df["stock_value"] = df["stock"] * df["price"]
    return df


def _product_row(row):
    days, since = row["days_of_stock"], row["days_since_last_sale"]
    return {
        "product": product_card(row),
        "fsn": row["fsn"],
        "fsn_label": CLASS_LABELS[row["fsn"]],
        "units_30d": int(row["units_30d"]),
        "units_per_day": round(float(row["units_per_day"]), 2),
        "stock": int(row["stock"]),
        "days_of_stock": None if math.isinf(days) else round(float(days), 1),
        "days_since_last_sale": None if pd.isna(since) else int(since),
        "out_of_stock": int(row["stock"]) <= 0,
        "stock_value": round(float(row["stock_value"]), 2),
    }


def fsn_report(classified, now):
    """Totals per class, plus every product with the most urgent first."""
    summary = {}
    for cls in CLASS_ORDER:
        group = classified[classified["fsn"] == cls] if not classified.empty else classified
        summary[cls] = {
            "label": CLASS_LABELS[cls],
            "products": int(len(group)),
            "stock_units": int(group["stock"].sum()) if len(group) else 0,
            "stock_value": round(float(group["stock_value"].sum()), 2) if len(group) else 0.0,
        }

    rows = []
    if not classified.empty:
        # dead stock by money tied up, slow by longest cover, fast by soonest to run out
        order = {cls: i for i, cls in enumerate(CLASS_ORDER)}
        ranked = classified.assign(
            _class=classified["fsn"].map(order),
            _key=np.select(
                [classified["fsn"] == "non_moving", classified["fsn"] == "slow", classified["fsn"] == "fast"],
                [-classified["stock_value"], -classified["days_of_stock"], classified["days_of_stock"]],
                default=0,
            ),
        ).sort_values(["_class", "_key"])
        rows = [_product_row(r) for _, r in ranked.iterrows()]

    return {
        "generated_at": now.isoformat(),
        "summary": summary,
        "products": rows,
        "rules": {"lookback_days": LOOKBACK_DAYS, "fast_max_days_of_stock": FAST_MAX_DAYS,
                  "new_product_days": NEW_PRODUCT_DAYS},
    }