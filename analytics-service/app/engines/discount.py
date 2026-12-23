"""Discount Engine: turns FSN results into discount suggestions.

    Non-moving (no sales in 30 days)
        more than 20 in stock  -> 25%
        6 to 20 in stock       -> 15%
        5 or fewer in stock    -> 10%   (clear the last few)
        no sale for 60+ days   -> +10% on top

    Slow (sells, but stock lasts more than 30 days)
        more than 90 days of stock -> 20%
        60 to 90 days              -> 15%
        30 to 60 days              -> 10%

    Fast -> no discount; a restock alert instead if it runs out within 14 days
    New  -> no discount, too early to judge

Discounts are capped at 40% and the new price is rounded to whole rupees.
"""

import math
import pandas as pd  # type: ignore

from ..data import product_card

MAX_DISCOUNT = 40
LONG_UNSOLD_DAYS = 60       # non-moving this long gets an extra push
RESTOCK_ALERT_DAYS = 14     # fast movers running out within this many days
RESTOCK_TARGET_DAYS = 30    # restock enough for this many days of sales


def _sell_through(days):
    return "more than a year" if days > 365 else f"about {days:.0f} days"

def _runs_out(days):
    if days < 1:
        return "less than a day"
    rounded = round(days)
    return f"about {rounded} day" + ("" if rounded == 1 else "s")

def _non_moving_rule(row):
    stock = int(row["stock"])
    since = row["days_since_last_sale"]
    age = row["age_days"]

    if pd.isna(since):
        reasons = [f"Never sold since it was listed {age:.0f} days ago" if age < 10_000 else "Never sold"]
        unsold_days = age
    else:
        reasons = [f"No sales in the last 30 days (last sold {since:.0f} days ago)"]
        unsold_days = since

    if stock > 20:
        pct = 25
        reasons.append(f"{stock} units in stock")
    elif stock > 5:
        pct = 15
        reasons.append(f"{stock} units in stock")
    else:
        pct = 10
        reasons.append(f"Only {stock} left, a small discount clears them")

    if unsold_days >= LONG_UNSOLD_DAYS:
        pct += 10
        reasons.append(f"Unsold for {LONG_UNSOLD_DAYS}+ days, so a bigger push")
    return pct, reasons


def _slow_rule(row):
    days = float(row["days_of_stock"])
    reason = (f"{int(row['stock'])} in stock but only {int(row['units_30d'])} sold in 30 days: "
              f"{_sell_through(days)} to sell through")
    if days > 90:
        return 20, [reason]
    if days > 60:
        return 15, [reason]
    return 10, [reason]


def _priority(fsn, pct):
    if fsn == "non_moving" and pct >= 25:
        return "high"
    return "medium" if pct >= 15 else "low"


def recommend_discounts(classified, now):
    """classified: the output of fsn.classify_products."""
    suggestions, restock = [], []

    for _, row in classified.iterrows():
        stock = int(row["stock"])
        price = float(row["price"])
        if price <= 0:
            continue

        if row["fsn"] == "fast":
            days = float(row["days_of_stock"])
            if days <= RESTOCK_ALERT_DAYS:
                need = math.ceil(row["units_per_day"] * RESTOCK_TARGET_DAYS - stock)
                restock.append({
                    "product": product_card(row),
                    "stock": stock,
                    "units_per_day": round(float(row["units_per_day"]), 2),
                    "days_of_stock": round(days, 1),
                    "suggested_restock_units": max(need, 0),
                    "reason": (f"Sells {row['units_per_day']:.1f} a day with {stock} left: "
                               f"runs out in {_runs_out(days)}"),
                })
            continue

        if stock <= 0:
            continue
        if row["fsn"] == "non_moving":
            pct, reasons = _non_moving_rule(row)
        elif row["fsn"] == "slow":
            pct, reasons = _slow_rule(row)
        else:
            continue  # "new": too early to judge

        pct = min(pct, MAX_DISCOUNT)
        since = row["days_since_last_sale"]
        suggestions.append({
            "product": product_card(row),
            "fsn": row["fsn"],
            "suggested_discount_pct": pct,
            "current_price": round(price, 2),
            "suggested_price": round(price * (1 - pct / 100)),
            "priority": _priority(row["fsn"], pct),
            "reasons": reasons,
            "metrics": {
                "stock": stock,
                "units_30d": int(row["units_30d"]),
                "units_per_day": round(float(row["units_per_day"]), 2),
                "days_of_stock": None if math.isinf(row["days_of_stock"]) else round(float(row["days_of_stock"]), 1),
                "days_since_last_sale": None if pd.isna(since) else int(since),
                "stock_value": round(float(row["stock_value"]), 2),
            },
        })

    # most urgent first; within a priority, the most money tied up first
    rank = {"high": 0, "medium": 1, "low": 2}
    suggestions.sort(key=lambda s: (rank[s["priority"]], -s["metrics"]["stock_value"]))
    restock.sort(key=lambda r: r["days_of_stock"])

    return {
        "generated_at": now.isoformat(),
        "summary": {
            "suggestions": len(suggestions),
            "high": sum(s["priority"] == "high" for s in suggestions),
            "medium": sum(s["priority"] == "medium" for s in suggestions),
            "low": sum(s["priority"] == "low" for s in suggestions),
            "stock_value_covered": round(sum(s["metrics"]["stock_value"] for s in suggestions), 2),
            "restock_alerts": len(restock),
        },
        "suggestions": suggestions,
        "restock": restock,
        "rules": {
            "max_discount_pct": MAX_DISCOUNT,
            "long_unsold_days": LONG_UNSOLD_DAYS,
            "restock_alert_days": RESTOCK_ALERT_DAYS,
        },
    }