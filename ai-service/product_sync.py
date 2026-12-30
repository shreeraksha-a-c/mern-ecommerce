
import hashlib
import math
import time

from datetime import datetime, timezone
from threading import Lock

from pymongo import UpdateOne

from database import (
    products_collection,
    embeddings_collection
)

from embeddings import (
    MODEL_NAME,
    create_product_text,
    create_batch_embeddings
)


# ==========================================
# CONFIGURATION
# ==========================================

BATCH_SIZE = 32

EMBEDDING_DIMENSIONS = 384

SYNC_INTERVAL_SECONDS = 60

_sync_lock = Lock()


# ==========================================
# CONTENT FINGERPRINT
# ==========================================

def create_content_hash(product):

    text = create_product_text(product)

    content = f"{MODEL_NAME}\n{text}"

    return hashlib.sha256(
        content.encode("utf-8")
    ).hexdigest()


# ==========================================
# NORMALIZE GENDER METADATA
# ==========================================

def normalize_genders(product):

    genders = (
        product.get("genders")
        or product.get("gender")
        or []
    )

    if isinstance(genders, str):

        genders = [genders]

    return list(dict.fromkeys(

        str(gender).strip().lower()

        for gender in genders

        if str(gender).strip()

    ))


# ==========================================
# PREPARE PRODUCT METADATA
# ==========================================

def create_product_metadata(product):

    price = float(product.get("price") or 0)

    stock = int(product.get("stock") or 0)

    if not math.isfinite(price) or price < 0:

        raise ValueError("Invalid product price.")

    return {

        "productId": str(product["_id"]),

        "name": product.get("name") or "",

        "description":
            product.get("description") or "",

        "category":
            product.get("category") or "",

        "genders": normalize_genders(product),

        "price": price,

        "stock": max(0, stock),

        "image": product.get("image") or "",

        "isFeatured": bool(
            product.get("isFeatured", False)
        ),

        "contentHash": create_content_hash(product),

        "embeddingModel": MODEL_NAME

    }


# ==========================================
# VALIDATE EXISTING EMBEDDING
# ==========================================

def has_valid_embedding(document):

    if not document:

        return False

    embedding = document.get("embedding")

    if not isinstance(embedding, list):

        return False

    if len(embedding) != EMBEDDING_DIMENSIONS:

        return False

    return all(

        isinstance(value, (int, float))
        and math.isfinite(value)

        for value in embedding

    )


# ==========================================
# DETECT CONTENT CHANGES
# ==========================================

def requires_new_embedding(
    existing,
    metadata
):

    if not existing:

        return True

    if not has_valid_embedding(existing):

        return True

    if existing.get("embeddingModel") != MODEL_NAME:

        return True

    if (
        existing.get("contentHash")
        != metadata["contentHash"]
    ):

        return True

    return False


# ==========================================
# DETECT METADATA CHANGES
# ==========================================

def metadata_has_changed(
    existing,
    metadata
):

    if not existing:

        return True

    return any(

        existing.get(key) != value

        for key, value in metadata.items()

    )


# ==========================================
# PROCESS EMBEDDING BATCH
# ==========================================

def process_embedding_batch(batch):

    if not batch:

        return 0

    texts = [

        create_product_text(item["product"])

        for item in batch

    ]

    vectors = create_batch_embeddings(texts)

    if len(vectors) != len(batch):

        raise RuntimeError(
            "Embedding batch size mismatch."
        )

    operations = []

    now = datetime.now(timezone.utc)

    for item, vector in zip(batch, vectors):

        if not has_valid_embedding({
            "embedding": vector
        }):

            raise RuntimeError(
                "Invalid embedding generated."
            )

        metadata = item["metadata"]

        operations.append(

            UpdateOne(

                {
                    "productId":
                        metadata["productId"]
                },

                {
                    "$set": {

                        **metadata,

                        "embedding": vector,

                        "embeddingUpdatedAt": now,

                        "syncedAt": now

                    },

                    "$setOnInsert": {

                        "createdAt": now

                    }
                },

                upsert=True

            )

        )

    if operations:

        embeddings_collection.bulk_write(
            operations,
            ordered=False
        )

    return len(operations)


# ==========================================
# PROCESS METADATA UPDATES
# ==========================================

def process_metadata_updates(updates):

    if not updates:

        return 0

    now = datetime.now(timezone.utc)

    operations = [

        UpdateOne(

            {
                "productId": metadata["productId"]
            },

            {
                "$set": {

                    **metadata,

                    "syncedAt": now

                }
            },

            upsert=False

        )

        for metadata in updates

    ]

    result = embeddings_collection.bulk_write(
        operations,
        ordered=False
    )

    return result.modified_count


# ==========================================
# REMOVE DELETED PRODUCT EMBEDDINGS
# ==========================================

def remove_deleted_embeddings(product_ids):

    existing_ids = set(

        embeddings_collection.distinct(
            "productId"
        )

    )

    deleted_ids = existing_ids - product_ids

    if not deleted_ids:

        return 0

    # Recheck each candidate against the live catalog
    # before deleting its embedding.

    from bson import ObjectId

    confirmed_deleted = []

    for product_id in deleted_ids:

        if not ObjectId.is_valid(product_id):

            continue

        exists = products_collection.find_one(

            {
                "_id": ObjectId(product_id)
            },

            {
                "_id": 1
            }

        )

        if not exists:

            confirmed_deleted.append(product_id)

    if not confirmed_deleted:

        return 0

    result = embeddings_collection.delete_many({

        "productId": {

            "$in": confirmed_deleted

        }

    })

    return result.deleted_count


# ==========================================
# MAIN SYNCHRONIZATION ENGINE
# ==========================================

def synchronize_products(dry_run=True):

    acquired = _sync_lock.acquire(
        blocking=False
    )

    if not acquired:

        return {

            "success": False,

            "skipped": True,

            "message":
                "Synchronization already running."

        }

    started = time.perf_counter()

    statistics = {

        "success": True,

        "dry_run": dry_run,

        "total_products": 0,

        "new_products": 0,

        "regenerated_embeddings": 0,

        "metadata_updates": 0,

        "unchanged_products": 0,

        "deleted_embeddings": 0,

        "failed_products": 0

    }

    try:

        # Read the current product catalog.

        products = list(

            products_collection.find(

                {},

                {

                    "name": 1,

                    "description": 1,

                    "category": 1,

                    "gender": 1,

                    "genders": 1,

                    "price": 1,

                    "stock": 1,

                    "image": 1,

                    "isFeatured": 1

                }

            )

        )

        statistics["total_products"] = len(
            products
        )

        product_ids = {

            str(product["_id"])

            for product in products

        }

        # Load existing indexed product information.

        existing_embeddings = {

            str(document["productId"]): document

            for document in embeddings_collection.find()

            if document.get("productId")

        }

        embedding_batch = []

        metadata_updates = []

        # ==================================
        # COMPARE EACH PRODUCT
        # ==================================

        for product in products:

            try:

                metadata = create_product_metadata(
                    product
                )

                product_id = metadata["productId"]

                existing = existing_embeddings.get(
                    product_id
                )

                if requires_new_embedding(
                    existing,
                    metadata
                ):

                    if existing:

                        statistics[
                            "regenerated_embeddings"
                        ] += 1

                    else:

                        statistics[
                            "new_products"
                        ] += 1

                    embedding_batch.append({

                        "product": product,

                        "metadata": metadata

                    })

                elif metadata_has_changed(
                    existing,
                    metadata
                ):

                    metadata_updates.append(
                        metadata
                    )

                    statistics[
                        "metadata_updates"
                    ] += 1

                else:

                    statistics[
                        "unchanged_products"
                    ] += 1

            except Exception as error:

                statistics["failed_products"] += 1

                print(

                    "Product synchronization error:",

                    str(product.get("_id")),

                    type(error).__name__

                )

        # ==================================
        # DRY RUN
        # ==================================

        if dry_run:

            statistics["deleted_embeddings"] = len(

                set(existing_embeddings.keys())

                - product_ids

            )

        # ==================================
        # APPLY DATABASE UPDATES
        # ==================================

        else:

            for start in range(
                0,
                len(embedding_batch),
                BATCH_SIZE
            ):

                batch = embedding_batch[

                    start:start + BATCH_SIZE

                ]

                process_embedding_batch(batch)

            for start in range(
                0,
                len(metadata_updates),
                BATCH_SIZE
            ):

                batch = metadata_updates[

                    start:start + BATCH_SIZE

                ]

                process_metadata_updates(batch)

            statistics["deleted_embeddings"] = (
                remove_deleted_embeddings(
                    product_ids
                )
            )

        if statistics["failed_products"] > 0:

            statistics["success"] = False

        statistics["duration_seconds"] = round(

            time.perf_counter() - started,

            3

        )

        return statistics

    except Exception as error:

        statistics["success"] = False

        statistics["error"] = str(error)

        statistics["duration_seconds"] = round(

            time.perf_counter() - started,

            3

        )

        return statistics

    finally:

        _sync_lock.release()


# ==========================================
# MANUAL SYNCHRONIZATION COMMAND
# ==========================================

if __name__ == "__main__":

    import argparse

    from pprint import pprint

    parser = argparse.ArgumentParser(

        description=(
            "Wardrobe product embedding "
            "synchronization"
        )

    )

    parser.add_argument(

        "--apply",

        action="store_true",

        help=(
            "Apply synchronization changes "
            "to the embedding collection."
        )

    )

    arguments = parser.parse_args()

    print("\n" + "=" * 60)

    print("WARDROBE PRODUCT SYNCHRONIZATION")

    print("=" * 60)

    if arguments.apply:

        print("Mode: APPLY CHANGES")

    else:

        print("Mode: DRY RUN — read only")

    result = synchronize_products(

        dry_run=not arguments.apply

    )

    print()

    pprint(result)

    print("\n" + "=" * 60)

    if result.get("success"):

        print("SYNCHRONIZATION CHECK COMPLETED")

    else:

        print("SYNCHRONIZATION REQUIRES ATTENTION")

    print("=" * 60)
