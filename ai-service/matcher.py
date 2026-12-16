"""Wardrobe.exe AI service - product matcher.

Finds listings from DIFFERENT sellers that are the same item, so prices can be compared.
1. Embed every product: text (name + description + category) and image.
2. Retrieve the closest candidates (same category, overlapping gender, different seller).
3. Score = 0.6 * text similarity + 0.4 * image similarity.
4. Very high score -> same item. Middle score -> an LLM judges. Low -> different.
5. Linked products share a groupId (with matchScore / matchReason) on the product document.
"""
import base64
import hashlib
import io
import json
import os
import time

import numpy as np
import requests
from flask import Blueprint, jsonify
from PIL import Image
from pymongo import UpdateOne

TEXT_WEIGHT = 0.6
IMAGE_WEIGHT = 0.4
AUTO_MATCH = 0.88  # at or above: same item, no LLM needed
JUDGE_MIN = 0.72   # between JUDGE_MIN and AUTO_MATCH: the LLM decides; below: different
TOP_K = 5          # closest candidates checked per product
PROMPT_VERSION = 2  # bump when the LLM prompt changes, so cached verdicts are asked again

_models = {}


def get_models():
    """Load the two embedding models once (first call downloads them, ~600 MB)."""
    if not _models:
        from sentence_transformers import SentenceTransformer  # heavy import, only when matching runs

        _models["text"] = SentenceTransformer("all-MiniLM-L6-v2")
        _models["image"] = SentenceTransformer("clip-ViT-B-32")
    return _models["text"], _models["image"]


def product_text(p):
    return f"{p.get('name', '')}. {p.get('description', '')}. Category: {p.get('category', '')}"

def gender_label(genders):
    genders = sorted(genders or ["men", "women"])
    if genders == ["men", "women"]:
        return "unisex (women and men)"
    return " and ".join(genders)


def describe(p):
    return (
        f"title: {p.get('name')} | description: {p.get('description')} | "
        f"category: {p.get('category')} | for: {gender_label(p.get('genders'))}"
    )


def image_part(url):
    """The product photo as an inline JPEG for Gemini (shrunk to keep the request small), or None."""
    try:
        img = load_image(url)
        img.thumbnail((512, 512))
        buf = io.BytesIO()
        img.save(buf, format="JPEG", quality=85)
        return {"inline_data": {"mime_type": "image/jpeg", "data": base64.b64encode(buf.getvalue()).decode()}}
    except Exception as error:
        print(f"Image not sent to LLM ({url}): {error}")
        return None

def load_image(url):
    if url.startswith("/"):  # images kept in frontend/public, e.g. /jeans.jpg
        url = os.getenv("CLIENT_URL", "http://localhost:5173") + url
    res = requests.get(url, timeout=15)
    res.raise_for_status()
    return Image.open(io.BytesIO(res.content)).convert("RGB")

def content_hash(p):
    """Changes whenever anything the matcher looks at changes (title, description, category, gender, image)."""
    genders = ",".join(sorted(p.get("genders") or []))
    return hashlib.sha1(f"{product_text(p)}|{genders}|{p.get('image', '')}".encode()).hexdigest()

def embed_products(db, products):
    """{product_id: (text_vector, image_vector or None)}. Cached in product_embeddings;
    a product is only re-embedded when its name, description, category or image changes."""
    ids = [str(p["_id"]) for p in products]
    cache = {d["_id"]: d for d in db.product_embeddings.find({"_id": {"$in": ids}})}
    out = {}
    for p in products:
        pid = str(p["_id"])
        digest = content_hash(p)
        cached = cache.get(pid)
        if cached and cached["hash"] == digest:
            img = cached.get("image")
            out[pid] = (np.array(cached["text"]), np.array(img) if img else None)
            continue

        text_model, image_model = get_models()
        text_vec = text_model.encode(product_text(p), normalize_embeddings=True)
        try:
            image_vec = image_model.encode(load_image(p.get("image", "")), normalize_embeddings=True)
        except Exception as error:  # broken link etc. -> decide on text alone
            print(f"Image skipped for {p.get('name')}: {error}")
            image_vec = None

        db.product_embeddings.replace_one(
            {"_id": pid},
            {
                "_id": pid,
                "hash": digest,
                "text": text_vec.tolist(),
                "image": image_vec.tolist() if image_vec is not None else None,
            },
            upsert=True,
        )
        out[pid] = (text_vec, image_vec)
    return out


def can_compare(a, b):
    """Only listings that could be the same item: same category, overlapping gender, different seller."""
    genders_a = set(a.get("genders") or ["women", "men"])
    genders_b = set(b.get("genders") or ["women", "men"])
    return (
        a.get("category") == b.get("category")
        and str(a.get("vendor")) != str(b.get("vendor"))  # admin-owned products count as one seller
        and bool(genders_a & genders_b)
    )


def pair_score(ea, eb):
    """(combined, text, image). Text only when either image is missing."""
    text = float(np.dot(ea[0], eb[0]))
    if ea[1] is None or eb[1] is None:
        return text, text, None
    image = float(np.dot(ea[1], eb[1]))
    return TEXT_WEIGHT * text + IMAGE_WEIGHT * image, text, image

def call_gemini(parts, key):
    """Try each model in GEMINI_MODELS in order. Overloaded / timed out -> retry a couple of times,
    then move on to the next model. Returns (reply_text, model_used); raises if every model fails."""
    models = [m.strip() for m in os.getenv("GEMINI_MODELS", "gemini-3.5-flash-lite").split(",") if m.strip()]
    last_error = "no model configured"
    for model in models:
        for wait in (0, 2, 5):  # up to 3 tries per model, waiting a bit longer each time
            if wait:
                time.sleep(wait)
            try:
                res = requests.post(
                    f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                    headers={"x-goog-api-key": key},
                    json={
                        "contents": [{"parts": parts}],
                        "generationConfig": {"responseMimeType": "application/json", "temperature": 0},
                    },
                    timeout=60,
                )
            except (requests.Timeout, requests.ConnectionError):
                last_error = f"{model} timed out"
                continue
            if res.status_code in (429, 500, 502, 503, 504):
                last_error = f"{model} busy ({res.status_code})"
                continue
            if res.status_code == 404:
                last_error = f"{model} not found"
                break  # wrong model name - no point retrying it
            res.raise_for_status()
            return res.json()["candidates"][0]["content"]["parts"][0]["text"], model
    raise RuntimeError(last_error)

def llm_judge(a, b):
    """Ask Gemini (text + both photos) whether two listings are the same item.
    Returns (same, reason, answered) - answered is False when the LLM could not be reached."""
    key = os.getenv("GEMINI_API_KEY")
    if not key:
        return False, "Unsure and no LLM configured, so left unlinked", False

    prompt = (
        "You check a fashion marketplace for duplicate listings. Decide whether Listing A and Listing B "
        "are the exact same product, just sold by different sellers.\n"
        "Consider all of these:\n"
        "- Photos (most important): compare only the listed item itself - material, colour, pattern, cut and style. "
        "Ignore anything else in the photo: other clothes worn with it (e.g. a shirt collar showing under a jacket), "
        "background, model, pose, lighting, camera angle, and whether it is worn open or closed.\n"
        "- If a description contradicts its own photo, trust the photo.\n"
        "- Gender: different target genders mean different products. 'unisex' overlaps with women and men.\n"
        "- Title and description: wording differences only count when they describe a different item "
        "(e.g. suede vs leather, slim vs oversized, printed vs plain), not when the same item is just phrased differently.\n"
        "- Ignore price.\n\n"
        f"Listing A: {describe(a)}\n"
        f"Listing B: {describe(b)}\n\n"
        'Reply only with JSON: {"same": true or false, "reason": "one short sentence"}'
    )

    parts = [{"text": prompt}]
    for label, product in (("Photo of Listing A:", a), ("Photo of Listing B:", b)):
        image = image_part(product.get("image", ""))
        if image:
            parts += [{"text": label}, image]

    try:
        text, model_used = call_gemini(parts, key)
        answer = json.loads(text)
        return bool(answer.get("same")), f"[{model_used}] {str(answer.get('reason', ''))[:200]}", True
    except Exception as error:
        return False, f"LLM check failed ({error}), so left unlinked", False

def cached_or_judge(db, a, b):
    """Reuse the saved LLM verdict for this pair unless either product (or the prompt) changed since.
    Returns (same, reason, answered, decided_by)."""
    key = "|".join(sorted((str(a["_id"]), str(b["_id"]))))
    hashes = {str(a["_id"]): content_hash(a), str(b["_id"]): content_hash(b)}

    cached = db.match_verdicts.find_one({"_id": key})
    if cached and cached.get("hashes") == hashes and cached.get("promptVersion") == PROMPT_VERSION:
        return cached["same"], cached["reason"], True, "llm-cached"

    same, reason, answered = llm_judge(a, b)
    if answered:  # failures are not saved, so they get asked again next run
        db.match_verdicts.replace_one(
            {"_id": key},
            {"_id": key, "hashes": hashes, "promptVersion": PROMPT_VERSION, "same": same, "reason": reason},
            upsert=True,
        )
    return same, reason, answered, "llm" if answered else "llm-failed"

def run_matching(db):
    products = list(
        db.products.find({}, {"name": 1, "description": 1, "category": 1, "genders": 1, "vendor": 1, "image": 1, "price": 1})
    )
    by_id = {str(p["_id"]): p for p in products}
    emb = embed_products(db, products)

    links = []          # (score, a, b, reason) judged the same
    different = set()   # pairs judged different - these two may never share a group
    pairs, seen = [], set()

    for a in by_id:
        candidates = [b for b in by_id if b != a and can_compare(by_id[a], by_id[b])]
        scored = sorted(((pair_score(emb[a], emb[b]), b) for b in candidates), key=lambda x: -x[0][0])[:TOP_K]

        for (score, text, image), b in scored:
            key = tuple(sorted((a, b)))
            if key in seen or score < JUDGE_MIN:
                continue
            seen.add(key)

            if score >= AUTO_MATCH:
                same, answered, decided_by = True, True, "auto"
                reason = f"Very similar text and image (score {score:.2f})"
            else:
                same, reason, answered, decided_by = cached_or_judge(db, by_id[a], by_id[b])

            pairs.append(
                {
                    "a": by_id[a]["name"],
                    "b": by_id[b]["name"],
                    "score": round(score, 3),
                    "text": round(text, 3),
                    "image": round(image, 3) if image is not None else None,
                    "same": same,
                    "decidedBy": decided_by,
                    "reason": reason,
                }
            )
            if same:
                links.append((score, a, b, reason))
            elif answered:  # a real "different" verdict; a failed LLM call is not evidence either way
                different.add(key)

    # strict grouping: strongest links first; two groups only merge if no pair across them
    # was judged different (so A=B, A=C, B!=C does not put all three together)
    group_of = {pid: {pid} for pid in by_id}
    strongest = {}  # product id -> (score, reason) of its best accepted link
    for score, a, b, reason in sorted(links, key=lambda l: -l[0]):
        ga, gb = group_of[a], group_of[b]
        if ga is gb:
            continue
        if any(tuple(sorted((x, y))) in different for x in ga for y in gb):
            continue
        merged = ga | gb
        for pid in merged:
            group_of[pid] = merged
        for pid in (a, b):
            if score > strongest.get(pid, (0, ""))[0]:
                strongest[pid] = (score, reason)

    groups = []
    for members in {id(g): g for g in group_of.values()}.values():
        if len(members) > 1:
            groups.append(sorted(members))

    # write groupId on linked products, clear it on everything else (matches can disappear after edits)
    ops, grouped = [], set()
    for members in groups:
        group_id = members[0]
        for pid in members:
            grouped.add(pid)
            score, reason = strongest[pid]
            ops.append(
                UpdateOne(
                    {"_id": by_id[pid]["_id"]},
                    {"$set": {"groupId": group_id, "matchScore": round(score, 3), "matchReason": reason}},
                )
            )
    for pid, p in by_id.items():
        if pid not in grouped:
            ops.append(UpdateOne({"_id": p["_id"]}, {"$unset": {"groupId": "", "matchScore": "", "matchReason": ""}}))
    if ops:
        db.products.bulk_write(ops)

    return {
        "products": len(products),
        "pairsChecked": len(pairs),
        "groups": [[by_id[pid]["name"] for pid in members] for members in groups],
        "pairs": sorted(pairs, key=lambda p: -p["score"]),
    }


def create_matcher_blueprint(db):
    bp = Blueprint("matcher", __name__)

    @bp.post("/match/run")
    def run():
        return jsonify(run_matching(db))

    return bp