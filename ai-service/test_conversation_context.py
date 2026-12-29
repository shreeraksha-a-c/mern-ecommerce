
from time import perf_counter
from pprint import pprint

from conversation_context import (
    resolve_conversation,
    sanitize_history
)


# ==========================================
# SAMPLE PREVIOUS CONVERSATION
# ==========================================

HISTORY = [

    {
        "role": "user",
        "text": (
            "Suggest a casual outfit "
            "for men under 2000 rupees."
        )
    },

    {
        "role": "assistant",
        "text": (
            "I recommend the Everyday Cotton Tee "
            "and Classic Denim Jeans. "
            "The total is ₹1,798."
        )
    }

]


PREVIOUS_PRODUCTS = [

    {
        "productId": "tee-001",
        "name": "Everyday Cotton Tee",
        "price": 499
    },

    {
        "productId": "jeans-001",
        "name": "Classic Denim Jeans",
        "price": 1299
    }

]


# ==========================================
# TEST HELPER
# ==========================================

def run_test(
    question,
    history=None,
    products=None,
    total=None
):

    print("\n" + "=" * 65)

    print("CUSTOMER QUESTION:", question)

    print("=" * 65)

    started = perf_counter()

    result = resolve_conversation(

        question=question,

        history=history,

        previous_products=products,

        previous_total=total

    )

    print("\nRESOLVED QUERY:")

    print(result["query"])

    print("\nPREFERENCES:")

    pprint(result["preferences"])

    print(
        "\nFollow-up:",
        result["follow_up"]
    )

    print(
        "Excluded products:",
        result["exclude_product_ids"]
    )

    print(
        "Clarification:",
        result["clarification"]
    )

    print(
        f"Processing time: "
        f"{(perf_counter() - started) * 1000:.3f} ms"
    )

    return result


# ==========================================
# RUN TESTS
# ==========================================

if __name__ == "__main__":

    # TEST 1: Cheaper outfit.

    cheaper = run_test(

        "Something cheaper?",

        HISTORY,

        PREVIOUS_PRODUCTS,

        1798

    )

    assert cheaper["follow_up"]

    assert cheaper["preferences"]["gender"] == "men"

    assert cheaper["preferences"]["outfit"]

    assert cheaper["preferences"]["max_price"] < 1798

    print("TEST 1: PASSED")


    # TEST 2: Increase budget.

    increased = run_test(

        "Increase my budget to 3000",

        HISTORY,

        PREVIOUS_PRODUCTS,

        1798

    )

    assert increased["preferences"]["max_price"] == 3000

    assert increased["preferences"]["gender"] == "men"

    assert increased["preferences"]["outfit"]

    print("TEST 2: PASSED")


    # TEST 3: Change product category.

    jackets = run_test(

        "Actually, show me jackets instead.",

        HISTORY

    )

    assert jackets["preferences"]["category"] == "jackets"

    assert jackets["preferences"]["gender"] == "men"

    assert jackets["preferences"]["max_price"] == 2000

    assert not jackets["preferences"]["outfit"]

    print("TEST 3: PASSED")


    # TEST 4: Add shoes to an outfit.

    shoes = run_test(

        "Can you add shoes?",

        HISTORY

    )

    assert shoes["preferences"]["outfit"]

    assert shoes["preferences"]["include_shoes"]

    assert shoes["preferences"]["category"] is None

    assert shoes["preferences"]["max_price"] == 2000

    print("TEST 4: PASSED")


    # TEST 5: Request another recommendation.

    another = run_test(

        "Show me another one",

        HISTORY,

        PREVIOUS_PRODUCTS

    )

    assert set(
        another["exclude_product_ids"]
    ) == {
        "tee-001",
        "jeans-001"
    }

    print("TEST 5: PASSED")


    # TEST 6: Change colour preference.

    colour = run_test(

        "What about black?",

        HISTORY

    )

    assert "black" in colour["preferences"]["colours"]

    assert colour["preferences"]["gender"] == "men"

    print("TEST 6: PASSED")


    # TEST 7: New unrelated shopping request.

    new_request = run_test(

        "Show winter jackets for children under 3000",

        HISTORY

    )

    assert not new_request["follow_up"]

    assert new_request["preferences"]["gender"] == "kids"

    assert new_request["preferences"]["category"] == "jackets"

    assert new_request["preferences"]["max_price"] == 3000

    print("TEST 7: PASSED")


    # TEST 8: Follow-up without previous context.

    missing_context = run_test(

        "Something cheaper?",

        []

    )

    assert missing_context["clarification"]

    print("TEST 8: PASSED")


    # TEST 9: Multi-turn preference retention.

    multi_turn_history = HISTORY + [

        {
            "role": "user",
            "text": "Increase my budget to 3000"
        },

        {
            "role": "assistant",
            "text": "Sure, I'll use your updated budget."
        }

    ]

    multi_turn = run_test(

        "Can you add shoes?",

        multi_turn_history

    )

    assert multi_turn["preferences"]["max_price"] == 3000

    assert multi_turn["preferences"]["include_shoes"]

    assert multi_turn["preferences"]["gender"] == "men"

    print("TEST 9: PASSED")


    # TEST 10: History size restriction.

    large_history = [

        {
            "role": "user",
            "text": f"Shopping message {index}"
        }

        for index in range(100)

    ]

    cleaned = sanitize_history(large_history)

    assert len(cleaned) <= 8

    print("\nTEST 10: PASSED")


    print("\n" + "=" * 65)

    print("ALL CONVERSATION CONTEXT TESTS PASSED")

    print("=" * 65)
