
import asyncio
import time
import math

from decimal import Decimal
from contextlib import asynccontextmanager
from typing import Optional

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from database import client

from sync_worker import (
    start_product_sync,
    stop_product_sync,
    get_sync_status
)
from embeddings import create_embedding, warmup_model
from vector_store import semantic_search
from query_parser import parse_query

from gemini_service import (
    generate_shopping_answer,
    fallback_response,
    is_outfit_request
)

from outfit_engine import generate_outfit_response, build_outfits
from conversation_context import resolve_conversation, is_small_talk, requests_reset, build_search_query

from recommendation_ranker import (
    select_preferred_candidates,
    detect_requested_genders
)

from response_cache import (
    create_cache_key,
    get_cached_response,
    save_cached_response
)


# ==========================================
# CONFIGURATION
# ==========================================

VERSION = "2.4.0"

MAX_CANDIDATES = 20
MAX_RECOMMENDATIONS = 5

AI_RESPONSE_TIMEOUT = 8
MAX_CONCURRENT_AI_REQUESTS = 4

ai_semaphore = asyncio.Semaphore(
    MAX_CONCURRENT_AI_REQUESTS
)

_background_tasks = set()


# ==========================================
# APPLICATION STARTUP
# ==========================================

@asynccontextmanager
async def lifespan(app: FastAPI):

    print("Starting Wardrobe's AI Service...")

    started = time.perf_counter()

    await asyncio.to_thread(
        client.admin.command,
        "ping"
    )

    print("MongoDB connection verified.")

    await asyncio.to_thread(warmup_model)

    print("Semantic product search ready.")
    print("Gender-aware recommendation engine ready.")
    print("Local outfit engine ready.")
    print("Gemini shopping assistant ready.")
    print("Response cache ready.")

    print(
        f"Wardrobe's AI ready in "
        f"{time.perf_counter() - started:.3f}s"
    )

    # Start automatic product synchronization.
    await start_product_sync()

    try:

        yield

    finally:

        await stop_product_sync()

        print("Wardrobe's AI Service shutting down.")


app = FastAPI(
    title="Wardrobe's AI Service",
    description=(
        "Hybrid RAG shopping assistant with "
        "gender-aware recommendations and "
        "intelligent outfit construction"
    ),
    version=VERSION,
    lifespan=lifespan
)


# ==========================================
# REQUEST MODELS
# ==========================================

class ChatRequest(BaseModel):

    question: str = Field(
        min_length=1,
        max_length=1000
    )


class ProductSearchRequest(BaseModel):

    query: Optional[str] = Field(
        default=None,
        max_length=1000
    )

    category: Optional[str] = None

    gender: Optional[str] = None

    min_price: Optional[float] = Field(
        default=None,
        ge=0,
        allow_inf_nan=False
    )

    max_price: Optional[float] = Field(
        default=None,
        ge=0,
        allow_inf_nan=False
    )

    in_stock: bool = True
    history: list[dict] = Field(default_factory=list, max_length=8)
    previous_products: list[dict] = Field(default_factory=list, max_length=5)
    previous_total: Optional[float] = Field(default=None, ge=0, allow_inf_nan=False)
    context: dict = Field(default_factory=dict)
    private_session: bool = False


# ==========================================
# COMMON RESPONSE UTILITIES
# ==========================================

def elapsed_ms(started):

    return round(
        (time.perf_counter() - started) * 1000,
        2
    )


def error_response(message, status_code=400):

    return JSONResponse(
        status_code=status_code,
        content={
            "success": False,
            "message": message,
            "products": []
        }
    )


def create_response(
    answer,
    products,
    preferences,
    started,
    timings=None,
    engine="local",
    fallback=False,
    recommendation_type="clarification",
    total_price=None,
    cache_hit=False,
    rag_enabled=True
):

    return {
        "success": True,
        "assistant": "Wardrobe's AI Stylist",
        "answer": answer,
        "products": products,
        "count": len(products),
        "preferences": preferences,
        "fallback": fallback,
        "recommendation_type": recommendation_type,
        "total_price": total_price,
        "engine": engine,
        "rag_enabled": rag_enabled,
        "cache_hit": cache_hit,
        "timings": {
            **(timings or {}),
            "total_ms": elapsed_ms(started)
        }
    }


# ==========================================
# SHOPPING PREFERENCES
# ==========================================

def resolve_preferences(request):

    preferences = parse_query(
        request.query or ""
    )

    requested_genders = detect_requested_genders(
        request.query or ""
    )

    # Support menswear, womenswear and other
    # gender aliases recognized by the ranker.

    if len(requested_genders) == 1:

        preferences["gender"] = next(
            iter(requested_genders)
        )

    elif len(requested_genders) > 1:

        preferences["gender"] = None

    if request.category is not None:

        preferences["category"] = (
            request.category.strip().lower()
            or None
        )

    if request.gender is not None:

        preferences["gender"] = (
            request.gender.strip().lower()
            or None
        )

    if request.min_price is not None:

        preferences["min_price"] = request.min_price

    if request.max_price is not None:

        preferences["max_price"] = request.max_price

    preferences["in_stock"] = request.in_stock

    return preferences


def validate_preferences(preferences):

    min_price = preferences.get("min_price")
    max_price = preferences.get("max_price")

    for price in [min_price, max_price]:

        if price is not None:

            if not math.isfinite(price) or price < 0:

                raise ValueError("Invalid budget.")

    if (
        min_price is not None
        and max_price is not None
        and min_price > max_price
    ):

        raise ValueError(
            "Minimum price cannot exceed maximum price."
        )

    valid_genders = {
        "women",
        "men",
        "kids"
    }

    gender = preferences.get("gender")

    if gender and gender not in valid_genders:

        raise ValueError(
            "Invalid gender filter."
        )

    valid_categories = {
        "bags",
        "dress",
        "glasses",
        "jackets",
        "jeans",
        "shoes",
        "suits",
        "t-shirts"
    }

    category = preferences.get("category")

    if category and category not in valid_categories:

        raise ValueError(
            "Invalid product category."
        )


# ==========================================
# SEMANTIC RETRIEVAL
# ==========================================

async def retrieve_candidates(
    question,
    preferences,
    limit=MAX_CANDIDATES,
    outfit_request=False
):

    embedding_started = time.perf_counter()

    query_vector = await asyncio.to_thread(
        create_embedding,
        question
    )

    embedding_time = elapsed_ms(
        embedding_started
    )

    search_started = time.perf_counter()

    min_price = (
        None
        if outfit_request
        else preferences.get("min_price")
    )

    products = await asyncio.to_thread(
        semantic_search,
        query_vector=query_vector,
        category=None if outfit_request else preferences.get("category"),
        gender=preferences.get("gender"),
        min_price=min_price,
        max_price=preferences.get("max_price"),
        in_stock=preferences.get("in_stock", True),
        limit=limit
    )

    return products, {
        "embedding_ms": embedding_time,
        "retrieval_ms": elapsed_ms(search_started)
    }


# ==========================================
# GENDER-AWARE CANDIDATE SELECTION
# ==========================================

def prepare_candidates(
    question,
    products,
    preferences,
    outfit_request=False
):

    selected = select_preferred_candidates(
        question=question,
        products=products,
        preferences=preferences,
        outfit_request=outfit_request
    )

    print("Retrieved candidates:", len(products))
    print("Preferred candidates:", len(selected))

    for product in selected:

        print(
            "Eligible:",
            product.get("name"),
            "|",
            product.get("genderLabel")
        )

    return selected


# ==========================================
# CONTROLLED GEMINI EXECUTION
# ==========================================

async def run_gemini(question, products):

    async with ai_semaphore:

        return await asyncio.to_thread(
            generate_shopping_answer,
            question,
            products
        )


def finish_background_task(task):

    _background_tasks.discard(task)

    if not task.cancelled():

        task.exception()


async def generate_with_deadline(
    question,
    products
):

    if (
        len(_background_tasks)
        >= MAX_CONCURRENT_AI_REQUESTS
    ):

        print(
            "Gemini capacity reached. "
            "Using catalog fallback."
        )

        return fallback_response(
            products,
            question
        )

    task = asyncio.create_task(
        run_gemini(question, products)
    )

    _background_tasks.add(task)

    task.add_done_callback(
        finish_background_task
    )

    try:

        return await asyncio.wait_for(
            asyncio.shield(task),
            timeout=AI_RESPONSE_TIMEOUT
        )

    except asyncio.TimeoutError:

        print(
            "Gemini exceeded response deadline."
        )

        return fallback_response(
            products,
            question
        )


# ==========================================
# PRODUCT CARD VALIDATION
# ==========================================

def select_recommended_products(
    products,
    selected_ids
):

    product_map = {
        str(product["productId"]): product
        for product in products
        if product.get("productId")
        and product.get("stock", 0) > 0
    }

    results = []
    seen = set()

    for product_id in selected_ids:

        product_id = str(product_id)

        if product_id in seen:
            continue

        product = product_map.get(product_id)

        if product is None:
            continue

        results.append(product)
        seen.add(product_id)

        if len(results) >= MAX_RECOMMENDATIONS:
            break

    return results


# ==========================================
# FINAL OUTFIT BUDGET VALIDATION
# ==========================================

def validate_final_outfit(products, preferences):

    if not products:
        return False, None

    total = sum(
        (
            Decimal(str(product["price"]))
            for product in products
        ),
        Decimal("0")
    )

    maximum = preferences.get("max_price")
    minimum = preferences.get("min_price")

    if (
        maximum is not None
        and total > Decimal(str(maximum))
    ):

        return False, None

    if (
        minimum is not None
        and total < Decimal(str(minimum))
    ):

        return False, None

    return True, float(total)


# ==========================================
# INSTANT CONVERSATIONAL RESPONSES
# ==========================================

def get_quick_response(question):

    normalized = " ".join(
        question.lower().strip(" .!?").split()
    )

    greetings = {
        "hi",
        "hello",
        "hey",
        "hey there",
        "hello there",
        "good morning",
        "good afternoon",
        "good evening"
    }

    thanks = {
        "thanks",
        "thank you",
        "thank you so much",
        "thanks a lot"
    }

    if normalized in greetings:

        return (
            "Hello! I'm your Wardrobe's AI Stylist. "
            "I can help you discover outfits, "
            "find clothes within your budget "
            "and explore our collection. "
            "What are you shopping for today?"
        )

    if normalized in thanks:

        return (
            "You're welcome! I'm happy to help. "
            "Let me know if you'd like to explore "
            "another outfit or style."
        )

    return None


# ==========================================
# NO-MATCH RESPONSE
# ==========================================

def get_no_match_answer(question):

    if "unisex" in question.lower():

        return (
            "I couldn't find available products "
            "matching your requested gender preferences "
            "and budget. Would you like to explore "
            "another category or adjust your filters?"
        )

    return (
        "I couldn't find matching products among "
        "our current search results. Would you like "
        "to explore another style, category or budget?"
    )


# ==========================================
# HOME AND HEALTH
# ==========================================

@app.get("/")
def home():

    return {
        "message": "Welcome to Wardrobe's AI",
        "status": "running",
        "version": VERSION
    }


@app.get("/health")
def health():

    return {
        "status": "healthy",
        "service": "Wardrobe's AI",
        "version": VERSION,
        "shopping_assistant": True,
        "business_assistant": False,
        "rag_enabled": True,
        "caching_enabled": True,
        "outfit_engine_enabled": True,
        "gender_ranking_enabled": True,
        "conversation_memory_enabled": True,
        "gender_selection_policy_enabled": True,
        "model_warmup_enabled": True,
        "fallback_enabled": True,
        "quick_responses_enabled": True,
        "max_recommendations": MAX_RECOMMENDATIONS,
        "active_ai_requests": len(_background_tasks),

        "product_sync_enabled": True,

        "product_sync": get_sync_status()
    }


# ==========================================
# CUSTOMER SEMANTIC SEARCH
# ==========================================

@app.post("/customer/semantic-search")
async def customer_semantic_search(
    request: ProductSearchRequest
):

    if not request.query or not request.query.strip():

        return error_response(
            "Please enter a search query."
        )

    started = time.perf_counter()

    question = request.query.strip()

    try:

        preferences = resolve_preferences(request)

        validate_preferences(preferences)

        products, timings = await retrieve_candidates(
            question,
            preferences,
            limit=MAX_CANDIDATES
        )

        ranking_started = time.perf_counter()

        ranked = prepare_candidates(
            question,
            products,
            preferences
        )

        ranked = ranked[:MAX_RECOMMENDATIONS]

        return {
            "success": True,
            "query": question,
            "preferences": preferences,
            "products": ranked,
            "count": len(ranked),
            "timings": {
                **timings,
                "ranking_ms": elapsed_ms(ranking_started),
                "total_ms": elapsed_ms(started)
            }
        }

    except ValueError as error:

        return error_response(str(error))

    except Exception as error:

        print(
            "Semantic search error:",
            type(error).__name__
        )

        return error_response(
            "Unable to search products right now.",
            status_code=502
        )


# ==========================================
# HYBRID SHOPPING ASSISTANT
# ==========================================

async def shopping_pipeline(
    request: ProductSearchRequest
):

    if not request.query or not request.query.strip():

        return error_response(
            "Please enter a question."
        )

    started = time.perf_counter()

    question = request.query.strip()

    try:

        # STEP 1: Understand shopping preferences.

        preferences = resolve_preferences(request)

        preferences["in_stock"] = True

        validate_preferences(preferences)

        # STEP 2: Instant greetings and thanks.

        quick_answer = get_quick_response(question)

        if quick_answer:

            return create_response(
                answer=quick_answer,
                products=[],
                preferences=preferences,
                started=started,
                timings={
                    "embedding_ms": 0,
                    "retrieval_ms": 0,
                    "ranking_ms": 0,
                    "generation_ms": 0
                },
                engine="quick_response",
                rag_enabled=False
            )

        # STEP 3: Identify outfit requests.

        outfit_request = is_outfit_request(question)

        print(
            "Shopping request type:",
            "outfit" if outfit_request else "general"
        )

        # STEP 4: Retrieve live catalog candidates.

        products, timings = await retrieve_candidates(
            question,
            preferences,
            limit=MAX_CANDIDATES,
            outfit_request=outfit_request
        )

        # STEP 5: Enforce gender selection policy.

        ranking_started = time.perf_counter()

        preferred_products = prepare_candidates(
            question,
            products,
            preferences,
            outfit_request
        )

        excluded = {str(x.get("productId")) for x in request.previous_products if x.get("productId")}
        if excluded and not outfit_request:
            preferred_products = [x for x in preferred_products if str(x.get("productId")) not in excluded]

        timings["ranking_ms"] = elapsed_ms(
            ranking_started
        )

        if not preferred_products:

            return create_response(
                answer=get_no_match_answer(question),
                products=[],
                preferences=preferences,
                started=started,
                timings={
                    **timings,
                    "generation_ms": 0
                },
                engine="catalog"
            )

        # STEP 6: Check response cache.
        # Versioned key prevents old recommendations
        # from bypassing the new selection policy.

        cache_key = create_cache_key(
            VERSION + ":" + question,
            preferred_products,
            preferences
        )

        cached = None if request.private_session else get_cached_response(cache_key)

        if cached is not None:

            print("Wardrobe's AI cache hit.")

            return {
                **cached,
                "cache_hit": True,
                "timings": {
                    **timings,
                    "generation_ms": 0,
                    "total_ms": elapsed_ms(started)
                }
            }

        print("Wardrobe's AI cache miss.")

        # STEP 7: Select recommendation engine.

        generation_started = time.perf_counter()

        recommendation = None
        engine = "gemini_rag"

        parsed = parse_query(question)

        matching_preferences = all(
            preferences.get(key) == parsed.get(key)
            for key in [
                "category",
                "gender",
                "min_price",
                "max_price"
            ]
        )

        if outfit_request and matching_preferences:

            print("Using local outfit engine.")

            # Use gender-aware scores for outfit
            # ranking while preserving original
            # product data for the response.

            outfit_candidates = [
                {
                    **product,
                    "score": product.get(
                        "rankingScore",
                        product.get("score", 0)
                    )
                }
                for product in preferred_products
            ]

            if excluded:
                outfits = await asyncio.to_thread(build_outfits, question, outfit_candidates)
                other = next((o for o in outfits if set(o["product_ids"]) != excluded), None)
                if other:
                    recommendation = {"answer": "Here is another outfit:\n" + "\n".join(f"{x['name']} — ₹{x['price']:,.2f}" for x in other["products"]) + f"\nTotal: ₹{other['total_price']:,.2f}", "product_ids": other["product_ids"], "recommendation_type": "outfit"}
                else:
                    recommendation = {"answer": "I couldn't find a different complete outfit within your preferences.", "product_ids": [], "recommendation_type": "clarification"}
            else:
                recommendation = await asyncio.to_thread(generate_outfit_response, question, outfit_candidates)

            engine = "local_outfit"

        if recommendation is None:

            recommendation = await generate_with_deadline(
                question,
                preferred_products
            )

            engine = (
                "catalog_fallback"
                if recommendation.get("fallback")
                else "gemini_rag"
            )

        timings["generation_ms"] = elapsed_ms(
            generation_started
        )

        # STEP 8: Select cards only from eligible
        # products, never the original unfiltered pool.

        selected_ids = list(dict.fromkeys(
            str(product_id)
            for product_id in recommendation.get(
                "product_ids",
                []
            )
        ))

        recommended_products = (
            select_recommended_products(
                preferred_products,
                selected_ids
            )
        )

        recommendation_type = recommendation.get(
            "recommendation_type",
            "alternatives"
        )

        total_price = None

        # STEP 9: Reject inconsistent product selections.

        if len(recommended_products) != len(selected_ids):

            recommendation = {
                "answer": (
                    "I couldn't verify all the suggested "
                    "products against your preferences. "
                    "Would you like to try a more "
                    "specific shopping request?"
                ),
                "product_ids": [],
                "fallback": False
            }

            recommended_products = []
            recommendation_type = "clarification"

        # STEP 10: Verify complete outfit price.

        if recommendation_type == "outfit":

            valid, total_price = validate_final_outfit(
                recommended_products,
                preferences
            )

            if not valid:

                recommendation = {
                    "answer": (
                        "I couldn't verify a complete "
                        "outfit within your requested "
                        "budget. Would you like to adjust "
                        "your budget or explore individual "
                        "garments?"
                    ),
                    "product_ids": [],
                    "fallback": False
                }

                recommended_products = []
                recommendation_type = "clarification"
                total_price = None

        # STEP 11: Prepare response.

        result = create_response(
            answer=recommendation["answer"],
            products=recommended_products,
            preferences=preferences,
            started=started,
            timings=timings,
            engine=engine,
            fallback=recommendation.get(
                "fallback",
                False
            ),
            recommendation_type=recommendation_type,
            total_price=total_price
        )

        # STEP 12: Cache successful recommendations.

        if not result["fallback"] and not request.private_session:

            save_cached_response(
                cache_key,
                result
            )

        print("Recommendation engine:", engine)

        print(
            "Selected products:",
            len(recommended_products)
        )

        print(
            "Wardrobe's AI response:",
            result["timings"]
        )

        return result

    except ValueError as error:

        return error_response(str(error))

    except Exception as error:

        print(
            "Customer RAG error:",
            type(error).__name__,
            str(error)
        )

        return error_response(
            "I'm unable to search the collection "
            "right now. Please try again shortly.",
            status_code=502
        )


@app.post("/customer/ask")
async def customer_ask(request: ProductSearchRequest):
    started = time.perf_counter()
    question = (request.query or "").strip()
    if not question:
        return error_response("Please enter a question.")
    history = request.history
    prior = request.context.get("query")
    if isinstance(prior, str) and prior.strip():
        history = [{"role": "user", "text": prior[:1000]}]
    if is_small_talk(question) or get_quick_response(question):
        result = create_response(get_quick_response(question) or "Happy to help! What would you like to explore?", [], {}, started, engine="quick_response", rag_enabled=False)
        result["context"] = {"query": prior[:1000]} if isinstance(prior, str) else {}
        return result
    if requests_reset(question):
        result = create_response("Sure! What would you like to shop for next?", [], {}, started, engine="quick_response", rag_enabled=False)
        result["context"] = {}
        return result
    resolved = resolve_conversation(question, history, request.previous_products, request.previous_total)
    if resolved["clarification"]:
        result = create_response(resolved["clarification"], [], resolved["preferences"], started, engine="quick_response", rag_enabled=False)
        result["context"] = {"query": prior[:1000]} if isinstance(prior, str) else {}
        return result
    effective = resolved["query"]
    prefs = resolved["preferences"]
    updates = {"query": effective, "private_session": True, "previous_products": [x for x in request.previous_products if str(x.get("productId")) in resolved["exclude_product_ids"]]}
    if resolved["follow_up"]:
        updates.update({k: prefs.get(k) for k in ("gender", "category", "min_price", "max_price")})
    result = await shopping_pipeline(request.model_copy(update=updates))
    if isinstance(result, dict):
        result["context"] = {"query": effective[:1000]}
        result["follow_up"] = resolved["follow_up"]
    return result


# ==========================================
# CUSTOMER CHAT COMPATIBILITY
# ==========================================

@app.post("/customer/chat")
async def customer_chat(
    request: ChatRequest
):

    return await customer_ask(
        ProductSearchRequest(
            query=request.question,
            in_stock=True
        )
    )


# ==========================================
# FUTURE BUSINESS ASSISTANT
# ==========================================

@app.post("/business/chat")
async def business_chat(
    request: ChatRequest
):

    return JSONResponse(
        status_code=501,
        content={
            "success": False,
            "assistant": "Wardrobe's AI Business Analyst",
            "message": (
                "Business assistant integration "
                "is not yet available."
            ),
            "analytics": [],
            "rag_enabled": False
        }
    )
