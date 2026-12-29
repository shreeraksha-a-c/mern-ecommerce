
from time import perf_counter

from embeddings import (
    create_embedding,
    warmup_model
)

from vector_store import semantic_search

from query_parser import parse_query

from recommendation_ranker import (
    rank_products,
    detect_requested_genders,
    normalize_product_genders,
    CLOTHING_CATEGORIES
)


def test_recommendations(question):

    print("\n" + "=" * 65)

    print("QUESTION:", question)

    print("=" * 65)

    started = perf_counter()

    preferences = parse_query(question)

    print("Preferences:", preferences)

    print(
        "Requested genders:",
        detect_requested_genders(question)
    )

    query_vector = create_embedding(
        question
    )

    products = semantic_search(

        query_vector=query_vector,

        category=preferences.get("category"),

        gender=preferences.get("gender"),

        min_price=preferences.get("min_price"),

        max_price=preferences.get("max_price"),

        in_stock=True,

        limit=20

    )

    print(
        "\nOriginal candidates:",
        len(products)
    )

    ranked = rank_products(

        question=question,

        products=products,

        preferences=preferences

    )

    print(
        "Eligible ranked products:",
        len(ranked)
    )

    for index, product in enumerate(
        ranked,
        start=1
    ):

        print(
            f"\n{index}. {product['name']}"
        )

        print(
            "Price:",
            product["price"]
        )

        print(
            "Gender:",
            product["genderLabel"]
        )

        print(
            "Category:",
            product["category"]
        )

        print(
            "Semantic score:",
            round(
                product.get("score", 0),
                4
            )
        )

        print(
            "Ranking score:",
            round(
                product["rankingScore"],
                4
            )
        )

    # Verify gender eligibility.

    requested = detect_requested_genders(
        question
    )

    if preferences.get("gender"):

        requested = {
            preferences["gender"]
        }

    for product in ranked:

        if requested:

            assert requested.intersection(
                normalize_product_genders(product)
            ), "Incorrect gender recommendation!"

        assert product["stock"] > 0, (
            "Out-of-stock product detected!"
        )

        if preferences.get("max_price") is not None:

            assert (
                product["price"]
                <= preferences["max_price"]
            ), "Budget exceeded!"

    print(
        f"\nTotal processing time: "
        f"{perf_counter() - started:.3f}s"
    )

    print("Validation checks: PASSED")


# ==========================================
# DETERMINISTIC REGRESSION TEST
# ==========================================

def test_gender_policy():

    sample_products = [

        {
            "productId": "1",
            "name": "Men's Tee",
            "category": "t-shirts",
            "genders": ["men"],
            "price": 499,
            "stock": 10,
            "score": 0.70
        },

        {
            "productId": "2",
            "name": "Shared Graphic Tee",
            "category": "t-shirts",
            "genders": ["women", "men"],
            "price": 699,
            "stock": 10,
            "score": 0.70
        },

        {
            "productId": "3",
            "name": "Women's Tee",
            "category": "t-shirts",
            "genders": ["women"],
            "price": 599,
            "stock": 10,
            "score": 0.90
        },

        {
            "productId": "4",
            "name": "Kids Tee",
            "category": "t-shirts",
            "genders": ["kids"],
            "price": 349,
            "stock": 10,
            "score": 0.90
        },

        {
            "productId": "5",
            "name": "Unknown Gender Tee",
            "category": "t-shirts",
            "genders": [],
            "price": 399,
            "stock": 10,
            "score": 0.90
        },

        {
            "productId": "6",
            "name": "Men's Sunglasses",
            "category": "glasses",
            "genders": ["men"],
            "price": 799,
            "stock": 10,
            "score": 0.90
        }

    ]

    ranked = rank_products(

        "Show men wear below 1500",

        sample_products

    )

    ids = [
        item["productId"]
        for item in ranked
    ]

    assert ids == ["1", "2"], (
        f"Gender policy failed: {ids}"
    )

    assert all(
        item["category"] in CLOTHING_CATEGORIES
        for item in ranked
    )

    print("\nGender priority regression: PASSED")

    print("Women's products excluded: PASSED")

    print("Children's products excluded: PASSED")

    print("Missing gender excluded: PASSED")

    print("Unrequested accessories excluded: PASSED")


if __name__ == "__main__":

    test_gender_policy()

    warmup_model()

    questions = [

        "Show men wear below 1500",

        "Show women wear below 1500",

        "Comfortable T-shirts for men under 1000",

        "Show clothes for children under 1500",

        "Show clothing for men and children under 2000",

        "Suggest sunglasses for men under 1500"

    ]

    for question in questions:

        test_recommendations(question)

    print("\n" + "=" * 65)

    print("ALL RANKING TESTS COMPLETED")

    print("=" * 65)
