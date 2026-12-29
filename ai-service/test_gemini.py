
from time import perf_counter

from embeddings import create_embedding, warmup_model
from vector_store import semantic_search
from query_parser import parse_query
from gemini_service import generate_shopping_answer


warmup_model()


def test_recommendation(question):

    print("\n" + "=" * 60)
    print("QUESTION:", question)
    print("=" * 60)

    started = perf_counter()

    preferences = parse_query(question)

    print("Preferences:", preferences)

    query_vector = create_embedding(question)

    products = semantic_search(
        query_vector=query_vector,
        category=preferences["category"],
        gender=preferences["gender"],
        min_price=preferences["min_price"],
        max_price=preferences["max_price"],
        in_stock=True,
        limit=10
    )

    print("\nRetrieved candidates:", len(products))

    recommendation = generate_shopping_answer(
        question,
        products
    )

    print("\nAI ANSWER:")
    print(recommendation["answer"])

    selected_ids = set(
        recommendation["product_ids"]
    )

    selected_products = [
        p for p in products
        if str(p["productId"]) in selected_ids
    ]

    print("\nRECOMMENDED PRODUCT CARDS:")

    for product in selected_products:

        print(
            f"- {product['name']} "
            f"| INR {product['price']}"
        )

    print("\nSelected products:", len(selected_products))
    print("Fallback:", recommendation["fallback"])

    print(
        f"Total response time: "
        f"{perf_counter() - started:.3f}s"
    )


test_recommendation(
    "Suggest comfortable cotton dresses for women under 1500 rupees."
)

test_recommendation(
    "Suggest a casual outfit for men under 1500 rupees."
)

test_recommendation(
    "Suggest warm winter jackets for children under 2000 rupees."
)
