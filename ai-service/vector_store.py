
from bson import ObjectId

from database import (
    products_collection,
    embeddings_collection,
    VECTOR_INDEX_NAME
)


def normalize_genders(product):

    genders = product.get("genders") or product.get("gender") or []

    if isinstance(genders, str):
        genders = [genders]

    return [
        str(gender).strip().lower()
        for gender in genders
    ]


def semantic_search(
    query_vector,
    category=None,
    gender=None,
    max_price=None,
    min_price=None,
    in_stock=True,
    limit=5
):

    if len(query_vector) != 384:
        raise ValueError("Expected a 384-dimensional embedding.")

    limit = max(1, min(int(limit), 20))

    # Retrieve extra candidates so that irrelevant or
    # unavailable products can be removed.
    candidate_limit = max(limit * 4, 20)

    pipeline = [
        {
            "$vectorSearch": {
                "index": VECTOR_INDEX_NAME,
                "path": "embedding",
                "queryVector": query_vector,
                "numCandidates": candidate_limit * 20,
                "limit": candidate_limit
            }
        },
        {
            "$project": {
                "_id": 0,
                "productId": 1,
                "score": {
                    "$meta": "vectorSearchScore"
                }
            }
        }
    ]

    matches = list(
        embeddings_collection.aggregate(
            pipeline,
            maxTimeMS=5000
        )
    )

    if not matches:
        return []

    # Fetch current product information from the
    # original products collection.
    product_ids = []

    for match in matches:

        product_id = str(match.get("productId", ""))

        if ObjectId.is_valid(product_id):
            product_ids.append(ObjectId(product_id))

    current_products = {
        str(product["_id"]): product
        for product in products_collection.find(
            {"_id": {"$in": product_ids}},
            {
                "name": 1,
                "description": 1,
                "price": 1,
                "category": 1,
                "gender": 1,
                "genders": 1,
                "stock": 1,
                "image": 1,
                "isFeatured": 1
            }
        )
    }

    results = []

    for match in matches:

        product_id = str(match.get("productId"))

        product = current_products.get(product_id)

        # Ignore products deleted from the catalog.
        if not product:
            continue

        price = float(product.get("price") or 0)
        stock = int(product.get("stock") or 0)
        genders = normalize_genders(product)

        product_category = str(
            product.get("category") or ""
        ).lower()

        # Validate current product availability.
        if in_stock and stock <= 0:
            continue

        # Apply current price filters.
        if min_price is not None and price < min_price:
            continue

        if max_price is not None and price > max_price:
            continue

        # Apply category filter.
        if category and product_category != category.lower():
            continue

        # Apply gender filter.
        if gender and gender.lower() not in genders:
            continue

        results.append({
            "productId": product_id,
            "name": product.get("name", ""),
            "description": product.get("description", ""),
            "price": price,
            "category": product.get("category", ""),
            "genders": genders,
            "stock": stock,
            "image": product.get("image", ""),
            "isFeatured": product.get("isFeatured", False),
            "score": float(match.get("score", 0))
        })

        if len(results) >= limit:
            break

    return results
