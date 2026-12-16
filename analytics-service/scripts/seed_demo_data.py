"""Demo data for the Discount Engine.

    python scripts/seed_demo_data.py            add demo products, customers and a year of orders
    python scripts/seed_demo_data.py --clean    remove everything this script added
    python scripts/seed_demo_data.py --reset    clean, then add again

Everything is tagged so --clean removes exactly what was added and nothing else:
    products   name starts with "[DEMO] "
    orders     stripeSessionId starts with "demo_seed_"
    customers  email ends with "@demo.invalid"
"""

import argparse
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import numpy as np
from bson import ObjectId

from app.db import get_db

PREFIX = "[DEMO] "
PREFIX_REGEX = r"^\[DEMO\] "
SESSION_PREFIX = "demo_seed_"
EMAIL_REGEX = r"@demo\.invalid$"
PLACEHOLDER_IMAGE = "https://placehold.co/400x400/png?text=Demo"

# windows: (first day ago, last day ago, average units sold per day)
# "last day ago" is roughly how long ago the final sale was.
PRODUCTS = [
    # Non-moving: sold well once, nothing in the last 30 days
    {"name": "Wool Blend Suit", "category": "suits", "price": 8999, "stock": 45, "age": 400,
     "windows": [(365, 75, 0.4)]},
    {"name": "Leather Belt", "category": "accessories", "price": 1299, "stock": 12, "age": 300,
     "windows": [(300, 40, 0.5)]},
    {"name": "Silk Scarf", "category": "accessories", "price": 899, "stock": 4, "age": 250,
     "windows": [(250, 35, 0.3)]},
    # Slow: still selling, but the stock would last months
    {"name": "Linen Shirt", "category": "t-shirts", "price": 1499, "stock": 120, "age": 365,
     "windows": [(365, 0, 1.0)]},
    {"name": "Chino Trousers", "category": "jeans", "price": 1799, "stock": 70, "age": 300,
     "windows": [(300, 0, 1.0)]},
    {"name": "Canvas Backpack", "category": "accessories", "price": 1999, "stock": 40, "age": 200,
     "windows": [(200, 0, 0.8)]},
    # Fast: sells out within a month
    {"name": "Basic White Tee", "category": "t-shirts", "price": 399, "stock": 20, "age": 365,
     "windows": [(365, 0, 2.0)]},
    {"name": "Sport Socks Pack", "category": "accessories", "price": 299, "stock": 50, "age": 365,
     "windows": [(365, 0, 2.0)]},
    # New: listed under 14 days ago, no sales yet
    {"name": "Denim Jacket", "category": "jackets", "price": 3499, "stock": 40, "age": 5, "windows": []},
    {"name": "Graphic Hoodie", "category": "jackets", "price": 1999, "stock": 25, "age": 9, "windows": []},
]


def clean(db):
    ids = [p["_id"] for p in db.products.find({"name": {"$regex": PREFIX_REGEX}}, {"_id": 1})]
    orders = db.orders.delete_many({"stripeSessionId": {"$regex": f"^{SESSION_PREFIX}"}}).deleted_count
    decisions = db.discountdecisions.delete_many({"product": {"$in": ids}}).deleted_count
    products = db.products.delete_many({"_id": {"$in": ids}}).deleted_count
    users = db.users.delete_many({"email": {"$regex": EMAIL_REGEX}}).deleted_count
    print(f"Removed {products} products, {orders} orders, {users} customers, {decisions} discount decisions.")


def seed(db):
    if db.products.count_documents({"name": {"$regex": PREFIX_REGEX}}):
        print("Demo data is already there. Run with --clean first (or use --reset).")
        return

    rng = np.random.default_rng(42)  # fixed seed: the same data on every run
    now = datetime.now(timezone.utc)

    users = []
    for i in range(1, 7):
        users.append({
            "name": f"Demo Customer {i}", "email": f"demo.customer{i}@demo.invalid",
            "password": "not-a-real-password", "role": "customer",
            "createdAt": now - timedelta(days=400), "updatedAt": now - timedelta(days=400), "__v": 0,
        })
    user_ids = db.users.insert_many(users).inserted_ids

    products = []
    for spec in PRODUCTS:
        created = now - timedelta(days=spec["age"])
        products.append({
            "name": PREFIX + spec["name"], "description": f"Demo product: {spec['name']}",
            "price": spec["price"], "image": PLACEHOLDER_IMAGE, "category": spec["category"],
            "isFeatured": False, "stock": spec["stock"],
            "createdAt": created, "updatedAt": created, "__v": 0,
        })
    product_ids = db.products.insert_many(products).inserted_ids

    orders = []
    for spec, pid in zip(PRODUCTS, product_ids):
        for first, last, rate in spec["windows"]:
            for days_ago in range(first, last - 1, -1):
                units = int(rng.poisson(rate))
                while units > 0:
                    qty = min(units, int(rng.integers(1, 4)))
                    units -= qty
                    ts = now - timedelta(days=days_ago, minutes=int(rng.integers(1, 1440)))
                    total = qty * spec["price"]
                    orders.append({
                        "user": user_ids[int(rng.integers(0, len(user_ids)))],
                        "products": [{"product": pid, "quantity": qty, "price": spec["price"]}],
                        "shippingAddress": {"name": "Demo Customer", "line1": "1 Demo Street", "city": "Bengaluru",
                                            "state": "Karnataka", "postalCode": "560001", "country": "IN"},
                        "totalAmount": total, "currency": "INR", "paidAmount": total,
                        "stripeSessionId": f"{SESSION_PREFIX}{len(orders) + 1}",
                        "status": "processing" if days_ago < 3 else "delivered",
                        "createdAt": ts, "updatedAt": ts, "__v": 0,
                    })
    for i in range(0, len(orders), 500):
        db.orders.insert_many(orders[i:i + 500])

    print(f"Added {len(products)} products, {len(user_ids)} customers and {len(orders)} orders.")
    print("Open Admin Dashboard -> Discounts. Run with --clean to remove it all.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Demo data for the Discount Engine")
    parser.add_argument("--clean", action="store_true", help="remove the demo data")
    parser.add_argument("--reset", action="store_true", help="remove the demo data, then add it again")
    args = parser.parse_args()

    database = get_db()
    if args.clean or args.reset:
        clean(database)
    if not args.clean:
        seed(database)