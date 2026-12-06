"""AI Nutrition Analyzer & Goal Coach backed by Gemini API (with transparent local fallback)."""

from __future__ import annotations

import base64
import json
import os
import re
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
_ENV_CACHE: tuple[float, dict[str, str]] = (-1.0, {})
_ALLOWED_IMAGE_MIMES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}
_MAX_IMAGE_B64_CHARS = 2_500_000


def read_env_dict() -> dict[str, str]:
    """Read key-value pairs from local .env file with mtime caching."""
    global _ENV_CACHE
    env_path = BASE_DIR / ".env"
    try:
        mtime = env_path.stat().st_mtime
    except OSError:
        _ENV_CACHE = (-1.0, {})
        return {}
    if _ENV_CACHE[0] == mtime:
        return _ENV_CACHE[1]

    env_vals: dict[str, str] = {}
    for line in env_path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        env_vals[k.strip()] = v.strip().strip('"').strip("'")
    _ENV_CACHE = (mtime, env_vals)
    return env_vals


def get_env_value(key: str, default: str = "") -> str:
    val = os.environ.get(key) or read_env_dict().get(key) or default
    return str(val).strip()


def get_firebase_web_config() -> dict:
    """Build Firebase Web SDK config strictly from environment variables / .env."""
    cfg = {
        "apiKey": get_env_value("FIREBASE_API_KEY"),
        "authDomain": get_env_value("FIREBASE_AUTH_DOMAIN"),
        "projectId": get_env_value("FIREBASE_PROJECT_ID"),
        "storageBucket": get_env_value("FIREBASE_STORAGE_BUCKET"),
        "messagingSenderId": get_env_value("FIREBASE_MESSAGING_SENDER_ID"),
        "appId": get_env_value("FIREBASE_APP_ID"),
        "measurementId": get_env_value("FIREBASE_MEASUREMENT_ID"),
    }
    if cfg["apiKey"].startswith("your_"):
        cfg["apiKey"] = ""
    configured = bool(cfg["apiKey"] and cfg["authDomain"] and cfg["projectId"] and cfg["appId"])
    return {"configured": configured, "config": cfg if configured else {}}


def load_env_config() -> tuple[str, str]:
    """Read GEMINI_API_KEY and GEMINI_MODEL from process env or local .env file."""
    api_key = get_env_value("GEMINI_API_KEY")
    if api_key == "your_gemini_api_key_here":
        api_key = ""
    model = get_env_value("GEMINI_MODEL", "gemini-3.5-flash")
    return api_key, model


def get_ai_status() -> dict:
    api_key, model = load_env_config()
    return {
        "aiConfigured": bool(api_key),
        "mode": "gemini" if api_key else "local_estimator",
        "model": model,
    }


def _suggested_category() -> str:
    hr = datetime.now().hour
    if 5 <= hr < 11:
        return "Breakfast"
    if 11 <= hr < 16:
        return "Lunch"
    if 16 <= hr < 19:
        return "Snack"
    return "Dinner"


def _compute_day_totals(state: dict, date_key: str) -> dict:
    day = state.get("nutrition", {}).get("days", {}).get(date_key, {})
    meals = day.get("meals", [])
    return {
        "kcal": sum(int(m.get("kcal", 0)) for m in meals),
        "protein": sum(int(m.get("protein", 0)) for m in meals),
        "carbs": sum(int(m.get("carbs", 0)) for m in meals),
        "fats": sum(int(m.get("fats", 0)) for m in meals),
    }


def build_meal_goal_note(meal_kcal: int, meal_p: int, meal_c: int, meal_f: int, state: dict, date_key: str) -> str:
    """Create a concise 1-2 sentence goal evaluation note for a candidate meal."""
    profile = state.get("profile", {})
    targets = profile.get("targets", {})
    objective = profile.get("goalObjective", "Fat Loss")
    totals = _compute_day_totals(state, date_key)

    goal_kcal = int(targets.get("kcal", 2158))
    goal_p = int(targets.get("protein", 160))
    goal_f = int(targets.get("fats", 65))

    new_kcal = totals["kcal"] + meal_kcal
    rem_after = goal_kcal - new_kcal
    rem_p_after = goal_p - (totals["protein"] + meal_p)
    over_f_after = (totals["fats"] + meal_f) - goal_f

    parts: list[str] = []
    if meal_p >= 30:
        parts.append(f"Strong {meal_p}g protein boost")
    elif meal_kcal <= 400:
        parts.append(f"Light {meal_kcal} kcal choice")
    else:
        parts.append(f"Logs {meal_kcal} kcal ({meal_p}g P)")

    if rem_after >= 0:
        if objective == "Fat Loss":
            parts.append(f"ideal for your fat-loss goal and leaves {rem_after:,} kcal for today.")
        elif objective == "Lean Bulk":
            parts.append(f"leaving {rem_after:,} kcal still needed toward your lean-bulk target.")
        else:
            parts.append(f"keeping you {rem_after:,} kcal under today's target.")
    else:
        parts.append(f"putting you {abs(rem_after):,} kcal over your daily target.")

    if over_f_after > 5:
        parts.append(f"Fats will be {over_f_after}g over target — keep later meals lighter on oils.")
    elif rem_p_after > 0 and meal_p < 20:
        parts.append(f"You'll still need {rem_p_after}g protein today.")

    return " ".join(parts[:2]) if len(parts) > 2 else f"{parts[0]} — {parts[1]}"


# Rich nutrition lookup per unit or per 100g for local fallback estimation
FOOD_DB = [
    {"keys": ["roti", "rotis", "chapati", "chapatis", "phulka"], "name": "Whole wheat roti", "emoji": "🫓", "unitGrams": 40, "kcal": 115, "p": 3.5, "c": 22.0, "f": 1.5},
    {"keys": ["naan"], "name": "Garlic / plain naan", "emoji": "🫓", "unitGrams": 90, "kcal": 260, "p": 7.0, "c": 45.0, "f": 5.5},
    {"keys": ["dal", "daal", "lentils", "lentil"], "name": "Yellow dal tadka", "emoji": "🍲", "unitGrams": 200, "kcal": 210, "p": 11.0, "c": 28.0, "f": 6.0},
    {"keys": ["grilled chicken", "chicken breast", "chicken"], "name": "Grilled chicken breast", "emoji": "🍗", "per100g": True, "unitGrams": 150, "kcal": 165, "p": 31.0, "c": 0.0, "f": 3.6},
    {"keys": ["paneer"], "name": "Paneer", "emoji": "🧀", "per100g": True, "unitGrams": 100, "kcal": 265, "p": 18.0, "c": 3.0, "f": 20.0},
    {"keys": ["omelette", "omelet"], "name": "Egg omelette", "emoji": "🍳", "unitGrams": 55, "kcal": 95, "p": 6.5, "c": 0.8, "f": 7.2},
    {"keys": ["boiled egg", "boiled eggs", "egg", "eggs"], "name": "Eggs", "emoji": "🥚", "unitGrams": 50, "kcal": 72, "p": 6.3, "c": 0.4, "f": 4.8},
    {"keys": ["sourdough", "toast", "bread"], "name": "Sourdough toast", "emoji": "🍞", "unitGrams": 42, "kcal": 110, "p": 4.0, "c": 21.0, "f": 0.8},
    {"keys": ["black coffee", "espresso", "americano", "coffee"], "name": "Black coffee", "emoji": "☕", "unitGrams": 240, "kcal": 5, "p": 0.3, "c": 0.8, "f": 0.0},
    {"keys": ["latte", "cappuccino"], "name": "Milk coffee latte", "emoji": "☕", "unitGrams": 250, "kcal": 120, "p": 6.0, "c": 10.0, "f": 6.0},
    {"keys": ["brown rice", "rice", "steamed rice", "basmati"], "name": "Steamed rice", "emoji": "🍚", "per100g": True, "unitGrams": 150, "kcal": 130, "p": 2.7, "c": 28.0, "f": 0.3},
    {"keys": ["salmon"], "name": "Seared salmon", "emoji": "🐟", "per100g": True, "unitGrams": 140, "kcal": 208, "p": 20.4, "c": 0.0, "f": 13.4},
    {"keys": ["avocado", "avocados"], "name": "Avocado", "emoji": "🥑", "per100g": True, "unitGrams": 60, "kcal": 160, "p": 2.0, "c": 8.5, "f": 14.7},
    {"keys": ["tomato", "tomatoes"], "name": "Tomatoes", "emoji": "🍅", "per100g": True, "unitGrams": 80, "kcal": 18, "p": 0.9, "c": 3.9, "f": 0.2},
    {"keys": ["spinach", "greens", "lettuce", "salad"], "name": "Fresh leafy greens", "emoji": "🥬", "per100g": True, "unitGrams": 60, "kcal": 23, "p": 2.9, "c": 3.6, "f": 0.4},
    {"keys": ["sweet potato"], "name": "Roasted sweet potato", "emoji": "🍠", "per100g": True, "unitGrams": 150, "kcal": 90, "p": 2.0, "c": 21.0, "f": 0.1},
    {"keys": ["oats", "oatmeal"], "name": "Rolled oats", "emoji": "🥣", "per100g": True, "unitGrams": 60, "kcal": 379, "p": 13.2, "c": 67.7, "f": 6.5},
    {"keys": ["whey", "protein shake", "shake"], "name": "Whey protein isolate", "emoji": "🥤", "unitGrams": 32, "kcal": 125, "p": 27.0, "c": 2.5, "f": 1.0},
    {"keys": ["greek yogurt", "yogurt", "curd", "dahi"], "name": "Greek yogurt", "emoji": "🥛", "per100g": True, "unitGrams": 150, "kcal": 97, "p": 10.0, "c": 3.6, "f": 5.0},
    {"keys": ["banana", "bananas"], "name": "Banana", "emoji": "🍌", "unitGrams": 115, "kcal": 105, "p": 1.3, "c": 27.0, "f": 0.4},
    {"keys": ["butter", "ghee"], "name": "Butter / ghee", "emoji": "🧈", "unitGrams": 10, "kcal": 75, "p": 0.0, "c": 0.0, "f": 8.5},
    {"keys": ["olive oil", "oil"], "name": "Olive oil", "emoji": "🫒", "unitGrams": 12, "kcal": 106, "p": 0.0, "c": 0.0, "f": 12.0},
    {"keys": ["nuts", "almonds", "walnuts", "peanuts"], "name": "Mixed nuts", "emoji": "🥜", "per100g": True, "unitGrams": 25, "kcal": 607, "p": 20.0, "c": 16.0, "f": 54.0},
    {"keys": ["noodles"], "name": "Stir-fried noodles", "emoji": "🍜", "per100g": True, "unitGrams": 220, "kcal": 155, "p": 4.8, "c": 26.0, "f": 3.8},
    {"keys": ["burger"], "name": "Cheeseburger", "emoji": "🍔", "unitGrams": 210, "kcal": 520, "p": 28.0, "c": 38.0, "f": 28.0},
    {"keys": ["poke"], "name": "Salmon poke bowl", "emoji": "🥗", "unitGrams": 360, "kcal": 640, "p": 48.0, "c": 62.0, "f": 22.0},
]


def _finalize_analysis(
    meal_name: str,
    ingredients: list[dict],
    category: str | None,
    state: dict,
    date_key: str,
    source: str,
    model: str,
    note: str = "",
) -> dict:
    # Adjust for quick note like "ate half"
    if note and any(w in note.lower() for w in ("half", "1/2", "50%")):
        for ing in ingredients:
            ing["grams"] = max(1, round(ing["grams"] * 0.5))
            ing["calories"] = max(0, round(ing["calories"] * 0.5))
            ing["protein"] = round(ing["protein"] * 0.5, 1)
            ing["carbs"] = round(ing["carbs"] * 0.5, 1)
            ing["fats"] = round(ing["fats"] * 0.5, 1)
    elif note and any(w in note.lower() for w in ("butter", "ghee", "oil")):
        if not any("butter" in i["name"].lower() or "oil" in i["name"].lower() for i in ingredients):
            ingredients.append({
                "name": "Cooking butter / oil",
                "emoji": "🧈",
                "grams": 10,
                "calories": 85,
                "protein": 0.0,
                "carbs": 0.0,
                "fats": 9.5,
            })

    total_grams = max(1, sum(int(round(i.get("grams", 0))) for i in ingredients))
    for ing in ingredients:
        ing["grams"] = max(1, int(round(ing.get("grams", 1))))
        ing["calories"] = max(0, int(round(ing.get("calories", 0))))
        ing["protein"] = round(float(ing.get("protein", 0)), 1)
        ing["carbs"] = round(float(ing.get("carbs", 0)), 1)
        ing["fats"] = round(float(ing.get("fats", 0)), 1)
        ing["percent"] = max(1, round((ing["grams"] / total_grams) * 100))

    # Normalize percentages to sum neatly ~100 for top ingredients
    total_pct = sum(i["percent"] for i in ingredients)
    if ingredients and total_pct != 100:
        ingredients[0]["percent"] = max(1, ingredients[0]["percent"] + (100 - total_pct))

    total_kcal = sum(i["calories"] for i in ingredients)
    total_p = round(sum(i["protein"] for i in ingredients))
    total_c = round(sum(i["carbs"] for i in ingredients))
    total_f = round(sum(i["fats"] for i in ingredients))

    cat = category or _suggested_category()
    goal_note = build_meal_goal_note(total_kcal, total_p, total_c, total_f, state, date_key)

    return {
        "mealName": meal_name,
        "category": cat,
        "totalWeightG": total_grams,
        "calories": total_kcal,
        "protein": total_p,
        "carbs": total_c,
        "fats": total_f,
        "goalNote": goal_note,
        "ingredients": ingredients,
        "source": source,
        "model": model,
    }


def _parse_text_locally(text: str, note: str, state: dict, date_key: str, model: str) -> dict:
    clean = (text or "").strip()
    clauses = [c.strip() for c in re.split(r"[,;\n]+|\band\b|\+", clean, flags=re.I) if c.strip()]
    ingredients: list[dict] = []

    for clause in clauses:
        low = clause.lower()
        grams_match = re.search(r"(\d+(?:\.\d+)?)\s*(?:g|grams|gm)\b", low)
        qty_match = re.search(r"^\s*(\d+(?:\.\d+)?)", low)
        bowl_match = "bowl" in low
        slice_match = re.search(r"(\d+)\s*slices?", low)

        matched = None
        for item in FOOD_DB:
            if any(k in low for k in item["keys"]):
                matched = item
                break

        if matched:
            if grams_match and matched.get("per100g"):
                g = float(grams_match.group(1))
                factor = g / 100.0
            elif grams_match:
                g = float(grams_match.group(1))
                factor = g / matched["unitGrams"]
            elif matched.get("per100g"):
                qty = float(slice_match.group(1)) if slice_match else (float(qty_match.group(1)) if qty_match else 1.0)
                if bowl_match:
                    qty = max(qty, 1.0)
                g = matched["unitGrams"] * qty
                factor = g / 100.0
            else:
                qty = float(slice_match.group(1)) if slice_match else (float(qty_match.group(1)) if qty_match else 1.0)
                g = matched["unitGrams"] * qty
                factor = qty

            ingredients.append({
                "name": matched["name"],
                "emoji": matched["emoji"],
                "grams": round(g),
                "calories": round(matched["kcal"] * factor),
                "protein": round(matched["p"] * factor, 1),
                "carbs": round(matched["c"] * factor, 1),
                "fats": round(matched["f"] * factor, 1),
            })
        else:
            # Generic fallback for unrecognized food clause
            g = float(grams_match.group(1)) if grams_match else 140
            ingredients.append({
                "name": clause[:32].capitalize(),
                "emoji": "🍽️",
                "grams": round(g),
                "calories": round(g * 1.35),
                "protein": round(g * 0.08, 1),
                "carbs": round(g * 0.14, 1),
                "fats": round(g * 0.05, 1),
            })

    if not ingredients:
        ingredients = [
            {"name": "Mixed protein plate", "emoji": "🍽️", "grams": 280, "calories": 420, "protein": 34, "carbs": 38, "fats": 14}
        ]

    if len(ingredients) == 1:
        title = ingredients[0]["name"]
    elif len(ingredients) == 2:
        title = f"{ingredients[0]['name']} & {ingredients[1]['name'].lower()}"
    else:
        title = clean[:44].strip().capitalize() if len(clean) <= 44 else f"{ingredients[0]['name']} & {ingredients[1]['name'].lower()} plate"

    return _finalize_analysis(title, ingredients, None, state, date_key, "local_estimator", model, note)


def _sample_scan_locally(mode: str, note: str, barcode: str, hint: str, state: dict, date_key: str, model: str) -> dict:
    low_hint = (hint or "").lower()
    if mode == "food_label":
        ingredients = [
            {"name": "Greek Yogurt Protein Base", "emoji": "🥛", "grams": 170, "calories": 150, "protein": 18.0, "carbs": 9.0, "fats": 4.5},
            {"name": "Honey & Oat Crunch", "emoji": "🍯", "grams": 30, "calories": 110, "protein": 2.0, "carbs": 21.0, "fats": 2.0},
        ]
        return _finalize_analysis("High-Protein Yogurt Cup", ingredients, None, state, date_key, "local_estimator", model, note)

    if mode == "barcode":
        code = (barcode or "").strip()
        if "whey" in code.lower() or code.endswith("1"):
            ing = [{"name": "Whey Isolate Scoop", "emoji": "🥤", "grams": 32, "calories": 125, "protein": 27.0, "carbs": 2.0, "fats": 0.8}]
            return _finalize_analysis("Whey Protein Isolate", ing, "Snack", state, date_key, "local_estimator", model, note)
        ing = [
            {"name": "Roasted Almond Protein Bar", "emoji": "🍫", "grams": 60, "calories": 220, "protein": 20.0, "carbs": 21.0, "fats": 8.0},
        ]
        return _finalize_analysis(f"Protein Bar ({code or 'Scanned'})", ing, "Snack", state, date_key, "local_estimator", model, note)

    if "sourdough" in low_hint or "egg" in low_hint:
        ing = [
            {"name": "Sourdough toast", "emoji": "🍞", "grams": 85, "calories": 220, "protein": 8.0, "carbs": 42.0, "fats": 1.6},
            {"name": "Poached eggs", "emoji": "🥚", "grams": 150, "calories": 215, "protein": 19.0, "carbs": 1.2, "fats": 14.5},
            {"name": "Avocado", "emoji": "🥑", "grams": 60, "calories": 95, "protein": 1.2, "carbs": 5.0, "fats": 8.8},
        ]
        return _finalize_analysis("Sourdough & Poached Eggs", ing, "Breakfast", state, date_key, "local_estimator", model, note)

    if "chicken" in low_hint or "sweet" in low_hint:
        ing = [
            {"name": "Grilled chicken breast", "emoji": "🍗", "grams": 180, "calories": 297, "protein": 55.8, "carbs": 0.0, "fats": 6.5},
            {"name": "Roasted sweet potato", "emoji": "🍠", "grams": 190, "calories": 171, "protein": 3.8, "carbs": 39.9, "fats": 0.2},
            {"name": "Steamed broccolini", "emoji": "🥦", "grams": 90, "calories": 32, "protein": 2.5, "carbs": 5.5, "fats": 0.3},
            {"name": "Olive oil", "emoji": "🫒", "grams": 10, "calories": 88, "protein": 0.0, "carbs": 0.0, "fats": 10.0},
        ]
        return _finalize_analysis("Grilled Chicken & Sweet Potato Bowl", ing, "Lunch", state, date_key, "local_estimator", model, note)

    if "salmon" in low_hint or "poke" in low_hint:
        ing = [
            {"name": "Glazed salmon", "emoji": "🐟", "grams": 140, "calories": 290, "protein": 32.0, "carbs": 3.0, "fats": 16.0},
            {"name": "Brown rice", "emoji": "🍚", "grams": 160, "calories": 195, "protein": 4.5, "carbs": 41.0, "fats": 1.5},
            {"name": "Avocado", "emoji": "🥑", "grams": 55, "calories": 88, "protein": 1.1, "carbs": 4.7, "fats": 8.1},
            {"name": "Edamame & cucumber", "emoji": "🥗", "grams": 85, "calories": 67, "protein": 6.4, "carbs": 6.3, "fats": 2.4},
        ]
        return _finalize_analysis("Salmon Avocado Poke Bowl", ing, "Lunch", state, date_key, "local_estimator", model, note)

    # Default Vegetable Salad matching Reference 3 mockup!
    ing = [
        {"name": "Tomatoes", "emoji": "🍅", "grams": 85, "calories": 15, "protein": 0.8, "carbs": 3.3, "fats": 0.2},
        {"name": "Avocados", "emoji": "🥑", "grams": 63, "calories": 101, "protein": 1.3, "carbs": 5.4, "fats": 9.3},
        {"name": "Spinach", "emoji": "🥬", "grams": 38, "calories": 9, "protein": 1.1, "carbs": 1.4, "fats": 0.2},
        {"name": "Nuts", "emoji": "🥜", "grams": 30, "calories": 182, "protein": 6.0, "carbs": 4.8, "fats": 16.2},
        {"name": "Olive oil", "emoji": "🫒", "grams": 15, "calories": 132, "protein": 0.0, "carbs": 0.0, "fats": 15.0},
        {"name": "Herbs", "emoji": "🌿", "grams": 19, "calories": 7, "protein": 0.7, "carbs": 1.2, "fats": 0.1},
    ]
    return _finalize_analysis("Vegetable Salad", ing, None, state, date_key, "local_estimator", model, note)


def _call_gemini_json(api_key: str, model: str, parts: list[dict], schema: dict) -> dict:
    clean_model = model if re.fullmatch(r"[A-Za-z0-9._-]+", model or "") else "gemini-3.5-flash"
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{clean_model}:generateContent"
    payload = {
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": {
            "temperature": 0.2,
            "responseMimeType": "application/json",
            "responseSchema": schema,
        },
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        method="POST",
        headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
    )
    with urllib.request.urlopen(req, timeout=25) as resp:
        raw = json.loads(resp.read().decode("utf-8"))
    text_out = raw["candidates"][0]["content"]["parts"][0]["text"]
    return json.loads(text_out)


def analyze_nutrition(payload: dict, state: dict) -> dict:
    """Analyze a meal from photo, nutrition label, barcode, or natural-language text."""
    api_key, model = load_env_config()
    mode = str(payload.get("mode") or "scan_food")[:32]
    text = str(payload.get("text") or "").strip()[:600]
    note = str(payload.get("note") or "").strip()[:240]
    barcode = str(payload.get("barcode") or "").strip()[:64]
    image_b64 = str(payload.get("imageBase64") or "")
    hint = str(payload.get("sampleHint") or "")[:120]
    date_key = str(payload.get("date") or datetime.now().date().isoformat())[:16]

    if api_key:
        try:
            profile = state.get("profile", {})
            targets = profile.get("targets", {})
            totals = _compute_day_totals(state, date_key)
            prompt = (
                f"You are an expert AI Nutritionist inside the Represent fitness app. "
                f"Mode: {mode}. User objective: {profile.get('goalObjective', 'Fat Loss')}. "
                f"Daily goals: {targets.get('kcal', 2158)} kcal, {targets.get('protein', 160)}g protein, "
                f"{targets.get('carbs', 240)}g carbs, {targets.get('fats', 65)}g fats. "
                f"Consumed so far today: {totals['kcal']} kcal, {totals['protein']}g protein, "
                f"{totals['carbs']}g carbs, {totals['fats']}g fats. "
                f"Analyze the meal and return realistic itemized ingredients (up to 6 key items) with weights in grams, "
                f"calories, protein, carbs, fats, single food emoji per ingredient, and a crisp 1-2 sentence goalNote."
            )
            if text:
                prompt += f"\nUser meal description: {text}"
            if barcode:
                prompt += f"\nBarcode / product code: {barcode}"
            if note:
                prompt += f"\nPortion or cooking note: {note}"

            parts: list[dict] = [{"text": prompt}]
            if image_b64 and "base64," in image_b64:
                header, b64_data = image_b64.split("base64,", 1)
                mime = (header.split(":", 1)[1].split(";", 1)[0] if ":" in header else "image/jpeg").lower()
                if mime in _ALLOWED_IMAGE_MIMES and 0 < len(b64_data) <= _MAX_IMAGE_B64_CHARS:
                    parts.append({"inlineData": {"mimeType": mime, "data": b64_data}})

            schema = {
                "type": "OBJECT",
                "properties": {
                    "mealName": {"type": "STRING"},
                    "category": {"type": "STRING"},
                    "goalNote": {"type": "STRING"},
                    "ingredients": {
                        "type": "ARRAY",
                        "items": {
                            "type": "OBJECT",
                            "properties": {
                                "name": {"type": "STRING"},
                                "emoji": {"type": "STRING"},
                                "grams": {"type": "NUMBER"},
                                "calories": {"type": "NUMBER"},
                                "protein": {"type": "NUMBER"},
                                "carbs": {"type": "NUMBER"},
                                "fats": {"type": "NUMBER"},
                            },
                            "required": ["name", "emoji", "grams", "calories", "protein", "carbs", "fats"],
                        },
                    },
                },
                "required": ["mealName", "category", "goalNote", "ingredients"],
            }
            gem = _call_gemini_json(api_key, model, parts, schema)
            res = _finalize_analysis(
                gem["mealName"],
                gem["ingredients"],
                gem.get("category"),
                state,
                date_key,
                "gemini",
                model,
                "",
            )
            if gem.get("goalNote"):
                res["goalNote"] = gem["goalNote"]
            return res
        except Exception:
            pass

    if mode == "type_meal" or (text and not image_b64):
        return _parse_text_locally(text, note, state, date_key, model)
    return _sample_scan_locally(mode, note, barcode, hint, state, date_key, model)


def generate_coach_insights(payload: dict, state: dict) -> dict:
    """Generate personalized daily goal notes and answer coach questions."""
    api_key, model = load_env_config()
    date_key = payload.get("date") or datetime.now().date().isoformat()
    question = (payload.get("question") or "").strip()

    profile = state.get("profile", {})
    targets = profile.get("targets", {})
    objective = profile.get("goalObjective", "Fat Loss")
    totals = _compute_day_totals(state, date_key)

    goal_kcal = int(targets.get("kcal", 2158))
    goal_p = int(targets.get("protein", 160))
    goal_c = int(targets.get("carbs", 240))
    goal_f = int(targets.get("fats", 65))

    rem_kcal = goal_kcal - totals["kcal"]
    rem_p = goal_p - totals["protein"]
    rem_c = goal_c - totals["carbs"]
    rem_f = goal_f - totals["fats"]

    if api_key:
        try:
            prompt = (
                f"You are the Represent Nutrition Goal Coach. User objective: {objective}. "
                f"Today's intake: {totals['kcal']}/{goal_kcal} kcal, Protein {totals['protein']}/{goal_p}g, "
                f"Carbs {totals['carbs']}/{goal_c}g, Fats {totals['fats']}/{goal_f}g. "
                f"Generate 2 concise, encouraging, practical coaching insights (under 24 words each). "
                + (f"Also answer this user question directly with meal ideas fitting remaining macros: {question}" if question else "")
            )
            schema = {
                "type": "OBJECT",
                "properties": {
                    "insights": {"type": "ARRAY", "items": {"type": "STRING"}},
                    "reply": {"type": "STRING"},
                },
                "required": ["insights", "reply"],
            }
            gem = _call_gemini_json(api_key, model, [{"text": prompt}], schema)
            return {
                "insights": gem.get("insights", [])[:2],
                "reply": gem.get("reply", ""),
                "source": "gemini",
                "model": model,
            }
        except Exception:
            pass

    insights: list[str] = []
    pct_kcal = round((totals["kcal"] / max(1, goal_kcal)) * 100)
    if totals["kcal"] == 0:
        insights.append(f"Fresh slate for your {objective} goal — start with 30g+ protein at your first meal.")
    elif rem_p > 20:
        insights.append(
            f"You've hit {pct_kcal}% of calories with {rem_p}g protein still left — aim for a high-protein meal like chicken, paneer, or eggs."
        )
    elif rem_kcal >= 0:
        insights.append(
            f"Protein pacing looks solid ({totals['protein']}/{goal_p}g). You have {rem_kcal:,} kcal left for today."
        )
    else:
        insights.append(
            f"You're {abs(rem_kcal):,} kcal over today's {goal_kcal:,} target — prioritize light greens or herbal tea."
        )

    if rem_f < 0:
        insights.append(
            f"Fats are {abs(rem_f)}g over target today; keep your next meal low-oil and protein-focused."
        )
    elif rem_c < 0:
        insights.append(
            f"Carbs are {abs(rem_c)}g above goal — pair lean protein with fibrous veggies next."
        )
    else:
        streak = int(profile.get("stats", {}).get("streakDays", 0) or 0)
        if streak > 0:
            insights.append(f"{streak}-day logging streak active. Steady macro consistency beats perfection.")
        else:
            insights.append("Log your meals across the week to start building your nutrition streak.")

    reply = ""
    if question:
        if rem_p >= 25 and rem_kcal >= 350:
            reply = (
                f"With {rem_kcal:,} kcal and {rem_p}g protein left, try 150g grilled chicken or paneer tikka with a crisp salad (~380 kcal, 36g P, 14g C, 12g F)."
            )
        elif rem_kcal >= 150:
            reply = (
                f"With {rem_kcal:,} kcal remaining, a whey isolate shake or 200g Greek yogurt with berries fits cleanly (~160 kcal, 24g P)."
            )
        else:
            reply = "You've reached today's calorie target — stick to water, black coffee, or sparkling lime."

    return {
        "insights": insights[:2],
        "reply": reply,
        "source": "local_estimator",
        "model": model,
    }
