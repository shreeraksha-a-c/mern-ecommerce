
from time import perf_counter

from embeddings import create_embedding, warmup_model
from vector_store import semantic_search
from query_parser import parse_query
from gemini_service import is_outfit_request

from recommendation_ranker import (
    select_preferred_candidates,
    normalize_product_genders
)


def test_policy(question):

    print("\n" + "=" * 65)
    print("QUESTION:", question)
    print("=" * 65)

    started = perf_counter()

    preferences = parse_query(question)

    outfit_request = is_outfit_request(question)

    products = semantic_search(
        query_vector=create_embedding(question),
        category=preferences.get("category"),
        gender=preferences.get("gender"),
        min_price=(
            None if outfit_request
            else preferences.get("min_price")
        ),
        max_price=preferences.get("max_price"),
        in_stock=True,
        limit=20
    )

    selected = select_preferred_candidates(
        question=question,
        products=products,
        preferences=preferences,
        outfit_request=outfit_request
    )

    print("Retrieved candidates:", len(products))
    print("Preferred candidates:", len(selected))

    for item in selected:

        print(
            f"- {item['name']} "
            f"| INR {item['price']} "
            f"| {item['genderLabel']}"
        )

        assert item["stock"] > 0

        if preferences.get("max_price") is not None:

            assert (
                item["price"]
                <= preferences["max_price"]
            )

    print(
        f"Processing time: "
        f"{perf_counter() - started:.3f}s"
    )

    return selected


if __name__ == "__main__":

    warmup_model()

    men = test_policy(
        "Show men wear below 1500"
    )

    assert men, "Expected men's clothing candidates"

    assert all(
        normalize_product_genders(item) == {"men"}
        for item in men
    )

    women = test_policy(
        "Show women wear below 1500"
    )

    assert women, "Expected women's clothing candidates"

    assert all(
        normalize_product_genders(item) == {"women"}
        for item in women
    )

    tees = test_policy(
        "Show T-shirts for men under 1000"
    )

    assert tees, "Shared-gender tees should remain available"

    assert all(
        "men" in normalize_product_genders(item)
        for item in tees
    )

    outfit = test_policy(
        "Suggest a casual outfit for men under 2000"
    )

    assert any(
        item["category"] == "t-shirts"
        for item in outfit
    )

    strict = test_policy(
        "Show men's T-shirts under 1000, no unisex"
    )

    assert all(
        normalize_product_genders(item) == {"men"}
        for item in strict
    )

    test_policy(
        "Show clothes for men and children under 2000"
    )

    test_policy(
        "Show unisex T-shirts under 1000"
    )

    print("\n" + "=" * 65)
    print("ALL SELECTION POLICY TESTS PASSED")
    print("=" * 65)
