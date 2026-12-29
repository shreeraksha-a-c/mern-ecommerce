
import asyncio
import time

from contextlib import asynccontextmanager
from typing import Optional

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from database import client
from embeddings import create_embedding, warmup_model
from vector_store import semantic_search
from query_parser import parse_query

from gemini_service import (
    generate_shopping_answer,
    fallback_response
)

from response_cache import (
    create_cache_key,
    get_cached_response,
    save_cached_response
)


# ==========================================
# CONFIGURATION
# ==========================================

MAX_CANDIDATES = 10
MAX_RECOMMENDATIONS = 5

# Overall waiting budget for Gemini.
# This is separate from the SDK HTTP timeout.
AI_RESPONSE_TIMEOUT = 8

# Limit concurrent Gemini operations.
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

    print("Starting Wardrobe AI Service...")

    started = time.perf_counter()

    # Verify MongoDB before accepting requests.
    await asyncio.to_thread(
        client.admin.command,
        "ping"
    )

    print("MongoDB connection verified.")

    # Load embedding model before customers
    # begin sending questions.
    await asyncio.to_thread(warmup_model)

    print(
        f"Wardrobe AI ready in "
        f"{time.perf_counter() - started:.3f}s"
    )

    yield

    print("Wardrobe AI Service shutting down.")


app = FastAPI(
    title="Wardrobe AI Service",
    description=(
        "RAG-powered shopping assistant "
        "and business analytics service"
    ),
    version="2.0.0",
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


# ==========================================
# ERROR RESPONSE
# ==========================================

def error_response(message, status_code=400):

    return JSONResponse(
        status_code=status_code,
        content={
            "success": False,
            "message": message,
            "products": []
        }
    )


# ==========================================
# SHOPPING PREFERENCES
# ==========================================

def resolve_preferences(request):

    preferences = parse_query(
        request.query or ""
    )

    # Explicit frontend filters take priority.
    if request.category is not None:

        preferences["category"] = (
            request.category.strip().lower()
        )

    if request.gender is not None:

        preferences["gender"] = (
            request.gender.strip().lower()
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
    limit=MAX_CANDIDATES
):

    embedding_started = time.perf_counter()

    query_vector = await asyncio.to_thread(
        create_embedding,
        question
    )

    embedding_time = (
        time.perf_counter() - embedding_started
    )

    search_started = time.perf_counter()

    products = await asyncio.to_thread(
        semantic_search,
        query_vector=query_vector,
        category=preferences.get("category"),
        gender=preferences.get("gender"),
        min_price=preferences.get("min_price"),
        max_price=preferences.get("max_price"),
        in_stock=preferences.get("in_stock", True),
        limit=limit
    )

    search_time = (
        time.perf_counter() - search_started
    )

    timings = {
        "embedding_ms": round(
            embedding_time * 1000, 2
        ),
        "retrieval_ms": round(
            search_time * 1000, 2
        )
    }

    return products, timings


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

    # Consume exceptions from tasks that completed
    # after the customer received a fallback.
    if not task.cancelled():

        task.exception()


async def generate_with_deadline(
    question,
    products
):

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
            "Gemini exceeded the customer "
            "response deadline."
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
# HOME
# ==========================================

@app.get("/")
def home():

    return {
        "message": "Welcome to Wardrobe AI",
        "status": "running",
        "version": "2.0.0"
    }


# ==========================================
# HEALTH CHECK
# ==========================================

@app.get("/health")
def health():

    return {
        "status": "healthy",
        "service": "Wardrobe AI",
        "shopping_assistant": True,
        "business_assistant": False,
        "rag_enabled": True,
        "caching_enabled": True,
        "model_warmup_enabled": True,
        "fallback_enabled": True,
        "max_recommendations": MAX_RECOMMENDATIONS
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

    try:

        preferences = resolve_preferences(
            request
        )

        validate_preferences(preferences)

        products, timings = (
            await retrieve_candidates(
                request.query.strip(),
                preferences,
                limit=5
            )
        )

        return {
            "success": True,
            "query": request.query,
            "preferences": preferences,
            "products": products,
            "count": len(products),
            "timings": {
                **timings,
                "total_ms": round(
                    (time.perf_counter() - started)
                    * 1000,
                    2
                )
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
# CUSTOMER RAG SHOPPING ASSISTANT
# ==========================================

@app.post("/customer/ask")
async def customer_ask(
    request: ProductSearchRequest
):

    if not request.query or not request.query.strip():

        return error_response(
            "Please enter a question."
        )

    started = time.perf_counter()

    question = request.query.strip()

    try:

        # STEP 1: Understand customer preferences.
        preferences = resolve_preferences(
            request
        )

        # Always recommend available products.
        preferences["in_stock"] = True

        validate_preferences(preferences)

        # STEP 2: Retrieve current product candidates.
        products, timings = (
            await retrieve_candidates(
                question,
                preferences
            )
        )

        # STEP 3: Handle empty retrieval results.
        if not products:

            return {
                "success": True,
                "assistant": "Wardrobe AI Stylist",
                "answer": (
                    "I couldn't find matching products "
                    "in our current collection. Would "
                    "you like to explore another style "
                    "or adjust your budget?"
                ),
                "products": [],
                "count": 0,
                "preferences": preferences,
                "fallback": False,
                "cache_hit": False,
                "rag_enabled": True,
                "recommendation_type": "clarification",
                "timings": {
                    **timings,
                    "generation_ms": 0,
                    "total_ms": round(
                        (time.perf_counter() - started)
                        * 1000,
                        2
                    )
                }
            }

        # STEP 4: Check response cache.
        cache_key = create_cache_key(
            question,
            products,
            preferences
        )

        cached = get_cached_response(
            cache_key
        )

        if cached is not None:

            print("Wardrobe AI cache hit.")

            return {
                **cached,
                "cache_hit": True,
                "timings": {
                    **timings,
                    "generation_ms": 0,
                    "total_ms": round(
                        (time.perf_counter() - started)
                        * 1000,
                        2
                    )
                }
            }

        print("Wardrobe AI cache miss.")

        # STEP 5: Generate AI recommendation.
        generation_started = time.perf_counter()

        recommendation = (
            await generate_with_deadline(
                question,
                products
            )
        )

        generation_time = (
            time.perf_counter()
            - generation_started
        )

        # STEP 6: Select only recommended products.
        recommended_products = (
            select_recommended_products(
                products,
                recommendation.get(
                    "product_ids",
                    []
                )
            )
        )

        # STEP 7: Prepare final response.
        result = {
            "success": True,
            "assistant": "Wardrobe AI Stylist",
            "answer": recommendation["answer"],
            "products": recommended_products,
            "count": len(recommended_products),
            "preferences": preferences,
            "fallback": recommendation.get(
                "fallback",
                False
            ),
            "recommendation_type": recommendation.get(
                "recommendation_type",
                "alternatives"
            ),
            "total_price": recommendation.get(
                "total_price"
            ),
            "rag_enabled": True,
            "cache_hit": False,
            "timings": {
                **timings,
                "generation_ms": round(
                    generation_time * 1000,
                    2
                ),
                "total_ms": round(
                    (time.perf_counter() - started)
                    * 1000,
                    2
                )
            }
        }

        # STEP 8: Cache only successful,
        # non-fallback recommendations.
        if not result["fallback"]:

            save_cached_response(
                cache_key,
                result
            )

        print(
            "Wardrobe AI response:",
            result["timings"]
        )

        return result

    except ValueError as error:

        return error_response(str(error))

    except Exception as error:

        print(
            "Customer RAG error:",
            type(error).__name__
        )

        return error_response(
            "I'm unable to search the collection "
            "right now. Please try again shortly.",
            status_code=502
        )


# ==========================================
# CUSTOMER CHAT COMPATIBILITY ENDPOINT
# ==========================================

@app.post("/customer/chat")
async def customer_chat(request: ChatRequest):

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
async def business_chat(request: ChatRequest):

    return JSONResponse(
        status_code=501,
        content={
            "success": False,
            "assistant": "Wardrobe AI Business Analyst",
            "message": (
                "Business assistant integration "
                "is not yet available."
            ),
            "analytics": [],
            "rag_enabled": False
        }
    )
