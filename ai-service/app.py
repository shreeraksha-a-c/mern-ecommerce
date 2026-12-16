"""Wardrobe.exe AI service - trend engine: trending products and bestsellers from order history."""
import json
import os

import pandas as pd
from dotenv import load_dotenv
from flask import Flask, jsonify
from pymongo import MongoClient
from matcher import create_matcher_blueprint

load_dotenv(os.path.join(os.path.dirname(__file__), "..", ".env"))  # reuse the root .env

WINDOW_DAYS = 30        # look at the last 30 days of orders
RECENT_DAYS = 7         # "this week" vs "the week before"
TREND_MIN_RECENT = 3    # units sold in the last 7 days to count as trending
TREND_MIN_GROWTH = 50.0 # % growth vs the previous 7 days to count as trending
BESTSELLER_TOP_N = 10   # top N by units sold in the last 30 days
BESTSELLER_MIN_UNITS = 10  # need at least this many units in 30 days to be a bestseller

client = MongoClient(os.environ["MONGO_URI"])
db = client.get_default_database(default="test")  # same default db as Mongoose

app = Flask(__name__)
app.register_blueprint(create_matcher_blueprint(db))

def load_orders(now):
    """One row per order line in the window, ignoring cancelled/refunded orders."""
    since = (now - pd.Timedelta(days=WINDOW_DAYS)).to_pydatetime()
    pipeline = [
        {"$match": {"status": {"$nin": ["cancelled", "refunded"]}, "createdAt": {"$gte": since}}},
        {"$unwind": "$products"},
        {
            "$project": {
                "_id": 0,
                "product_id": {"$toString": "$products.product"},
                "qty": "$products.quantity",
                "price": "$products.price",
                "date": "$createdAt",
            }
        },
    ]
    return pd.DataFrame(list(db.orders.aggregate(pipeline)), columns=["product_id", "qty", "price", "date"])


def compute_trends(df, now):
    """Per product: units/revenue in 30 days, last 7 days vs the 7 before, growth %, and flags."""
    if df.empty:
        return []
    df = df.assign(date=pd.to_datetime(df["date"], utc=True), revenue=df["qty"] * df["price"])
    recent_start = now - pd.Timedelta(days=RECENT_DAYS)
    prev_start = recent_start - pd.Timedelta(days=RECENT_DAYS)
    in_recent = df["date"] >= recent_start
    in_prev = (df["date"] >= prev_start) & ~in_recent

    t = df.groupby("product_id").agg(units_30d=("qty", "sum"), revenue_30d=("revenue", "sum"))
    t["recent_7d"] = df[in_recent].groupby("product_id")["qty"].sum()
    t["prev_7d"] = df[in_prev].groupby("product_id")["qty"].sum()
    t = t.fillna(0)

    # +1 avoids dividing by zero for products that didn't sell the week before
    t["growth_pct"] = ((t["recent_7d"] - t["prev_7d"]) / (t["prev_7d"] + 1) * 100).round(1)
    t["is_trending"] = (t["recent_7d"] >= TREND_MIN_RECENT) & (t["growth_pct"] >= TREND_MIN_GROWTH)
    top = t[t["units_30d"] >= BESTSELLER_MIN_UNITS].sort_values(["units_30d", "revenue_30d"], ascending=False).head(BESTSELLER_TOP_N).index
    t["is_bestseller"] = t.index.isin(top)

    t[["units_30d", "recent_7d", "prev_7d"]] = t[["units_30d", "recent_7d", "prev_7d"]].astype(int)
    t["revenue_30d"] = t["revenue_30d"].round(2)
    return json.loads(t.reset_index().to_json(orient="records"))  # plain JSON types, no numpy


@app.get("/health")
def health():
    return jsonify(status="ok")


@app.get("/trends")
def trends():
    now = pd.Timestamp.now(tz="UTC")
    return jsonify(generated_at=now.isoformat(), products=compute_trends(load_orders(now), now))


if __name__ == "__main__":
    app.run(port=int(os.getenv("AI_SERVICE_PORT", 8000)), debug=os.getenv("FLASK_DEBUG") == "1")