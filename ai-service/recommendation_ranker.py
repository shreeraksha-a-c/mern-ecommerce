
import re
import math

from query_parser import parse_query


GENDER_PRIORITY_BOOST = 0.12
SHARED_GENDER_BOOST = 0.02
CATEGORY_PRIORITY_BOOST = 0.10

CLOTHING_CATEGORIES = {
    "dress",
    "t-shirts",
    "jeans",
    "jackets",
    "suits"
}

GENDER_ALIASES = {
    "men": "men",
    "man": "men",
    "male": "men",
    "mens": "men",
    "menswear": "men",
    "gents": "men",
    "women": "women",
    "woman": "women",
    "female": "women",
    "womens": "women",
    "womenswear": "women",
    "ladies": "women",
    "kids": "kids",
    "kid": "kids",
    "kidswear": "kids",
    "children": "kids",
    "child": "kids",
    "boys": "kids",
    "girls": "kids",
    "toddler": "kids"
}


# ==========================================
# NORMALIZATION
# ==========================================

def normalize_product_genders(product):

    genders = (
        product.get("genders")
        or product.get("gender")
        or []
    )

    if isinstance(genders, str):
        genders = [genders]

    normalized = set()

    for gender in genders:

        value = str(gender).strip().lower()

        if value == "unisex":
            normalized.update({"men", "women"})

        elif value in GENDER_ALIASES:
            normalized.add(GENDER_ALIASES[value])

    return normalized


def detect_requested_genders(question):

    text = question.lower().replace("’", "'")

    requested = set()

    for keyword, gender in GENDER_ALIASES.items():

        if re.search(
            r"\b" + re.escape(keyword) + r"\b",
            text
        ):
            requested.add(gender)

    return requested


def is_clothing_request(question):

    return bool(
        re.search(
            r"\b(wear|clothes|clothing|garments|"
            r"apparel|dresswear|menswear|"
            r"womenswear|kidswear)\b",
            question.lower()
        )
    )


def explicitly_requests_accessories(question):

    return bool(
        re.search(
            r"\b(shoe|shoes|sneakers|footwear|"
            r"bag|bags|backpack|backpacks|"
            r"glasses|sunglasses|accessories)\b",
            question.lower()
        )
    )


def excludes_shared_gender(question):

    return bool(
        re.search(
            r"\b(no unisex|not unisex|"
            r"exclude unisex|without unisex|"
            r"men only|women only|kids only|"
            r"only for men|only for women|"
            r"only for kids)\b",
            question.lower()
        )
    )


def requests_unisex(question):

    return (
        not excludes_shared_gender(question)
        and bool(
            re.search(
                r"\bunisex\b",
                question.lower()
            )
        )
    )


# ==========================================
# PRODUCT LABELS
# ==========================================

def get_gender_label(product):

    genders = normalize_product_genders(product)

    if genders == {"men"}:
        return "Men"

    if genders == {"women"}:
        return "Women"

    if genders == {"kids"}:
        return "Kids"

    if genders == {"men", "women"}:
        return "Men and women"

    if genders:
        return ", ".join(
            gender.capitalize()
            for gender in sorted(genders)
        )

    return "Not specified"


# ==========================================
# ELIGIBILITY VALIDATION
# ==========================================

def is_eligible_product(
    product,
    requested_genders,
    preferences,
    clothing_only=False
):

    if not product.get("productId"):
        return False

    if not product.get("name"):
        return False

    try:

        price = float(product["price"])

        stock = int(product.get("stock") or 0)

    except (ValueError, TypeError, KeyError):

        return False

    if stock <= 0:
        return False

    if not math.isfinite(price) or price < 0:
        return False

    product_genders = normalize_product_genders(
        product
    )

    if requested_genders:

        if not requested_genders.intersection(
            product_genders
        ):
            return False

    category = str(
        product.get("category") or ""
    ).strip().lower()

    requested_category = preferences.get("category")

    if (
        requested_category
        and category != requested_category
    ):
        return False

    if (
        clothing_only
        and category not in CLOTHING_CATEGORIES
    ):
        return False

    min_price = preferences.get("min_price")
    max_price = preferences.get("max_price")

    if min_price is not None and price < min_price:
        return False

    if max_price is not None and price > max_price:
        return False

    return True


# ==========================================
# RANKING SCORE
# ==========================================

def calculate_ranking_score(
    product,
    requested_genders,
    preferences
):

    score = float(product.get("score") or 0)

    if not math.isfinite(score):
        score = 0

    product_genders = normalize_product_genders(
        product
    )

    if requested_genders:

        if (
            len(requested_genders) == 1
            and product_genders == requested_genders
        ):

            score += GENDER_PRIORITY_BOOST

        elif requested_genders.intersection(
            product_genders
        ):

            score += SHARED_GENDER_BOOST

    requested_category = preferences.get("category")

    if (
        requested_category
        and product.get("category") == requested_category
    ):

        score += CATEGORY_PRIORITY_BOOST

    return score


# ==========================================
# RANK AVAILABLE PRODUCTS
# ==========================================

def rank_products(
    question,
    products,
    preferences=None,
    outfit_request=False
):

    preferences = dict(
        preferences
        if preferences is not None
        else parse_query(question)
    )

    requested_genders = detect_requested_genders(
        question
    )

    explicit_gender = preferences.get("gender")

    if explicit_gender:
        requested_genders = {explicit_gender}

    if outfit_request:
        preferences["min_price"] = None

    clothing_only = (
        is_clothing_request(question)
        and not explicitly_requests_accessories(question)
        and not outfit_request
    )

    strict_gender = excludes_shared_gender(question)

    unisex_requested = requests_unisex(question)

    ranked_products = []

    seen_ids = set()

    for product in products:

        if not is_eligible_product(
            product,
            requested_genders,
            preferences,
            clothing_only
        ):
            continue

        product_genders = normalize_product_genders(
            product
        )

        if strict_gender:

            if len(product_genders) != 1:
                continue

        if unisex_requested:

            if not {"men", "women"}.issubset(
                product_genders
            ):
                continue

        product_id = str(product["productId"])

        if product_id in seen_ids:
            continue

        seen_ids.add(product_id)

        ranked_product = dict(product)

        ranked_product["genders"] = sorted(
            product_genders
        )

        ranked_product["genderLabel"] = (
            get_gender_label(product)
        )

        ranked_product["rankingScore"] = (
            calculate_ranking_score(
                product,
                requested_genders,
                preferences
            )
        )

        ranked_products.append(ranked_product)

    ranked_products.sort(
        key=lambda product: (
            -product["rankingScore"],
            float(product["price"]),
            str(product["productId"])
        )
    )

    return ranked_products


# ==========================================
# FINAL CANDIDATE SELECTION POLICY
# ==========================================

def select_preferred_candidates(
    question,
    products,
    preferences=None,
    outfit_request=False
):

    preferences = dict(
        preferences
        if preferences is not None
        else parse_query(question)
    )

    ranked = rank_products(
        question=question,
        products=products,
        preferences=preferences,
        outfit_request=outfit_request
    )

    requested_genders = detect_requested_genders(
        question
    )

    if preferences.get("gender"):

        requested_genders = {
            preferences["gender"]
        }

    # Preserve compatible garments for outfits.

    if outfit_request:
        return ranked

    # Do not restrict multiple-gender requests.

    if len(requested_genders) != 1:
        return ranked

    # Respect explicit unisex requests.

    if requests_unisex(question):
        return ranked

    # Keep shared-gender options for specific
    # category searches, such as men's T-shirts.

    if preferences.get("category"):
        return ranked

    # Only apply the stricter preference to
    # broad clothing requests.

    if not is_clothing_request(question):
        return ranked

    exact_matches = [

        product

        for product in ranked

        if normalize_product_genders(product)
        == requested_genders

    ]

    # Prefer exclusively matching clothing.
    # Do not force additional products.

    if exact_matches:
        return exact_matches

    # Shared-gender products remain available
    # when no exclusively matching products exist.

    return ranked
