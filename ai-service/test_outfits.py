
from time import perf_counter

from embeddings import (
    create_embedding,
    warmup_model
)

from vector_store import semantic_search

from query_parser import parse_query

from outfit_engine import (
    build_outfits,
    generate_outfit_response,
    calculate_outfit_total,
    compatible_genders
)


# ==========================================
# WARM UP EMBEDDING MODEL
# ==========================================

warmup_model()


# ==========================================
# TEST OUTFIT ENGINE
# ==========================================

def test_outfit(question):

    print("\n" + "=" * 65)

    print("QUESTION:", question)

    print("=" * 65)

    started = perf_counter()

    preferences = parse_query(question)

    print("Preferences:", preferences)

    # Generate semantic query embedding.

    query_vector = create_embedding(
        question
    )

    # Retrieve a wider candidate pool for outfits.

    products = semantic_search(

        query_vector=query_vector,

        gender=preferences.get("gender"),

        max_price=preferences.get("max_price"),

        in_stock=True,

        limit=20

    )

    print(
        "Retrieved candidates:",
        len(products)
    )

    # Generate valid outfit combinations.

    outfits = build_outfits(
        question,
        products
    )

    print(
        "Valid outfit combinations:",
        len(outfits)
    )

    for index, outfit in enumerate(
        outfits,
        start=1
    ):

        print(f"\nOUTFIT {index}")

        for item in outfit["products"]:

            print(
                f"- {item['name']} "
                f"| INR {item['price']}"
            )

        print(
            "Combined price:",
            outfit["total_price"]
        )

        print(
            "Relevance score:",
            round(outfit["score"], 4)
        )

        budget = preferences.get("max_price")

        # Verify combined outfit budget.

        if budget is not None:

            assert outfit["total_price"] <= budget, (
                "Outfit exceeds customer budget!"
            )

        # Verify all products are available.

        assert all(
            item["stock"] > 0
            for item in outfit["products"]
        ), "Out-of-stock product detected!"

        # Verify compatible gender groups.

        assert compatible_genders(
            outfit["products"],
            preferences.get("gender")
        ), "Incompatible gender combination!"

        # Verify no duplicate products.

        assert len(
            set(outfit["product_ids"])
        ) == len(
            outfit["product_ids"]
        ), "Duplicate product detected!"

        # Verify exact combined price.

        calculated_total = calculate_outfit_total(
            outfit["products"]
        )

        assert float(calculated_total) == outfit["total_price"], (
            "Incorrect outfit total!"
        )

    # Generate final customer-facing answer.

    response = generate_outfit_response(
        question,
        products
    )

    assert response is not None, (
        "Outfit request was not recognized!"
    )

    print("\nCUSTOMER ANSWER:")

    print(response["answer"])

    print(
        "\nRecommendation type:",
        response["recommendation_type"]
    )

    print(
        "Selected products:",
        len(response["product_ids"])
    )

    print(
        "Verified outfit total:",
        response.get("total_price")
    )

    print(
        f"Total processing time: "
        f"{perf_counter() - started:.3f}s"
    )

    print("Validation checks: PASSED")


# ==========================================
# TEST QUESTIONS
# ==========================================

questions = [

    "Suggest a casual outfit for men under 1500 rupees.",

    "Suggest a casual outfit for men under 2000 rupees.",

    "Suggest a summer outfit for women under 2000 rupees.",

    "Suggest a winter outfit for children under 3000 rupees.",

    "Suggest an outfit for men with shoes under 4000 rupees."

]


# ==========================================
# RUN ALL TESTS
# ==========================================

if __name__ == "__main__":

    for question in questions:

        test_outfit(question)

    print("\n" + "=" * 65)

    print("ALL OUTFIT ENGINE TESTS COMPLETED")

    print("=" * 65)
