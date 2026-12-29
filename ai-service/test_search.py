
from time import perf_counter

from embeddings import create_embedding, warmup_model
from vector_store import semantic_search


# Load the model before measuring search performance.
warmup_model()


def test_search(question, gender=None, max_price=None):

    print("\n" + "=" * 60)
    print("Question:", question)
    print("Gender:", gender)
    print("Maximum price:", max_price)
    print("=" * 60)

    start = perf_counter()

    query_vector = create_embedding(question)

    embedding_time = perf_counter() - start

    search_start = perf_counter()

    products = semantic_search(
        query_vector=query_vector,
        gender=gender,
        max_price=max_price,
        in_stock=True,
        limit=5
    )

    search_time = perf_counter() - search_start

    print("Products found:", len(products))

    for index, product in enumerate(products, 1):

        print(f"\n{index}. {product['name']}")
        print(f"   Price: INR {product['price']}")
        print(f"   Gender: {product['genders']}")
        print(f"   Stock: {product['stock']}")
        print(f"   Score: {product['score']:.4f}")

    print(f"\nEmbedding time: {embedding_time:.3f}s")
    print(f"Database search time: {search_time:.3f}s")
    print(f"Total time: {perf_counter() - start:.3f}s")


test_search(
    "Comfortable cotton dresses for summer",
    gender="women",
    max_price=1500
)

test_search(
    "Casual comfortable clothes for men",
    gender="men",
    max_price=1500
)

test_search(
    "Warm winter clothing for children",
    gender="kids",
    max_price=2000
)
