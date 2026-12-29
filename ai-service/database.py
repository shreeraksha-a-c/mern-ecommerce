
import os

from pathlib import Path
from dotenv import load_dotenv
from pymongo import MongoClient


# Load environment variables from project root
ROOT_ENV = Path(__file__).resolve().parent.parent / ".env"

load_dotenv(ROOT_ENV)

MONGO_URI = os.getenv("MONGO_URI")

if not MONGO_URI:
    raise RuntimeError("MONGO_URI is missing from root .env")


# Reuse one MongoDB client and connection pool
client = MongoClient(
    MONGO_URI,
    serverSelectionTimeoutMS=10000,
    connectTimeoutMS=10000,
    socketTimeoutMS=10000,
    maxPoolSize=20
)


# Database and collections
db = client["mern-ecommerce"]

products_collection = db["products"]

embeddings_collection = db["wardrobe_product_embeddings"]

VECTOR_INDEX_NAME = "wardrobe_product_vector_index"


def check_connection():

    client.admin.command("ping")

    print("MongoDB connected successfully")
    print("Database:", db.name)

    print(
        "Products:",
        products_collection.count_documents({})
    )

    print(
        "Wardrobe embeddings:",
        embeddings_collection.count_documents({})
    )


if __name__ == "__main__":
    check_connection()
