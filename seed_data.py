"""
Seed and schema builders for Represent.

Strictly separates:
1. `get_general_data()`: Shared catalog, default workout split templates,
   general quick-add nutrition presets, focus metadata, and starter habit blueprints.
   Contains zero personal logs or fake user accounts.
2. `get_clean_user_state(user_info, today_iso=None)`: Clean, empty per-user state
   keyed strictly to a user's UID and name/email. Zero preloaded demo logs,
   zero pre-existing fake friends, and zero fabricated history.
"""
from __future__ import annotations

from copy import deepcopy
from datetime import date, datetime


def _derive_handle(name: str, uid: str = "") -> str:
    cleaned = "".join(ch.lower() for ch in (name or "") if ch.isalnum())
    if not cleaned and uid:
        cleaned = f"user{''.join(ch.lower() for ch in uid if ch.isalnum())[:6]}"
    if not cleaned:
        cleaned = "athlete"
    return f"@{cleaned[:18]}"


def _derive_display_name(info: dict) -> str:
    raw_name = str(info.get("displayName") or info.get("name") or "").strip()
    if raw_name:
        return raw_name
    email = str(info.get("email") or "").strip()
    if email and "@" in email:
        local = email.split("@", 1)[0].replace(".", " ").replace("_", " ").strip()
        if local:
            return " ".join(part.capitalize() for part in local.split())
    return "Athlete"


def get_general_data() -> dict:
    """Return shared, read-only general app catalog & templates (non-user-specific)."""
    return {
        "version": 2,
        "goalProfiles": {
            "Fat Loss": {"kcalTarget": 1950, "proteinTarget": 165, "carbsTarget": 180, "fatsTarget": 55},
            "Maintain": {"kcalTarget": 2200, "proteinTarget": 160, "carbsTarget": 210, "fatsTarget": 65},
            "Lean Bulk": {"kcalTarget": 2650, "proteinTarget": 180, "carbsTarget": 310, "fatsTarget": 75},
            "Custom": {"kcalTarget": 2200, "proteinTarget": 160, "carbsTarget": 210, "fatsTarget": 65},
        },
        "focusCatalog": [
            {
                "id": "gym",
                "title": "Gym & Lifting Splits",
                "description": "Log sets, reps, progressive overload & personal records",
                "image": "/assets/workouts/focus_gym.png",
            },
            {
                "id": "nutrition",
                "title": "Nutrition & AI Scanner",
                "description": "Calories, macros, hydration & meal insights",
                "image": "/assets/workouts/focus_nutrition.png",
            },
            {
                "id": "habits",
                "title": "Habits & Consistency",
                "description": "Daily check-ins, deep work, reading & sleep rhythm",
                "image": "/assets/workouts/focus_habits.png",
            },
            {
                "id": "running",
                "title": "Cardio & Bodyweight",
                "description": "Movement targets, weight trends & recovery check-ins",
                "image": "/assets/workouts/focus_running.png",
            },
        ],
        "avatarOptions": [
            "/assets/avatars/avatar_1.png",
            "/assets/avatars/avatar_2.png",
            "/assets/avatars/avatar_3.png",
            "/assets/avatars/avatar_4.png",
            "/assets/avatars/avatar_5.png",
        ],
        "nutritionQuickAdds": [
            {
                "id": "qa-whey",
                "label": "Whey isolate · 26g P",
                "title": "Whey isolate shake",
                "mealType": "Snack",
                "kcal": 130,
                "protein": 26,
                "carbs": 3,
                "fats": 2,
                "totalWeightG": 300,
                "emoji": "🥤",
            },
            {
                "id": "qa-eggs",
                "label": "3 whole eggs · 250 kcal",
                "title": "3 whole eggs",
                "mealType": "Breakfast",
                "kcal": 250,
                "protein": 21,
                "carbs": 2,
                "fats": 17,
                "totalWeightG": 165,
                "emoji": "🥚",
            },
            {
                "id": "qa-yogurt",
                "label": "Greek yogurt & berries · 20g P",
                "title": "Greek yogurt & berries",
                "mealType": "Snack",
                "kcal": 220,
                "protein": 20,
                "carbs": 22,
                "fats": 4,
                "totalWeightG": 240,
                "emoji": "🥣",
            },
            {
                "id": "qa-chicken-rice",
                "label": "Chicken & rice · 440 kcal",
                "title": "150g grilled chicken & rice",
                "mealType": "Lunch",
                "kcal": 440,
                "protein": 42,
                "carbs": 48,
                "fats": 7,
                "totalWeightG": 320,
                "emoji": "🍗",
            },
            {
                "id": "qa-roti-dal",
                "label": "2 rotis & dal · 380 kcal",
                "title": "2 rotis & 1 bowl dal",
                "mealType": "Dinner",
                "kcal": 380,
                "protein": 14,
                "carbs": 62,
                "fats": 8,
                "totalWeightG": 340,
                "emoji": "🫓",
            },
        ],
        "habitTemplates": [
            {"id": "habit-deepwork", "focus": "habits", "title": "Deep work", "subtitle": "90 mins focused session", "emoji": "🧠"},
            {"id": "habit-reading", "focus": "habits", "title": "Read 20 pages", "subtitle": "Daily reading block", "emoji": "📖"},
            {"id": "habit-sleep", "focus": "habits", "title": "7h+ sleep", "subtitle": "Recovery & consistency", "emoji": "😴"},
            {"id": "habit-protein", "focus": "nutrition", "title": "Protein goal", "subtitle": "Hit daily protein target", "emoji": "🥩"},
            {"id": "habit-water", "focus": "nutrition", "title": "3L hydration", "subtitle": "Consistent water intake", "emoji": "💧"},
            {"id": "habit-train", "focus": "gym", "title": "Strength session", "subtitle": "Planned split workout", "emoji": "🏋️"},
            {"id": "habit-steps", "focus": "running", "title": "10,000 steps", "subtitle": "Daily outdoor movement", "emoji": "👟"},
        ],
        "workoutTemplates": [
            {
                "id": "tpl-push",
                "isGeneral": True,
                "title": "Upper Body Push",
                "subtitle": "Bench Press, Incline DB, Triceps & Shoulders",
                "estimatedMinutes": 50,
                "image": "/assets/workouts/bench_hero.png",
                "exercises": [
                    {
                        "id": "ex-bench",
                        "name": "Barbell Bench Press",
                        "previousBest": "No logs yet",
                        "bestVolumeScore": 0,
                        "defaultSets": [
                            {"weight": 40.0, "reps": 8},
                            {"weight": 40.0, "reps": 8},
                            {"weight": 40.0, "reps": 8},
                        ],
                    },
                    {
                        "id": "ex-incline-db",
                        "name": "Incline Dumbbell Press",
                        "previousBest": "No logs yet",
                        "bestVolumeScore": 0,
                        "defaultSets": [
                            {"weight": 15.0, "reps": 10},
                            {"weight": 15.0, "reps": 10},
                            {"weight": 15.0, "reps": 10},
                        ],
                    },
                    {
                        "id": "ex-lat-raise",
                        "name": "Cable Lateral Raises",
                        "previousBest": "No logs yet",
                        "bestVolumeScore": 0,
                        "defaultSets": [
                            {"weight": 7.5, "reps": 12},
                            {"weight": 7.5, "reps": 12},
                            {"weight": 7.5, "reps": 12},
                        ],
                    },
                    {
                        "id": "ex-tri-ext",
                        "name": "Overhead Rope Extension",
                        "previousBest": "No logs yet",
                        "bestVolumeScore": 0,
                        "defaultSets": [
                            {"weight": 15.0, "reps": 12},
                            {"weight": 15.0, "reps": 12},
                            {"weight": 15.0, "reps": 12},
                        ],
                    },
                ],
            },
            {
                "id": "tpl-pull",
                "isGeneral": True,
                "title": "Pull & Posterior",
                "subtitle": "Pull-ups, Rows, Face Pulls & Biceps",
                "estimatedMinutes": 50,
                "image": "/assets/workouts/focus_gym.png",
                "exercises": [
                    {
                        "id": "ex-pullup",
                        "name": "Lat Pulldown / Pull-ups",
                        "previousBest": "No logs yet",
                        "bestVolumeScore": 0,
                        "defaultSets": [
                            {"weight": 45.0, "reps": 8},
                            {"weight": 45.0, "reps": 8},
                            {"weight": 45.0, "reps": 8},
                        ],
                    },
                    {
                        "id": "ex-row",
                        "name": "Chest-Supported Row",
                        "previousBest": "No logs yet",
                        "bestVolumeScore": 0,
                        "defaultSets": [
                            {"weight": 35.0, "reps": 10},
                            {"weight": 35.0, "reps": 10},
                            {"weight": 35.0, "reps": 10},
                        ],
                    },
                    {
                        "id": "ex-face-pull",
                        "name": "Face Pulls",
                        "previousBest": "No logs yet",
                        "bestVolumeScore": 0,
                        "defaultSets": [
                            {"weight": 15.0, "reps": 15},
                            {"weight": 15.0, "reps": 15},
                            {"weight": 15.0, "reps": 15},
                        ],
                    },
                ],
            },
            {
                "id": "tpl-legs",
                "isGeneral": True,
                "title": "Lower Body Strength",
                "subtitle": "Squats, Romanian Deadlift, Leg Press",
                "estimatedMinutes": 55,
                "image": "/assets/workouts/squat_rack.png",
                "exercises": [
                    {
                        "id": "ex-squat",
                        "name": "Barbell Back Squat",
                        "previousBest": "No logs yet",
                        "bestVolumeScore": 0,
                        "defaultSets": [
                            {"weight": 60.0, "reps": 6},
                            {"weight": 60.0, "reps": 6},
                            {"weight": 60.0, "reps": 6},
                        ],
                    },
                    {
                        "id": "ex-rdl",
                        "name": "Romanian Deadlift",
                        "previousBest": "No logs yet",
                        "bestVolumeScore": 0,
                        "defaultSets": [
                            {"weight": 60.0, "reps": 8},
                            {"weight": 60.0, "reps": 8},
                            {"weight": 60.0, "reps": 8},
                        ],
                    },
                    {
                        "id": "ex-leg-press",
                        "name": "Leg Press",
                        "previousBest": "No logs yet",
                        "bestVolumeScore": 0,
                        "defaultSets": [
                            {"weight": 80.0, "reps": 10},
                            {"weight": 80.0, "reps": 10},
                            {"weight": 80.0, "reps": 10},
                        ],
                    },
                ],
            },
        ],
    }


def get_starter_habits_for_focuses(focuses: list[str] | None = None) -> list[dict]:
    """Build clean zero-streak starter habits matching selected onboarding focuses."""
    general = get_general_data()
    selected = set(focuses or ["habits", "nutrition", "gym"])
    habits: list[dict] = []
    for item in general["habitTemplates"]:
        if item["focus"] in selected:
            habits.append(
                {
                    "id": item["id"],
                    "title": item["title"],
                    "subtitle": item["subtitle"],
                    "emoji": item["emoji"],
                    "streak": 0,
                    "done": False,
                    "tags": ["habits"],
                    "dots": [False] * 28,
                }
            )
    return habits


def get_clean_user_state(user_info: dict | None = None, today_iso: str | None = None) -> dict:
    """Return a strictly clean, isolated initial state for a specific user (zero fake data)."""
    info = user_info or {}
    uid = str(info.get("uid") or "").strip()
    email = str(info.get("email") or "").strip()
    display_name = _derive_display_name(info)
    photo_url = str(info.get("photoURL") or info.get("avatar") or "").strip()
    today_str = today_iso or date.today().isoformat()

    return {
        "version": 2,
        "uid": uid,
        "profile": {
            "uid": uid,
            "name": display_name,
            "email": email,
            "handle": _derive_handle(display_name, uid),
            "status": "Available",
            "avatar": photo_url,
            "onboardingComplete": bool(info.get("onboardingComplete", False)),
            "onboardingStep": 2,
            "focuses": ["gym", "nutrition", "habits"],
            "privacy": "friends",
            "goalObjective": "Maintain",
            "memberSince": today_str,
            "targets": {
                "kcal": 2200,
                "protein": 160,
                "carbs": 210,
                "fats": 65,
                "waterLiters": 3.0,
            },
            "stats": {
                "streakDays": 0,
                "workoutsTotal": 0,
            },
        },
        "nutrition": {
            "selectedDate": today_str,
            "aiCoachInsight": None,
            "savedMeals": [],
            "days": {
                today_str: {
                    "waterLiters": 0.0,
                    "meals": [],
                }
            },
        },
        "workouts": {
            "activeWorkout": None,
            "scheduledTemplateId": "tpl-push",
            "templates": [],
            "history": [],
            "exerciseHistory": {},
        },
        "trackers": {
            "habits": [],
            "pagesRead": {
                "title": "Pages read",
                "value": 0,
                "target": 30,
                "bookTitle": "",
                "bookProgressLabel": "",
                "tags": ["metrics"],
            },
            "sleep": {
                "hours": 0,
                "minutes": 0,
                "energy": 0,
                "tags": ["metrics"],
            },
            "bodyweight": {
                "privacy": "just_me",
                "unit": "kg",
                "entries": [],
                "tags": ["metrics"],
            },
            "custom": [],
        },
        "friends": [],
        "feed": [],
    }


def merge_general_and_user_state(general: dict, user_state: dict) -> dict:
    """
    Combine shared read-only general catalog data with the specific user's state
    without mutating or persisting general items into user_state personal records.
    """
    merged = deepcopy(user_state)
    merged["general"] = deepcopy(general)

    # Expose combined templates (general defaults + user custom templates) for Gym UI
    # while distinguishing general templates from user-created/saved templates cleanly.
    user_workouts = merged.setdefault("workouts", {})
    user_templates = list(user_workouts.get("templates") or [])
    user_tpl_ids = {t.get("id") for t in user_templates if t.get("id")}
    combined_templates = list(user_templates)
    for gtpl in general.get("workoutTemplates") or []:
        if gtpl.get("id") not in user_tpl_ids:
            combined_templates.append(deepcopy(gtpl))
    user_workouts["templates"] = combined_templates

    # Provide general quick-adds on nutrition object for convenience without persisting them per user
    merged.setdefault("nutrition", {})
    merged["nutrition"]["quickAdds"] = deepcopy(general.get("nutritionQuickAdds") or [])
    return merged


def get_user_initial_state(user_info: dict | None = None, today_iso: str | None = None) -> dict:
    """Alias for clean per-user state creation."""
    return get_clean_user_state(user_info, today_iso)


def get_initial_state(today_iso: str | None = None) -> dict:
    """Return clean initial user state (all preloaded demo data removed)."""
    return get_clean_user_state(None, today_iso)
