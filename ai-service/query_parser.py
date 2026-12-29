
import re


CATEGORY_KEYWORDS = {
    "dress": [
        "dress", "dresses", "maxi dress", "frock"
    ],
    "t-shirts": [
        "t-shirt", "t-shirts", "tee", "tees", "tshirt"
    ],
    "jeans": [
        "jeans", "denim pants"
    ],
    "jackets": [
        "jacket", "jackets", "puffer jacket"
    ],
    "shoes": [
        "shoe", "shoes", "sneakers", "footwear"
    ],
    "bags": [
        "bag", "bags", "backpack", "backpacks"
    ],
    "glasses": [
        "glasses", "sunglasses", "shades", "eyewear"
    ],
    "suits": [
        "suit", "suits", "pantsuit"
    ]
}


GENDER_KEYWORDS = {
    "women": [
        "women", "woman", "female", "ladies",
        "lady", "womens"
    ],
    "men": [
        "men", "man", "male", "mens", "gents"
    ],
    "kids": [
        "kids", "kid", "children", "child",
        "boys", "girls", "toddler"
    ]
}


def contains_keyword(text, keyword):

    return bool(
        re.search(
            r"\b" + re.escape(keyword) + r"\b",
            text
        )
    )


def parse_query(question):

    text = question.lower().strip()

    preferences = {
        "gender": None,
        "category": None,
        "min_price": None,
        "max_price": None,
        "in_stock": True
    }

    # Identify gender without matching "men" inside "women".
    matched_genders = [
        gender
        for gender, keywords in GENDER_KEYWORDS.items()
        if any(
            contains_keyword(text, keyword)
            for keyword in keywords
        )
    ]

    if len(matched_genders) == 1:
        preferences["gender"] = matched_genders[0]

    # Identify explicitly requested product category.
    matched_categories = [
        category
        for category, keywords in CATEGORY_KEYWORDS.items()
        if any(
            contains_keyword(text, keyword)
            for keyword in keywords
        )
    ]

    if len(matched_categories) == 1:
        preferences["category"] = matched_categories[0]

    # Avoid restrictive category filtering for full outfits.
    if re.search(r"\b(outfit|outfits|look|ensemble)\b", text):
        preferences["category"] = None

    # Normalize numbers such as 1,500.
    budget_text = re.sub(
        r"(?<=\d),(?=\d)",
        "",
        text
    )

    number = r"(\d+(?:\.\d+)?)"
    currency = r"(?:₹|rs\.?|inr)?\s*"

    # Detect a price range.
    price_range = re.search(
        r"\b(?:between|from)\s+"
        + currency + number
        + r"\s*(?:and|to|-)\s*"
        + currency + number,
        budget_text
    )

    if price_range:

        preferences["min_price"] = float(
            price_range.group(1)
        )

        preferences["max_price"] = float(
            price_range.group(2)
        )

    else:

        # Detect maximum budget.
        maximum = re.search(
            r"(?:under|below|within|up to|"
            r"less than|maximum|budget of|"
            r"not more than)\s*"
            + currency + number,
            budget_text
        )

        if maximum:
            preferences["max_price"] = float(
                maximum.group(1)
            )

        # Detect minimum budget.
        minimum = re.search(
            r"(?:above|over|at least|more than)\s*"
            + currency + number,
            budget_text
        )

        if minimum:
            preferences["min_price"] = float(
                minimum.group(1)
            )

    return preferences


if __name__ == "__main__":

    questions = [
        "Comfortable cotton dresses for women under 1500",
        "Casual outfits for men under Rs 2000",
        "Winter jackets for children below 1800",
        "Show me jeans between 500 and 1500",
        "Matching outfits for men and children"
    ]

    for question in questions:

        print("\nQuestion:", question)
        print("Preferences:", parse_query(question))
