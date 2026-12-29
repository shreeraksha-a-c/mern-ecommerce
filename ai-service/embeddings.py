
from threading import Lock
from sentence_transformers import SentenceTransformer


MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"

_model = None
_model_lock = Lock()


# Load the model only once per Python process
def get_model():

    global _model

    if _model is None:

        with _model_lock:

            if _model is None:

                print("Loading Wardrobe embedding model...")

                _model = SentenceTransformer(MODEL_NAME)

                print("Embedding model loaded successfully!")

    return _model


# Generate an embedding for a customer question
def create_embedding(text):

    if not isinstance(text, str) or not text.strip():
        raise ValueError("Embedding text cannot be empty.")

    model = get_model()

    vector = model.encode(
        text.strip(),
        normalize_embeddings=True,
        show_progress_bar=False
    )

    return vector.tolist()


# Prepare product information for semantic search
def create_product_text(product):

    genders = product.get("genders") or product.get("gender") or []

    if isinstance(genders, str):
        genders = [genders]

    gender_text = ", ".join(str(g) for g in genders)

    return (
        f"Product: {product.get('name', '')}. "
        f"Description: {product.get('description', '')}. "
        f"Category: {product.get('category', '')}. "
        f"Gender: {gender_text}."
    )


# Efficiently generate embeddings for multiple products
def create_batch_embeddings(texts):

    if not texts:
        return []

    model = get_model()

    vectors = model.encode(
        texts,
        batch_size=32,
        normalize_embeddings=True,
        show_progress_bar=False
    )

    return vectors.tolist()


# Warm up the model before serving customers
def warmup_model():

    create_embedding("Wardrobe fashion assistant")

    print("Wardrobe embedding model is ready.")
