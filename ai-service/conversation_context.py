
import re

from decimal import Decimal

from query_parser import parse_query

from recommendation_ranker import (
    detect_requested_genders,
    excludes_shared_gender,
    requests_unisex
)


# ==========================================
# CONFIGURATION
# ==========================================

MAX_HISTORY_MESSAGES = 8
MAX_MESSAGE_LENGTH = 1000

MATERIALS = {
    "cotton",
    "linen",
    "silk",
    "wool",
    "polyester",
    "leather",
    "denim",
    "rayon",
    "viscose",
    "nylon",
    "satin",
    "velvet",
    "chiffon"
}

COLOURS = {
    "black",
    "white",
    "blue",
    "red",
    "green",
    "yellow",
    "pink",
    "purple",
    "brown",
    "grey",
    "gray",
    "beige",
    "navy",
    "olive",
    "orange",
    "cream",
    "maroon"
}

OCCASIONS = {
    "casual",
    "formal",
    "summer",
    "winter",
    "party",
    "office",
    "college",
    "sports",
    "festive",
    "wedding"
}


# ==========================================
# NORMALIZE TEXT
# ==========================================

def normalize_text(text):

    return " ".join(
        str(text or "")
        .lower()
        .replace("’", "'")
        .split()
    )


def contains_word(text, word):

    return bool(
        re.search(
            r"\b" + re.escape(word) + r"\b",
            text
        )
    )


def detect_keywords(text, vocabulary):

    return sorted(
        word
        for word in vocabulary
        if contains_word(text, word)
    )


# ==========================================
# SAFE HISTORY HANDLING
# ==========================================

def sanitize_history(history):

    if not isinstance(history, list):
        return []

    cleaned = []

    for message in history[-MAX_HISTORY_MESSAGES:]:

        if not isinstance(message, dict):
            continue

        role = message.get("role")

        if role not in {"user", "assistant"}:
            continue

        text = message.get(
            "text",
            message.get("content", "")
        )

        if not isinstance(text, str):
            continue

        text = text.strip()[:MAX_MESSAGE_LENGTH]

        if not text:
            continue

        cleaned.append({
            "role": role,
            "text": text
        })

    return cleaned


# ==========================================
# CONVERSATIONAL INTENT
# ==========================================

def is_small_talk(question):

    text = normalize_text(question).strip(" .!?")

    return text in {
        "hi",
        "hello",
        "hey",
        "thanks",
        "thank you",
        "thank you so much",
        "okay",
        "ok",
        "great",
        "nice",
        "cool"
    }


def is_outfit_intent(question):

    return bool(
        re.search(
            r"\b(outfit|outfits|ensemble|"
            r"complete look|full look)\b",
            normalize_text(question)
        )
    )


def is_cheaper_request(question):

    return bool(
        re.search(
            r"\b(cheaper|less expensive|"
            r"more affordable|lower budget|"
            r"lower price|something cheaper)\b",
            normalize_text(question)
        )
    )


def is_alternative_request(question):

    return bool(
        re.search(
            r"\b(another|different one|"
            r"other options|more options|"
            r"something else|show me more|"
            r"other ones)\b",
            normalize_text(question)
        )
    )


def is_follow_up(question):

    text = normalize_text(question)

    if is_cheaper_request(text):
        return True

    if is_alternative_request(text):
        return True

    return bool(
        re.search(
            r"^(what about|how about|"
            r"actually|instead|also|"
            r"can you add|add|make it|"
            r"increase|decrease|change|"
            r"only|without|with|"
            r"under|below|above|"
            r"between|for men|for women|"
            r"for kids|in black|in white)\b",
            text
        )
    )


def requests_reset(question):

    return bool(
        re.search(
            r"\b(start over|new search|"
            r"forget previous|reset preferences|"
            r"something completely different)\b",
            normalize_text(question)
        )
    )


# ==========================================
# EXTRACT SHOPPING PREFERENCES
# ==========================================

def extract_preferences(question):

    text = normalize_text(question)

    parsed = parse_query(text)

    genders = sorted(
        detect_requested_genders(text)
    )

    if not genders and parsed.get("gender"):

        genders = [parsed["gender"]]

    return {

        "gender": (
            genders[0]
            if len(genders) == 1
            else None
        ),

        "genders": genders,

        "category": parsed.get("category"),

        "min_price": parsed.get("min_price"),

        "max_price": parsed.get("max_price"),

        "materials": detect_keywords(
            text,
            MATERIALS
        ),

        "colours": detect_keywords(
            text,
            COLOURS
        ),

        "occasions": detect_keywords(
            text,
            OCCASIONS
        ),

        "outfit": is_outfit_intent(text),

        "strict_gender": excludes_shared_gender(
            text
        ),

        "unisex": requests_unisex(text),

        "include_shoes": bool(
            re.search(
                r"\b(shoes|sneakers|footwear)\b",
                text
            )
        ),

        "include_jacket": bool(
            re.search(
                r"\b(jacket|jackets|outerwear)\b",
                text
            )
        )

    }


# ==========================================
# FIND PREVIOUS SHOPPING REQUEST
# ==========================================

def find_previous_question(history):

    cleaned = sanitize_history(history)

    for message in reversed(cleaned):

        if message["role"] != "user":
            continue

        text = message["text"]

        if is_small_talk(text):
            continue

        if requests_reset(text):
            return None

        if is_follow_up(text):
            continue

        return text

    return None


# ==========================================
# BUDGET ADJUSTMENT
# ==========================================

def extract_budget_update(question):

    text = normalize_text(question)

    pattern = (
        r"\b(?:increase|decrease|change|"
        r"raise|reduce|set|make)\b"
        r".{0,40}?"
        r"(?:to|budget)\s*"
        r"(?:₹|rs\.?|inr)?\s*"
        r"([\d,]+(?:\.\d+)?)"
    )

    match = re.search(pattern, text)

    if not match:
        return None

    try:

        value = Decimal(
            match.group(1).replace(",", "")
        )

        if value.is_finite() and value >= 0:
            return float(value)

    except (ValueError, ArithmeticError):

        return None

    return None


def get_cheaper_budget(
    previous_products,
    previous_total=None
):

    # For a complete outfit, compare against
    # its verified combined price.

    if previous_total is not None:

        try:

            total = Decimal(str(previous_total))

            if total.is_finite() and total > 0:

                return float(
                    max(
                        Decimal("0"),
                        total - Decimal("0.01")
                    )
                )

        except (ValueError, ArithmeticError):

            pass

    # For individual alternatives, search below
    # the cheapest previously recommended item.

    prices = []

    for product in previous_products or []:

        try:

            price = Decimal(
                str(product["price"])
            )

            if price.is_finite() and price > 0:

                prices.append(price)

        except (
            ValueError,
            TypeError,
            KeyError,
            ArithmeticError
        ):

            continue

    if prices:

        return float(
            max(
                Decimal("0"),
                min(prices) - Decimal("0.01")
            )
        )

    return None


# ==========================================
# MERGE CONVERSATIONAL PREFERENCES
# ==========================================

def merge_preferences(previous, current, question):

    merged = dict(previous)

    text = normalize_text(question)

    # Explicitly supplied values replace old ones.

    for key in [
        "gender",
        "category",
        "min_price",
        "max_price"
    ]:

        if current.get(key) is not None:

            merged[key] = current[key]

    if current.get("genders"):

        merged["genders"] = current["genders"]

        merged["gender"] = current["gender"]

    for key in [
        "materials",
        "colours",
        "occasions"
    ]:

        if current.get(key):

            merged[key] = current[key]

    if current.get("outfit"):

        merged["outfit"] = True

    adding_component = bool(
        re.search(
            r"\b(add|include|pair|with|also)\b",
            text
        )
    )

    if current.get("category"):

        if adding_component and merged.get("outfit"):

            merged["category"] = None

        elif not current.get("outfit"):

            # Example:
            # "Actually, show jackets instead."

            merged["outfit"] = False

            merged["include_shoes"] = False

            merged["include_jacket"] = False

    if current.get("include_shoes"):

        merged["include_shoes"] = True

    if current.get("include_jacket"):

        merged["include_jacket"] = True

    if re.search(
        r"\b(without|no|remove)\s+"
        r"(shoes|sneakers|footwear)\b",
        text
    ):

        merged["include_shoes"] = False

    if re.search(
        r"\b(without|no|remove)\s+"
        r"(jacket|jackets|outerwear)\b",
        text
    ):

        merged["include_jacket"] = False

    if current.get("strict_gender"):

        merged["strict_gender"] = True

        merged["unisex"] = False

    elif current.get("unisex"):

        merged["unisex"] = True

        merged["strict_gender"] = False

    budget_update = extract_budget_update(question)

    if budget_update is not None:

        merged["max_price"] = budget_update

        merged["min_price"] = None

    if current.get("max_price") is not None:

        if current.get("min_price") is None:

            merged["min_price"] = None

    if re.search(
        r"\b(no budget|any budget|"
        r"no price limit|any price)\b",
        text
    ):

        merged["min_price"] = None

        merged["max_price"] = None

    if re.search(
        r"\b(any colour|any color)\b",
        text
    ):

        merged["colours"] = []

    if re.search(
        r"\b(any material|any fabric)\b",
        text
    ):

        merged["materials"] = []

    return merged


# ==========================================
# BUILD STANDALONE SEARCH QUERY
# ==========================================

def build_search_query(preferences):

    parts = ["Suggest"]

    parts.extend(
        preferences.get("occasions") or []
    )

    parts.extend(
        preferences.get("colours") or []
    )

    parts.extend(
        preferences.get("materials") or []
    )

    if preferences.get("outfit"):

        parts.append("outfit")

    elif preferences.get("category"):

        parts.append(
            preferences["category"]
        )

    else:

        parts.append("clothing")

    genders = preferences.get("genders") or []

    if genders:

        parts.append(
            "for " + " and ".join(genders)
        )

    if preferences.get("outfit"):

        if preferences.get("include_shoes"):

            parts.append("with shoes")

        if preferences.get("include_jacket"):

            parts.append("with a jacket")

    if preferences.get("strict_gender"):

        parts.append("no unisex")

    elif preferences.get("unisex"):

        parts.append("unisex")

    minimum = preferences.get("min_price")

    maximum = preferences.get("max_price")

    if minimum is not None and maximum is not None:

        parts.append(
            f"between {minimum:g} "
            f"and {maximum:g} rupees"
        )

    elif maximum is not None:

        parts.append(
            f"under {maximum:g} rupees"
        )

    elif minimum is not None:

        parts.append(
            f"above {minimum:g} rupees"
        )

    return " ".join(parts)


# ==========================================
# MAIN CONVERSATION RESOLVER
# ==========================================

def resolve_conversation(
    question,
    history=None,
    previous_products=None,
    previous_total=None
):

    question = str(question or "").strip()

    history = sanitize_history(history)

    current = extract_preferences(question)

    follow_up = is_follow_up(question)

    previous_question = find_previous_question(
        history
    )

    if requests_reset(question):

        return {
            "query": question,
            "preferences": current,
            "follow_up": False,
            "exclude_product_ids": [],
            "clarification": None
        }

    if is_small_talk(question):

        return {
            "query": question,
            "preferences": current,
            "follow_up": False,
            "exclude_product_ids": [],
            "clarification": None
        }

    if follow_up and not previous_question:

        return {
            "query": question,
            "preferences": current,
            "follow_up": True,
            "exclude_product_ids": [],
            "clarification": (
                "Could you tell me what type of "
                "clothing or outfit you're looking for?"
            )
        }

    if not follow_up:

        return {
            "query": question,
            "preferences": current,
            "follow_up": False,
            "exclude_product_ids": [],
            "clarification": None
        }

    # Rebuild preferences from the recent
    # sequence of user shopping messages.

    merged = None

    for message in history:

        if message["role"] != "user":
            continue

        old_question = message["text"]

        if is_small_talk(old_question):
            continue

        if requests_reset(old_question):

            merged = None
            continue

        extracted = extract_preferences(
            old_question
        )

        if merged is None:

            if not is_follow_up(old_question):

                merged = extracted

        elif is_follow_up(old_question):

            merged = merge_preferences(
                merged,
                extracted,
                old_question
            )

        else:

            merged = extracted

    if merged is None:

        merged = extract_preferences(
            previous_question
        )

    merged = merge_preferences(
        merged,
        current,
        question
    )

    if is_cheaper_request(question):

        cheaper_budget = get_cheaper_budget(
            previous_products,
            previous_total
        )

        if cheaper_budget is not None:

            existing_budget = merged.get(
                "max_price"
            )

            if existing_budget is not None:

                cheaper_budget = min(
                    cheaper_budget,
                    existing_budget
                )

            merged["max_price"] = cheaper_budget

            merged["min_price"] = None

        elif current.get("max_price") is None:

            return {
                "query": question,
                "preferences": merged,
                "follow_up": True,
                "exclude_product_ids": [],
                "clarification": (
                    "What lower budget would "
                    "you like me to work with?"
                )
            }

    exclude_ids = []

    if is_alternative_request(question):

        exclude_ids = list(dict.fromkeys(
            str(product["productId"])
            for product in previous_products or []
            if isinstance(product, dict)
            and product.get("productId")
        ))

    return {

        "query": build_search_query(merged),

        "preferences": merged,

        "follow_up": True,

        "exclude_product_ids": exclude_ids,

        "clarification": None

    }
