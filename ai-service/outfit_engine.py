
import re

from decimal import Decimal
from itertools import product as combine

from query_parser import parse_query

from gemini_service import (
    filter_available_products,
    format_price,
    is_outfit_request
)


# ==========================================
# CONFIGURATION
# ==========================================

MAX_PRODUCTS_PER_GROUP = 15
MAX_OUTFIT_OPTIONS = 5


# ==========================================
# GARMENT CLASSIFICATION
# ==========================================

def get_garment_type(item):

    category = str(
        item.get("category", "")
    ).strip().lower()

    name = str(
        item.get("name", "")
    ).lower()

    if category == "dress":
        return "one_piece"

    if category == "suits":
        return "suit"

    if category == "t-shirts":
        return "top"

    if category == "jeans":
        return "bottom"

    if category == "jackets":
        return "outerwear"

    if category == "shoes":
        return "footwear"

    if category in {"bags", "glasses"}:
        return "accessory"

    if re.search(
        r"\b(shirt|blouse|tee|top|polo)\b",
        name
    ):
        return "top"

    if re.search(
        r"\b(trousers|pants|skirt|shorts|jeans)\b",
        name
    ):
        return "bottom"

    return "other"


# ==========================================
# EXACT PRICE CALCULATION
# ==========================================

def calculate_outfit_total(items):

    return sum(
        (
            Decimal(str(item["price"]))
            for item in items
        ),
        Decimal("0")
    )


# ==========================================
# GENDER COMPATIBILITY
# ==========================================

def get_genders(item):

    genders = item.get("genders") or []

    if isinstance(genders, str):
        genders = [genders]

    return {
        str(gender).strip().lower()
        for gender in genders
    }


def compatible_genders(items, requested_gender=None):

    gender_sets = [
        get_genders(item)
        for item in items
    ]

    if not gender_sets:
        return False

    common_genders = set.intersection(
        *gender_sets
    )

    if requested_gender:
        return requested_gender in common_genders

    return bool(common_genders)


# ==========================================
# OCCASION MATCHING
# ==========================================

OCCASION_KEYWORDS = {

    "casual": [
        "casual", "everyday", "relaxed",
        "comfortable", "weekend"
    ],

    "formal": [
        "formal", "office", "business",
        "tailored", "professional"
    ],

    "summer": [
        "summer", "cotton", "linen",
        "lightweight", "breathable"
    ],

    "winter": [
        "winter", "warm", "wool",
        "puffer", "fleece", "thermal"
    ],

    "party": [
        "party", "evening", "festive",
        "occasion", "elegant"
    ],

    "sports": [
        "sports", "gym", "athletic",
        "activewear", "training"
    ]

}


def detect_occasion(question):

    text = question.lower()

    for occasion, keywords in OCCASION_KEYWORDS.items():

        if any(
            re.search(
                r"\b" + re.escape(keyword) + r"\b",
                text
            )
            for keyword in keywords
        ):
            return occasion

    return None


def occasion_score(item, occasion):

    if not occasion:
        return 0.0

    text = (
        str(item.get("name", "")) + " " +
        str(item.get("description", ""))
    ).lower()

    keywords = OCCASION_KEYWORDS.get(
        occasion,
        []
    )

    matches = sum(
        1
        for keyword in keywords
        if re.search(
            r"\b" + re.escape(keyword) + r"\b",
            text
        )
    )

    return min(matches * 0.03, 0.12)


# ==========================================
# OUTFIT RANKING
# ==========================================

def rank_outfit(items, question):

    occasion = detect_occasion(question)

    semantic_score = sum(
        float(item.get("score") or 0)
        for item in items
    ) / len(items)

    style_score = sum(
        occasion_score(item, occasion)
        for item in items
    ) / len(items)

    return semantic_score + style_score


# ==========================================
# BUILD COMPATIBLE OUTFITS
# ==========================================

def build_outfits(question, products):

    preferences = parse_query(question)

    gender = preferences.get("gender")

    max_price = preferences.get("max_price")
    min_price = preferences.get("min_price")

    budget = (
        Decimal(str(max_price))
        if max_price is not None
        else None
    )

    minimum = (
        Decimal(str(min_price))
        if min_price is not None
        else None
    )

    # A minimum outfit budget applies to the
    # complete combination, not each garment.

    component_question = re.sub(
        r"\b(?:between|from)\s*"
        r"(?:₹|rs\.?|inr)?\s*[\d,.]+\s*"
        r"(?:and|to|-)\s*"
        r"(?:₹|rs\.?|inr)?\s*[\d,.]+",
        "",
        question,
        flags=re.IGNORECASE
    )

    component_question = re.sub(
        r"\b(?:above|over|at least|more than)\s*"
        r"(?:₹|rs\.?|inr)?\s*[\d,.]+",
        "",
        component_question,
        flags=re.IGNORECASE
    )

    available = filter_available_products(
        component_question,
        products
    )

    groups = {
        "top": [],
        "bottom": [],
        "outerwear": [],
        "one_piece": [],
        "suit": [],
        "footwear": [],
        "accessory": [],
        "other": []
    }

    for item in available:

        garment_type = get_garment_type(item)

        groups[garment_type].append(item)

    # Limit candidate groups to control processing time.

    for group in groups:

        groups[group].sort(
            key=lambda item: (
                float(item.get("score") or 0),
                -float(item["price"])
            ),
            reverse=True
        )

        groups[group] = groups[group][
            :MAX_PRODUCTS_PER_GROUP
        ]

    outfits = []
    seen = set()

    occasion = detect_occasion(question)

    wants_footwear = bool(
        re.search(
            r"\b(shoes|sneakers|footwear)\b",
            question.lower()
        )
    )

    wants_accessory = bool(
        re.search(
            r"\b(bag|bags|glasses|sunglasses|"
            r"accessories)\b",
            question.lower()
        )
    )

    wants_outerwear = (
        occasion == "winter"
        or bool(
            re.search(
                r"\b(jacket|jackets|outerwear)\b",
                question.lower()
            )
        )
    )

    # ======================================
    # VALIDATE EACH OUTFIT
    # ======================================

    def add_outfit(items):

        if not items or len(items) > 5:
            return

        ids = [
            str(item["productId"])
            for item in items
        ]

        if len(set(ids)) != len(ids):
            return

        outfit_key = tuple(sorted(ids))

        if outfit_key in seen:
            return

        if not compatible_genders(items, gender):
            return

        total = calculate_outfit_total(items)

        if budget is not None and total > budget:
            return

        if minimum is not None and total < minimum:
            return

        types = {
            get_garment_type(item)
            for item in items
        }

        if wants_footwear and "footwear" not in types:
            return

        if wants_accessory and "accessory" not in types:
            return

        if wants_outerwear and "outerwear" not in types:
            return

        seen.add(outfit_key)

        outfits.append({

            "products": items,

            "product_ids": ids,

            "total_price": float(total),

            "score": rank_outfit(
                items,
                question
            )

        })

    # ======================================
    # BASE OUTFIT COMBINATIONS
    # ======================================

    base_outfits = []

    # A dress can form the base of an outfit.

    for dress in groups["one_piece"]:

        base_outfits.append([dress])

    # Only described suit sets are considered
    # complete base outfits.

    for suit in groups["suit"]:

        text = (
            str(suit.get("name", "")) + " " +
            str(suit.get("description", ""))
        ).lower()

        if re.search(
            r"\b(set|pantsuit|two.piece|"
            r"three.piece)\b",
            text
        ):

            base_outfits.append([suit])

    # Combine one top with one bottom.

    for top, bottom in combine(
        groups["top"],
        groups["bottom"]
    ):

        base_outfits.append([
            top,
            bottom
        ])

    # ======================================
    # ADD REQUESTED OUTFIT COMPONENTS
    # ======================================

    outerwear_options = (
        groups["outerwear"]
        if wants_outerwear
        else [None]
    )

    footwear_options = (
        groups["footwear"]
        if wants_footwear
        else [None]
    )

    accessory_options = (
        groups["accessory"]
        if wants_accessory
        else [None]
    )

    for base in base_outfits:

        for jacket, shoes, accessory in combine(
            outerwear_options,
            footwear_options,
            accessory_options
        ):

            items = list(base)

            for extra in [
                jacket,
                shoes,
                accessory
            ]:

                if extra is not None:
                    items.append(extra)

            add_outfit(items)

    # Rank by relevance first.
    # Lower price breaks equal-score ties.

    outfits.sort(
        key=lambda outfit: (
            -outfit["score"],
            outfit["total_price"]
        )
    )

    return outfits[:MAX_OUTFIT_OPTIONS]


# ==========================================
# GENERATE VERIFIED OUTFIT RESPONSE
# ==========================================

def generate_outfit_response(question, products):

    if not is_outfit_request(question):
        return None

    outfits = build_outfits(
        question,
        products
    )

    preferences = parse_query(question)

    budget = preferences.get("max_price")

    # ======================================
    # NO AFFORDABLE COMPLETE OUTFIT
    # ======================================

    if not outfits:

        available = filter_available_products(
            question,
            products
        )[:3]

        if not available:

            return {
                "answer": (
                    "I couldn't find a suitable outfit "
                    "among the available products. "
                    "Would you like to explore another "
                    "style or adjust your budget?"
                ),

                "product_ids": [],

                "fallback": False,

                "recommendation_type": "clarification",

                "total_price": None
            }

        names = [
            f"{item['name']} — "
            f"{format_price(item['price'])}"
            for item in available
        ]

        budget_text = (
            f" within {format_price(budget)}"
            if budget is not None
            else ""
        )

        return {

            "answer": (
                "I couldn't put together a suitable "
                f"complete outfit{budget_text} "
                "from the current matching products. "
                "However, you can explore these "
                "individual pieces:\n\n"
                + "\n".join(names)
                + "\n\nThese are individual options, "
                "not a combined outfit."
            ),

            "product_ids": [
                str(item["productId"])
                for item in available
            ],

            "fallback": False,

            "recommendation_type": "alternatives",

            "total_price": None

        }

    # ======================================
    # BEST AFFORDABLE OUTFIT
    # ======================================

    best = outfits[0]

    names = [
        f"{item['name']} — "
        f"{format_price(item['price'])}"
        for item in best["products"]
    ]

    answer = (
        "Here's an outfit combination you can "
        "explore from our current collection:\n\n"
        + "\n".join(names)
        + "\n\nTotal: "
        + format_price(best["total_price"])
    )

    if budget is not None:

        remaining = (
            Decimal(str(budget))
            - Decimal(str(best["total_price"]))
        )

        answer += (
            "\nThis fits your budget, leaving "
            + format_price(remaining)
            + " remaining."
        )

    return {

        "answer": answer,

        "product_ids": best["product_ids"],

        "fallback": False,

        "recommendation_type": "outfit",

        "total_price": best["total_price"]

    }
