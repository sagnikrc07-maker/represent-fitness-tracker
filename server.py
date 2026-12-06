"""Represent local full-stack HTTP server with SQLite per-user persistence and general catalog."""

from __future__ import annotations

import copy
import json
import mimetypes
import os
import re
import shutil
import socket
import sqlite3
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from nutrition_ai import analyze_nutrition, generate_coach_insights, get_ai_status, get_firebase_web_config
from seed_data import (
    get_clean_user_state,
    get_general_data,
    get_starter_habits_for_focuses,
    merge_general_and_user_state,
)

BASE_DIR = Path(__file__).resolve().parent
IS_VERCEL = bool(os.environ.get("VERCEL") or os.environ.get("VERCEL_ENV"))
STATIC_DIR = (BASE_DIR / "static") if (BASE_DIR / "static").is_dir() else (BASE_DIR / "public")
DATA_DIR = Path("/tmp") if IS_VERCEL else (BASE_DIR / "data")
DB_PATH = Path("/tmp/represent.db") if IS_VERCEL else (DATA_DIR / "represent.db")
DB_LOCK = threading.Lock()
_DB_READY = False


def _ensure_db_ready() -> None:
    global _DB_READY
    if not _DB_READY or not DB_PATH.exists():
        ensure_db()
        _DB_READY = True


def sanitize_uid(raw_uid: str | None) -> str:
    """Sanitize a caller UID header/payload value. Empty if missing."""
    raw = (raw_uid or "").strip()
    cleaned = re.sub(r"[^A-Za-z0-9_-]", "", raw)[:128]
    return cleaned


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def compute_streak(dots: list[bool]) -> int:
    streak = 0
    for val in reversed(dots):
        if val:
            streak += 1
        else:
            break
    return streak


def make_id(prefix: str) -> str:
    return f"{prefix}-{int(time.time() * 1000)}"


def ensure_db() -> None:
    """Create strict 3-table schema: general_data, user_states, user_directory."""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    legacy_db = DATA_DIR / "pace.db"
    if not DB_PATH.exists() and legacy_db.exists():
        shutil.copy2(legacy_db, DB_PATH)
    general = get_general_data()
    with DB_LOCK, sqlite3.connect(DB_PATH) as conn:
        conn.execute("DROP TABLE IF EXISTS app_state")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS general_data (
                key TEXT PRIMARY KEY,
                payload TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS user_states (
                uid TEXT PRIMARY KEY,
                name TEXT NOT NULL DEFAULT '',
                email TEXT NOT NULL DEFAULT '',
                payload TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS user_directory (
                uid TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                handle TEXT NOT NULL,
                email TEXT NOT NULL DEFAULT '',
                avatar TEXT NOT NULL DEFAULT '',
                privacy TEXT NOT NULL DEFAULT 'friends',
                workouts_total INTEGER NOT NULL DEFAULT 0,
                streak_days INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT NOT NULL
            )
            """
        )

        # Ensure name column exists if upgrading an existing user_states table
        cols = {row[1] for row in conn.execute("PRAGMA table_info(user_states)").fetchall()}
        if "name" not in cols:
            conn.execute("ALTER TABLE user_states ADD COLUMN name TEXT NOT NULL DEFAULT ''")

        conn.execute(
            """
            INSERT INTO general_data (key, payload, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT(key) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at
            """,
            ("catalog", json.dumps(general), now_iso()),
        )
        conn.commit()


def load_general_data() -> dict:
    _ensure_db_ready()
    with DB_LOCK, sqlite3.connect(DB_PATH) as conn:
        row = conn.execute("SELECT payload FROM general_data WHERE key = 'catalog'").fetchone()
        if row:
            return json.loads(row[0])
    return get_general_data()


def _py_to_fs(val):
    if val is None:
        return {"nullValue": None}
    if isinstance(val, bool):
        return {"booleanValue": val}
    if isinstance(val, int):
        return {"integerValue": str(val)}
    if isinstance(val, float):
        return {"doubleValue": val}
    if isinstance(val, str):
        return {"stringValue": val}
    if isinstance(val, list):
        return {"arrayValue": {"values": [_py_to_fs(v) for v in val]}}
    if isinstance(val, dict):
        return {"mapValue": {"fields": {str(k): _py_to_fs(v) for k, v in val.items()}}}
    return {"stringValue": str(val)}


def _fs_to_py(node):
    if not isinstance(node, dict):
        return node
    if "nullValue" in node:
        return None
    if "booleanValue" in node:
        return bool(node["booleanValue"])
    if "integerValue" in node:
        return int(node["integerValue"])
    if "doubleValue" in node:
        return float(node["doubleValue"])
    if "stringValue" in node:
        return str(node["stringValue"])
    if "arrayValue" in node:
        return [_fs_to_py(v) for v in node["arrayValue"].get("values", [])]
    if "mapValue" in node:
        return {k: _fs_to_py(v) for k, v in node["mapValue"].get("fields", {}).items()}
    return None


def _fs_load_user(uid: str, id_token: str) -> dict | None:
    if not id_token or uid.startswith("local_"):
        return None
    proj = (get_firebase_web_config().get("config") or {}).get("projectId") or ""
    if not proj:
        return None
    url = f"https://firestore.googleapis.com/v1/projects/{proj}/databases/(default)/documents/users/{urllib.parse.quote(uid)}"
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {id_token}"})
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            doc = json.loads(resp.read().decode("utf-8"))
        fields = doc.get("fields") or {}
        st_node = fields.get("state")
        if st_node:
            return _fs_to_py(st_node)
    except Exception:
        return None
    return None


def _fs_save_user(uid: str, id_token: str, user_state: dict) -> None:
    if not IS_VERCEL or not id_token or uid.startswith("local_"):
        return
    proj = (get_firebase_web_config().get("config") or {}).get("projectId") or ""
    if not proj:
        return
    profile = user_state.get("profile", {})
    fields = {
        "uid": _py_to_fs(uid),
        "name": _py_to_fs(profile.get("name", "")),
        "email": _py_to_fs(profile.get("email", "")),
        "displayName": _py_to_fs(profile.get("name", "")),
        "photoURL": _py_to_fs(profile.get("avatar", "")),
        "updatedAtMs": _py_to_fs(int(time.time() * 1000)),
        "state": _py_to_fs(user_state),
    }
    url = f"https://firestore.googleapis.com/v1/projects/{proj}/databases/(default)/documents/users/{urllib.parse.quote(uid)}"
    req = urllib.request.Request(
        url,
        data=json.dumps({"fields": fields}).encode("utf-8"),
        method="PATCH",
        headers={"Authorization": f"Bearer {id_token}", "Content-Type": "application/json"},
    )
    try:
        urllib.request.urlopen(req, timeout=5).read()
    except Exception:
        pass


def strip_general_from_user_state(state: dict, uid: str, user_info: dict | None = None) -> dict:
    """Return a clean copy containing only this user's own data (zero shared catalog copies)."""
    clean = copy.deepcopy(state)
    clean.pop("general", None)
    clean.pop("discoverPeople", None)
    clean["uid"] = uid

    info = user_info or {}
    profile = clean.setdefault("profile", {})
    profile["uid"] = uid
    if info.get("email") and not profile.get("email"):
        profile["email"] = str(info["email"]).strip()
    if info.get("displayName") and profile.get("name", "Athlete") in ("", "Athlete"):
        profile["name"] = str(info["displayName"]).strip()
    if info.get("photoURL") and not profile.get("avatar"):
        profile["avatar"] = str(info["photoURL"]).strip()

    profile.setdefault("handle", "@athlete")
    profile.setdefault("status", "Available")
    profile.setdefault("focuses", ["gym", "nutrition", "habits"])
    profile.setdefault("privacy", "friends")
    profile.setdefault("goalObjective", "Maintain")
    profile.setdefault(
        "targets",
        {"kcal": 2200, "protein": 160, "carbs": 210, "fats": 65, "waterLiters": 3.0},
    )
    profile.setdefault("stats", {"streakDays": 0, "workoutsTotal": 0})

    nutrition = clean.setdefault("nutrition", {})
    nutrition.pop("quickAdds", None)
    today_str = date.today().isoformat()
    nutrition.setdefault("selectedDate", today_str)
    nutrition.setdefault("savedMeals", [])
    days = nutrition.setdefault("days", {})
    if today_str not in days:
        days[today_str] = {"waterLiters": 0.0, "meals": []}

    workouts = clean.setdefault("workouts", {})
    # Persist ONLY custom user templates (never duplicate read-only general templates)
    raw_templates = workouts.get("templates") or []
    workouts["templates"] = [copy.deepcopy(t) for t in raw_templates if not t.get("isGeneral")]
    workouts.setdefault("history", [])
    workouts.setdefault("exerciseHistory", {})
    workouts.setdefault("scheduledTemplateId", "tpl-push")

    trackers = clean.setdefault("trackers", {})
    trackers.setdefault("habits", [])
    trackers.setdefault(
        "pagesRead",
        {"value": 0, "target": 30, "bookTitle": "", "bookProgressLabel": "", "tags": ["metrics"]},
    )
    trackers.setdefault("sleep", {"hours": 0, "minutes": 0, "energy": 0, "tags": ["metrics"]})
    trackers.setdefault(
        "bodyweight",
        {"privacy": "just_me", "unit": "kg", "entries": [], "tags": ["metrics"]},
    )
    trackers.setdefault("custom", [])

    clean.setdefault("friends", [])
    clean.setdefault("feed", [])
    return clean


def _sync_directory_entry(conn: sqlite3.Connection, uid: str, user_state: dict) -> None:
    """Expose authenticated / named non-private real users in directory (never fake accounts)."""
    profile = user_state.get("profile", {})
    privacy = profile.get("privacy", "friends")
    name = (profile.get("name") or "").strip()
    is_visible = bool(uid) and privacy != "just_me" and name not in ("", "Athlete")
    if not is_visible:
        conn.execute("DELETE FROM user_directory WHERE uid = ?", (uid,))
        return

    stats = profile.get("stats", {})
    conn.execute(
        """
        INSERT INTO user_directory (uid, name, handle, email, avatar, privacy, workouts_total, streak_days, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(uid) DO UPDATE SET
            name = excluded.name,
            handle = excluded.handle,
            email = excluded.email,
            avatar = excluded.avatar,
            privacy = excluded.privacy,
            workouts_total = excluded.workouts_total,
            streak_days = excluded.streak_days,
            updated_at = excluded.updated_at
        """,
        (
            uid,
            name,
            profile.get("handle") or "@athlete",
            profile.get("email") or "",
            profile.get("avatar") or "",
            privacy,
            int(stats.get("workoutsTotal", 0) or 0),
            int(stats.get("streakDays", 0) or 0),
            now_iso(),
        ),
    )


def _build_friend_snapshot(other_state: dict, is_friend: bool = False) -> dict:
    """Build a privacy-respecting real user snapshot from another user's state."""
    p = other_state.get("profile", {})
    uid = p.get("uid") or other_state.get("uid") or ""
    name = (p.get("name") or "Athlete").strip()
    first_name = (name.split() or ["Athlete"])[0]
    stats = p.get("stats", {})
    streak_days = int(stats.get("streakDays", 0) or 0)
    workouts_total = int(stats.get("workoutsTotal", 0) or 0)

    tr = other_state.get("trackers", {})
    habits = tr.get("habits", [])
    done_count = sum(1 for h in habits if h.get("done"))
    routine_timeline = [
        {
            "time": "Today",
            "title": h.get("title", "Habit"),
            "status": "done" if h.get("done") else "upcoming",
            "detail": f"{int(h.get('streak', 0) or 0)}d streak",
        }
        for h in habits[:6]
    ]

    shared_trackers = []
    pages = tr.get("pagesRead", {})
    if int(pages.get("value", 0) or 0) > 0:
        shared_trackers.append({
            "title": pages.get("title") or "Pages read",
            "meta": f"Goal {pages.get('target', 30)}/day",
            "value": f"{pages.get('value', 0)} pg",
        })
    for c in tr.get("custom", []):
        if c.get("privacy", "friends") != "just_me":
            shared_trackers.append({
                "title": c.get("title", "Tracker"),
                "meta": c.get("kind", "checkin").capitalize(),
                "value": f"{c.get('value', 0)} {c.get('unit', '')}".strip() if c.get("kind") == "counter" else ("Done" if c.get("done") else "Pending"),
            })

    today_str = date.today().isoformat()
    today_meals = other_state.get("nutrition", {}).get("days", {}).get(today_str, {}).get("meals", [])
    targets = p.get("targets", {})
    nut_summary = {
        "kcal": sum(int(m.get("kcal", 0) or 0) for m in today_meals),
        "targetKcal": int(targets.get("kcal", 2200) or 2200),
        "protein": sum(int(m.get("protein", 0) or 0) for m in today_meals),
        "carbs": sum(int(m.get("carbs", 0) or 0) for m in today_meals),
        "fats": sum(int(m.get("fats", 0) or 0) for m in today_meals),
        "meals": [
            {
                "time": m.get("time", ""),
                "title": m.get("title", "Meal"),
                "kcal": int(m.get("kcal", 0) or 0),
                "protein": int(m.get("protein", 0) or 0),
                "image": m.get("image"),
            }
            for m in today_meals[-4:]
        ],
    }

    user_splits = [
        {"title": t.get("title", "Split"), "detail": t.get("subtitle", "")}
        for t in (other_state.get("workouts", {}).get("templates") or [])
    ]
    recent_prs = sum(int(h.get("prs", 0) or 0) for h in (other_state.get("workouts", {}).get("history") or [])[:5])

    macro_pct = round(min(100, (nut_summary["kcal"] / max(1, nut_summary["targetKcal"])) * 100)) if nut_summary["kcal"] > 0 else 0
    return {
        "id": uid,
        "name": name,
        "firstName": first_name,
        "handle": p.get("handle") or "@athlete",
        "avatar": p.get("avatar") or "",
        "isFriend": is_friend,
        "activeNow": p.get("status") == "Training" or bool(other_state.get("workouts", {}).get("activeWorkout")),
        "shortStatus": "Training" if p.get("status") == "Training" else (f"{streak_days}d streak" if streak_days > 0 else "On Represent"),
        "bio": f"Training on Represent · {workouts_total} workouts logged",
        "ringColor": "coral" if streak_days > 0 else "default",
        "stats": {
            "workouts": str(workouts_total),
            "streak": f"{streak_days}d",
            "weeklyPrs": str(recent_prs),
            "macroHit": f"{macro_pct}%",
        },
        "routineProgress": {"completed": done_count, "total": len(habits)},
        "routineTimeline": routine_timeline,
        "splits": user_splits,
        "sharedTrackers": shared_trackers,
        "nutrition": nut_summary,
    }


def _refresh_connected_friends(conn: sqlite3.Connection, friends: list[dict]) -> None:
    """Refresh live data on connected real-user friends (respecting privacy)."""
    for idx, f in enumerate(friends or []):
        fid = f.get("id")
        if not fid:
            continue
        row = conn.execute("SELECT payload FROM user_states WHERE uid = ?", (fid,)).fetchone()
        if not row:
            continue
        other = json.loads(row[0])
        if other.get("profile", {}).get("privacy") == "just_me":
            continue
        snap = _build_friend_snapshot(other, is_friend=bool(f.get("isFriend", True)))
        snap["nudged"] = bool(f.get("nudged", False))
        snap["cheered"] = bool(f.get("cheered", False))
        friends[idx] = snap


def _fetch_directory_for_user(conn: sqlite3.Connection, uid: str, current_friends: list[dict]) -> list[dict]:
    friend_ids = {f.get("id") for f in (current_friends or []) if f.get("isFriend")}
    rows = conn.execute(
        """
        SELECT d.uid, s.payload
        FROM user_directory d
        LEFT JOIN user_states s ON s.uid = d.uid
        WHERE d.uid != ? AND d.privacy != 'just_me'
        ORDER BY d.updated_at DESC
        LIMIT 30
        """,
        (uid,),
    ).fetchall()
    result = []
    for row_uid, payload_json in rows:
        if row_uid in friend_ids or not payload_json:
            continue
        other_state = json.loads(payload_json)
        if other_state.get("profile", {}).get("privacy") == "just_me":
            continue
        result.append(_build_friend_snapshot(other_state, is_friend=False))
    return result


def load_user_state(uid: str, user_info: dict | None = None, create_if_missing: bool = True) -> dict:
    """Load merged state (general catalog + strict user state) for the specific UID."""
    _ensure_db_ready()
    clean_uid = sanitize_uid(uid)
    if not clean_uid:
        raise ValueError("Missing valid uid")
    general = load_general_data()
    id_token = (user_info or {}).get("idToken", "")

    with DB_LOCK, sqlite3.connect(DB_PATH) as conn:
        row = conn.execute("SELECT payload FROM user_states WHERE uid = ?", (clean_uid,)).fetchone()
        if not row:
            fs_state = _fs_load_user(clean_uid, id_token) if IS_VERCEL else None
            info = dict(user_info or {})
            info["uid"] = clean_uid
            raw_seed = fs_state if isinstance(fs_state, dict) else get_clean_user_state(info)
            user_state = strip_general_from_user_state(raw_seed, clean_uid, info)
            if create_if_missing:
                conn.execute(
                    "INSERT INTO user_states (uid, name, email, payload, updated_at) VALUES (?, ?, ?, ?, ?)",
                    (
                        clean_uid,
                        user_state["profile"].get("name", ""),
                        user_state["profile"].get("email", ""),
                        json.dumps(user_state),
                        now_iso(),
                    ),
                )
                _sync_directory_entry(conn, clean_uid, user_state)
                conn.commit()
        else:
            user_state = strip_general_from_user_state(json.loads(row[0]), clean_uid, user_info)
        _refresh_connected_friends(conn, user_state.get("friends", []))
        discover = _fetch_directory_for_user(conn, clean_uid, user_state.get("friends", []))

    merged = merge_general_and_user_state(general, user_state)
    merged["discoverPeople"] = discover
    return merged


def save_user_state(state: dict, uid: str, user_info: dict | None = None) -> dict:
    """Persist ONLY this user's own state under their uid/name/email, return merged view."""
    _ensure_db_ready()
    clean_uid = sanitize_uid(uid)
    if not clean_uid:
        raise ValueError("Missing valid uid")
    user_state = strip_general_from_user_state(state, clean_uid, user_info)
    name = (user_state.get("profile", {}).get("name") or "").strip()
    email = (user_state.get("profile", {}).get("email") or "").strip()
    general = load_general_data()
    id_token = (user_info or {}).get("idToken", "")

    with DB_LOCK, sqlite3.connect(DB_PATH) as conn:
        conn.execute(
            """
            INSERT INTO user_states (uid, name, email, payload, updated_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(uid) DO UPDATE SET
                name = excluded.name,
                email = excluded.email,
                payload = excluded.payload,
                updated_at = excluded.updated_at
            """,
            (clean_uid, name, email, json.dumps(user_state), now_iso()),
        )
        _sync_directory_entry(conn, clean_uid, user_state)
        _refresh_connected_friends(conn, user_state.get("friends", []))
        discover = _fetch_directory_for_user(conn, clean_uid, user_state.get("friends", []))
        conn.commit()

    _fs_save_user(clean_uid, id_token, user_state)
    merged = merge_general_and_user_state(general, user_state)
    merged["discoverPeople"] = discover
    return merged


def mutate_user_state(mutator, uid: str, user_info: dict | None = None) -> dict:
    """Atomically load, mutate, persist, and return merged state for one user."""
    _ensure_db_ready()
    clean_uid = sanitize_uid(uid)
    if not clean_uid:
        raise ValueError("Missing valid uid")
    general = load_general_data()
    id_token = (user_info or {}).get("idToken", "")

    with DB_LOCK, sqlite3.connect(DB_PATH) as conn:
        row = conn.execute("SELECT payload FROM user_states WHERE uid = ?", (clean_uid,)).fetchone()
        if row:
            raw_user = json.loads(row[0])
        else:
            fs_state = _fs_load_user(clean_uid, id_token) if IS_VERCEL else None
            info = dict(user_info or {})
            info["uid"] = clean_uid
            raw_user = fs_state if isinstance(fs_state, dict) else get_clean_user_state(info)

        user_state = strip_general_from_user_state(raw_user, clean_uid, user_info)
        # Provide merged view during mutation so mutator can inspect general templates & directory
        working = merge_general_and_user_state(general, user_state)
        working["discoverPeople"] = _fetch_directory_for_user(conn, clean_uid, user_state.get("friends", []))
        mutator(working)

        clean_after = strip_general_from_user_state(working, clean_uid, user_info)
        name = (clean_after.get("profile", {}).get("name") or "").strip()
        email = (clean_after.get("profile", {}).get("email") or "").strip()

        conn.execute(
            """
            INSERT INTO user_states (uid, name, email, payload, updated_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(uid) DO UPDATE SET
                name = excluded.name,
                email = excluded.email,
                payload = excluded.payload,
                updated_at = excluded.updated_at
            """,
            (clean_uid, name, email, json.dumps(clean_after), now_iso()),
        )
        _sync_directory_entry(conn, clean_uid, clean_after)
        _refresh_connected_friends(conn, clean_after.get("friends", []))
        discover = _fetch_directory_for_user(conn, clean_uid, clean_after.get("friends", []))
        conn.commit()

    _fs_save_user(clean_uid, id_token, clean_after)
    merged = merge_general_and_user_state(general, clean_after)
    merged["discoverPeople"] = discover
    return merged


def _touch_daily_streak(state: dict) -> None:
    """Increment streakDays from 0 -> 1 on first activity if currently 0."""
    stats = state.setdefault("profile", {}).setdefault("stats", {"streakDays": 0, "workoutsTotal": 0})
    if int(stats.get("streakDays", 0) or 0) <= 0:
        stats["streakDays"] = 1


class RepresentHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def address_string(self) -> str:
        return self.client_address[0]

    def log_message(self, format: str, *args) -> None:
        return

    def _uid(self) -> str:
        return sanitize_uid(self.headers.get("X-Represent-Uid") or self.headers.get("X-Pace-Uid"))

    def _require_uid(self) -> str | None:
        uid = self._uid()
        if not uid:
            self._send_json(
                {"error": "Authentication required: X-Represent-Uid header missing.", "code": "AUTH_REQUIRED"},
                status=401,
            )
            return None
        return uid

    def _user_info(self) -> dict:
        return {
            "uid": self._uid(),
            "email": (self.headers.get("X-Represent-Email") or self.headers.get("X-Pace-Email") or "").strip(),
            "displayName": (self.headers.get("X-Represent-Name") or self.headers.get("X-Pace-Name") or "").strip(),
            "photoURL": (self.headers.get("X-Represent-Photo") or self.headers.get("X-Pace-Photo") or "").strip(),
            "idToken": (self.headers.get("X-Firebase-Token") or "").strip(),
        }

    def _load(self) -> dict:
        return load_user_state(self._uid(), self._user_info())

    def _save(self, state: dict) -> dict:
        return save_user_state(state, self._uid(), self._user_info())

    def _mutate(self, mutator) -> dict:
        return mutate_user_state(mutator, self._uid(), self._user_info())

    def _send_json(self, data: dict | list, status: int = 200) -> None:
        raw = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def _read_json_body(self) -> dict:
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8")
        return json.loads(raw) if raw.strip() else {}

    def _serve_static(self, req_path: str) -> None:
        clean_path = req_path.split("?", 1)[0]
        if clean_path in ("/", ""):
            clean_path = "/index.html"
        target = (STATIC_DIR / clean_path.lstrip("/")).resolve()
        if not str(target).startswith(str(STATIC_DIR.resolve())) or not target.is_file():
            if Path(clean_path).suffix == "":
                target = STATIC_DIR / "index.html"
            else:
                self.send_error(404, "Not found")
                return

        ctype, _ = mimetypes.guess_type(str(target))
        if target.suffix == ".js":
            ctype = "application/javascript"
        elif target.suffix == ".css":
            ctype = "text/css"
        elif target.suffix == ".svg":
            ctype = "image/svg+xml"
        elif not ctype:
            ctype = "application/octet-stream"

        data = target.read_bytes()
        self.send_response(200)
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
            self.send_header("Content-Type", f"{ctype}; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
        else:
            self.send_header("Content-Type", ctype)
            self.send_header("Cache-Control", "public, max-age=3600")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:
        path = urllib.parse.urlparse(self.path).path
        if path == "/favicon.ico":
            svg = b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#090909"/><circle cx="16" cy="16" r="7" fill="none" stroke="#FF4D2E" stroke-width="3.5"/></svg>'
            self.send_response(200)
            self.send_header("Content-Type", "image/svg+xml")
            self.send_header("Content-Length", str(len(svg)))
            self.send_header("Cache-Control", "public, max-age=86400")
            self.end_headers()
            self.wfile.write(svg)
            return
        if path == "/api/health":
            self._send_json({"ok": True, "ai": get_ai_status(), "generalCatalogVersion": 2, "runtime": "vercel" if IS_VERCEL else "local"})
            return
        if path == "/api/firebase-config":
            self._send_json(get_firebase_web_config())
            return
        if path == "/api/nutrition/status":
            self._send_json(get_ai_status())
            return
        if path == "/api/general":
            self._send_json({"general": load_general_data()})
            return
        if path == "/api/state":
            if not self._require_uid():
                return
            self._send_json(self._load())
            return
        if path == "/api/friends/directory":
            uid = self._require_uid()
            if not uid:
                return
            state = self._load()
            self._send_json({"discoverPeople": state.get("discoverPeople", [])})
            return
        if path.startswith("/api/"):
            self._send_json({"error": "Endpoint not found"}, status=404)
            return
        self._serve_static(path)

    def do_PUT(self) -> None:
        path = urllib.parse.urlparse(self.path).path
        if not self._require_uid():
            return
        try:
            body = self._read_json_body()
        except Exception:
            self._send_json({"error": "Invalid JSON"}, status=400)
            return
        if path == "/api/state":
            self._send_json(self._save(body))
            return
        self._send_json({"error": "Endpoint not found"}, status=404)

    def do_PATCH(self) -> None:
        path = urllib.parse.urlparse(self.path).path
        if not self._require_uid():
            return
        try:
            body = self._read_json_body()
        except Exception:
            self._send_json({"error": "Invalid JSON"}, status=400)
            return

        if path == "/api/profile":
            def update_profile(state: dict):
                p = state["profile"]
                was_complete = bool(p.get("onboardingComplete", False))
                for key in (
                    "name",
                    "handle",
                    "status",
                    "avatar",
                    "focuses",
                    "privacy",
                    "onboardingComplete",
                    "onboardingStep",
                    "goalObjective",
                ):
                    if key in body:
                        p[key] = body[key]
                if "targets" in body and isinstance(body["targets"], dict):
                    p["targets"].update(body["targets"])
                if not was_complete and bool(p.get("onboardingComplete")) and not body.get("skipStarterHabits"):
                    if not state["trackers"].get("habits"):
                        state["trackers"]["habits"] = get_starter_habits_for_focuses(p.get("focuses"))

            self._send_json(self._mutate(update_profile))
            return

        if path.startswith("/api/nutrition/meals/"):
            meal_id = path.split("/api/nutrition/meals/", 1)[1]
            def edit_meal(state: dict):
                for day_data in state.get("nutrition", {}).get("days", {}).values():
                    for meal in day_data.get("meals", []):
                        if meal.get("id") == meal_id:
                            for field in ("title", "category", "kcal", "protein", "carbs", "fats", "totalWeightG", "ingredients", "goalNote"):
                                if field in body:
                                    meal[field] = body[field]
                            return

            self._send_json(self._mutate(edit_meal))
            return

        if path == "/api/workouts/active":
            def update_active(state: dict):
                if body.get("scheduledTemplateId"):
                    state["workouts"]["scheduledTemplateId"] = body["scheduledTemplateId"]
                if "activeWorkout" in body:
                    state["workouts"]["activeWorkout"] = body["activeWorkout"]
                elif "exercises" in body or "elapsedSeconds" in body or "restRemaining" in body or "restRemainingSeconds" in body:
                    state["workouts"]["activeWorkout"] = body

            self._send_json(self._mutate(update_active))
            return

        if path.startswith("/api/trackers/"):
            tracker_id = path.split("/api/trackers/", 1)[1]
            def update_tracker(state: dict):
                tr = state["trackers"]
                if tracker_id == "pages":
                    if "delta" in body:
                        val = max(0, int(tr["pagesRead"].get("value", 0)) + int(body["delta"]))
                    else:
                        val = max(0, int(body.get("value", tr["pagesRead"].get("value", 0))))
                    tr["pagesRead"]["value"] = val
                    if "target" in body:
                        tr["pagesRead"]["target"] = max(1, int(body["target"]))
                    if "bookTitle" in body:
                        tr["pagesRead"]["bookTitle"] = body["bookTitle"]
                    if "bookProgressLabel" in body:
                        tr["pagesRead"]["bookProgressLabel"] = body["bookProgressLabel"]
                    for h in tr["habits"]:
                        if h["id"] in ("habit-reading",):
                            done = val >= tr["pagesRead"]["target"]
                            h["done"] = done
                            dots = list(h.get("dots") or [False] * 28)
                            dots[-1] = done
                            h["dots"] = dots
                            h["streak"] = compute_streak(dots)
                    if val > 0:
                        _touch_daily_streak(state)
                elif tracker_id == "sleep":
                    for k in ("hours", "minutes", "energy"):
                        if k in body:
                            tr["sleep"][k] = int(body[k])
                    if tr["sleep"].get("hours", 0) > 0 or tr["sleep"].get("energy", 0) > 0:
                        _touch_daily_streak(state)
                elif tracker_id == "bodyweight":
                    if "privacy" in body:
                        tr["bodyweight"]["privacy"] = body["privacy"]
                    raw_kg = body.get("kg") if "kg" in body else body.get("weightKg")
                    if raw_kg is not None:
                        weight = round(float(raw_kg), 1)
                        entry_date = body.get("date") or date.today().isoformat()
                        entries = tr["bodyweight"].setdefault("entries", [])
                        existing = next((e for e in entries if e["date"] == entry_date), None)
                        if existing:
                            existing["kg"] = weight
                            existing["weightKg"] = weight
                        else:
                            entries.append({"date": entry_date, "kg": weight, "weightKg": weight})
                        entries.sort(key=lambda e: e["date"])
                        tr["bodyweight"]["entries"] = entries[-30:]
                        _touch_daily_streak(state)
                else:
                    for item in tr.get("custom", []):
                        if item["id"] == tracker_id:
                            for k in ("done", "streak", "value", "rating", "privacy", "title", "target", "timerSeconds", "initialTimerSeconds"):
                                if k in body:
                                    item[k] = body[k]
                            if item.get("done") or (item.get("value", 0) or 0) > 0:
                                _touch_daily_streak(state)
                            break
                    for h in tr.get("habits", []):
                        if h["id"] == tracker_id:
                            if "title" in body:
                                h["title"] = body["title"]
                            if "subtitle" in body:
                                h["subtitle"] = body["subtitle"]
                            break

            self._send_json(self._mutate(update_tracker))
            return

        self._send_json({"error": "Endpoint not found"}, status=404)

    def do_POST(self) -> None:
        path = urllib.parse.urlparse(self.path).path
        try:
            body = self._read_json_body()
        except Exception:
            self._send_json({"error": "Invalid JSON"}, status=400)
            return

        if path == "/api/auth/sync":
            _ensure_db_ready()
            uid = sanitize_uid(body.get("uid") or self._uid())
            if not uid:
                self._send_json({"error": "Missing user uid for auth sync"}, status=400)
                return
            info = {
                "uid": uid,
                "email": (body.get("email") or self._user_info().get("email") or "").strip(),
                "displayName": (body.get("displayName") or self._user_info().get("displayName") or "").strip(),
                "photoURL": (body.get("photoURL") or self._user_info().get("photoURL") or "").strip(),
                "idToken": (body.get("idToken") or self._user_info().get("idToken") or "").strip(),
            }
            remote_state = body.get("remoteState")
            remote_ms = int(body.get("remoteUpdatedAtMs") or 0)
            if not remote_state and IS_VERCEL and info["idToken"]:
                fs_remote = _fs_load_user(uid, info["idToken"])
                if isinstance(fs_remote, dict):
                    remote_state = fs_remote
                    remote_ms = int(time.time() * 1000)
            with DB_LOCK, sqlite3.connect(DB_PATH) as conn:
                row = conn.execute("SELECT payload, updated_at FROM user_states WHERE uid = ?", (uid,)).fetchone()
                local_state = strip_general_from_user_state(json.loads(row[0]), uid, info) if row else None
                local_ms = 0
                if row and row[1]:
                    try:
                        local_ms = int(datetime.fromisoformat(row[1].replace("Z", "+00:00")).timestamp() * 1000)
                    except Exception:
                        local_ms = 0

            if remote_state and (not local_state or remote_ms > local_ms):
                synced = strip_general_from_user_state(remote_state, uid, info)
                result = save_user_state(synced, uid, info)
                self._send_json({"state": result, "source": "firestore", "syncedFrom": "firestore"})
                return

            if local_state:
                if info["email"] and not local_state["profile"].get("email"):
                    local_state["profile"]["email"] = info["email"]
                if info["displayName"] and local_state["profile"].get("name", "Athlete") in ("", "Athlete"):
                    local_state["profile"]["name"] = info["displayName"]
                if info["photoURL"] and not local_state["profile"].get("avatar"):
                    local_state["profile"]["avatar"] = info["photoURL"]
                result = save_user_state(local_state, uid, info)
                self._send_json({"state": result, "source": "sqlite", "syncedFrom": "sqlite"})
                return

            fresh = get_clean_user_state(info)
            result = save_user_state(fresh, uid, info)
            self._send_json({"state": result, "source": "new_user", "syncedFrom": "new_user"})
            return

        if not self._require_uid():
            return

        if path == "/api/reset":
            uid = self._uid()
            info = self._user_info()
            clean = get_clean_user_state(info)
            saved = save_user_state(clean, uid, info)
            self._send_json(saved)
            return

        if path == "/api/nutrition/analyze":
            state = self._load()
            result = analyze_nutrition(body, state)
            self._send_json(result)
            return

        if path == "/api/nutrition/coach":
            state = self._load()
            result = generate_coach_insights(body, state)
            date_key = body.get("date") or date.today().isoformat()

            def store_insight(st: dict):
                st.setdefault("nutrition", {})["aiCoachInsight"] = {
                    "date": date_key,
                    "insights": result.get("insights", []),
                    "reply": result.get("reply", ""),
                    "source": result.get("source", "local_estimator"),
                    "model": result.get("model", ""),
                    "updatedAt": now_iso(),
                }

            self._mutate(store_insight)
            self._send_json(result)
            return

        if path == "/api/nutrition/saved":
            def toggle_saved_meal(state: dict):
                saved = state["nutrition"].setdefault("savedMeals", [])
                tpl_id = body.get("id")
                title = (body.get("title") or "").strip()
                existing_idx = next(
                    (i for i, m in enumerate(saved) if (tpl_id and m.get("id") == tpl_id) or (title and m.get("title", "").lower() == title.lower())),
                    None,
                )
                if body.get("remove") and existing_idx is not None:
                    saved.pop(existing_idx)
                    return
                if existing_idx is not None and body.get("toggle"):
                    saved.pop(existing_idx)
                    return
                if existing_idx is None and title:
                    saved.insert(
                        0,
                        {
                            "id": make_id("saved"),
                            "title": title,
                            "category": body.get("category") or "Meal",
                            "kcal": int(body.get("kcal", 0)),
                            "protein": int(body.get("protein", 0)),
                            "carbs": int(body.get("carbs", 0)),
                            "fats": int(body.get("fats", 0)),
                            "totalWeightG": int(body.get("totalWeightG", 250)),
                            "image": body.get("image"),
                            "emoji": body.get("emoji") or "🍽️",
                            "goalNote": body.get("goalNote") or "",
                            "ingredients": body.get("ingredients") or [],
                        },
                    )

            self._send_json(self._mutate(toggle_saved_meal))
            return

        if path == "/api/nutrition/meals":
            def add_meal(state: dict):
                day_key = body.get("date") or date.today().isoformat()
                days = state["nutrition"].setdefault("days", {})
                day_data = days.setdefault(day_key, {"waterLiters": 0.0, "meals": []})
                meal_title = (body.get("title") or "Logged Meal").strip()
                meal = {
                    "id": make_id("meal"),
                    "time": body.get("time") or datetime.now().strftime("%I:%M %p").lstrip("0"),
                    "category": body.get("category") or "Meal",
                    "title": meal_title,
                    "kcal": int(body.get("kcal", 0)),
                    "protein": int(body.get("protein", 0)),
                    "carbs": int(body.get("carbs", 0)),
                    "fats": int(body.get("fats", 0)),
                    "totalWeightG": int(body.get("totalWeightG", 250)),
                    "ingredients": body.get("ingredients") or [],
                    "goalNote": body.get("goalNote") or "",
                    "emoji": body.get("emoji") or "🍽️",
                    "saved": bool(body.get("saved", False)),
                    "image": body.get("image"),
                    "reactions": 0,
                    "userReacted": False,
                }
                day_data.setdefault("meals", []).append(meal)
                state["nutrition"]["selectedDate"] = day_key
                _touch_daily_streak(state)

                if meal["saved"]:
                    saved = state["nutrition"].setdefault("savedMeals", [])
                    if not any(s.get("title", "").lower() == meal_title.lower() for s in saved):
                        saved.insert(0, {
                            "id": make_id("saved"),
                            "title": meal_title,
                            "category": meal["category"],
                            "kcal": meal["kcal"],
                            "protein": meal["protein"],
                            "carbs": meal["carbs"],
                            "fats": meal["fats"],
                            "totalWeightG": meal["totalWeightG"],
                            "image": meal["image"],
                            "emoji": meal["emoji"],
                            "goalNote": meal["goalNote"],
                            "ingredients": meal["ingredients"],
                        })

                habit_id = body.get("habitId")
                if habit_id:
                    for h in state["trackers"].get("habits", []):
                        if h["id"] == habit_id:
                            h["done"] = True
                            dots = list(h.get("dots") or [False] * 28)
                            dots[-1] = True
                            h["dots"] = dots
                            h["streak"] = compute_streak(dots)

                if body.get("shareToFriends") and state["profile"].get("privacy") != "just_me":
                    p = state["profile"]
                    state["feed"].insert(
                        0,
                        {
                            "id": make_id("post"),
                            "friendId": p.get("uid") or None,
                            "authorName": p["name"],
                            "authorAvatar": p["avatar"],
                            "timeAgo": "Just now",
                            "category": "meals",
                            "locationLabel": "Nutrition",
                            "badge": "MACRO HIT",
                            "title": f"{meal['title']} · {meal['kcal']} kcal",
                            "caption": meal.get("goalNote") or "Logged a balanced meal toward daily targets.",
                            "image": meal.get("image") or "/assets/meals/chicken_sweet_potato.png",
                            "stats": [
                                {"label": "Calories", "value": f"{meal['kcal']} kcal"},
                                {"label": "Protein", "value": f"{meal['protein']} g"},
                                {"label": "Carbs / Fats", "value": f"{meal['carbs']}g / {meal['fats']}g"},
                            ],
                            "reactions": {"fire": 0, "thumbsUp": 0, "userFire": False, "userThumbsUp": False},
                            "bookmarked": False,
                            "comments": [],
                        },
                    )

            self._send_json(self._mutate(add_meal), status=201)
            return

        if path.startswith("/api/nutrition/meals/") and path.endswith("/react"):
            meal_id = path.split("/api/nutrition/meals/", 1)[1].rsplit("/react", 1)[0]
            def react_meal(state: dict):
                for day_data in state.get("nutrition", {}).get("days", {}).values():
                    for meal in day_data.get("meals", []):
                        if meal["id"] == meal_id:
                            reacted = not meal.get("userReacted", False)
                            meal["userReacted"] = reacted
                            meal["reactions"] = max(0, int(meal.get("reactions", 0)) + (1 if reacted else -1))
                            return

            self._send_json(self._mutate(react_meal))
            return

        if path == "/api/nutrition/water":
            def update_water(state: dict):
                day_key = body.get("date") or date.today().isoformat()
                days = state["nutrition"].setdefault("days", {})
                day_data = days.setdefault(day_key, {"waterLiters": 0.0, "meals": []})
                if "waterLiters" in body:
                    day_data["waterLiters"] = round(max(0.0, min(6.0, float(body["waterLiters"]))), 2)
                else:
                    delta = float(body.get("delta", 0.25))
                    day_data["waterLiters"] = round(max(0.0, min(6.0, float(day_data.get("waterLiters", 0)) + delta)), 2)

            self._send_json(self._mutate(update_water))
            return

        if path == "/api/workouts/start":
            def start_workout(state: dict):
                tpl_id = body.get("templateId") or state["workouts"].get("scheduledTemplateId")
                tpls = state["workouts"].get("templates", [])
                tpl = next((t for t in tpls if t["id"] == tpl_id), None)
                if not tpl and tpls:
                    tpl = tpls[0]
                if not tpl:
                    tpl = {
                        "id": "tpl-custom",
                        "title": "Custom Workout",
                        "estimatedMinutes": 45,
                        "exercises": [],
                    }
                ex_hist = state["workouts"].get("exerciseHistory", {})
                exercises = []
                for ex in tpl.get("exercises", []):
                    hist_entries = ex_hist.get(ex["name"], [])
                    best_entry = None
                    best_score = float(ex.get("bestVolumeScore", 0) or 0)
                    for he in hist_entries:
                        sc = float(he.get("bestScore", 0) or 0)
                        if sc <= 0 and "kg" in str(he.get("best", "")):
                            m = re.search(r"(\d+(?:\.\d+)?)\s*kg\s*[×x*]\s*(\d+)", str(he.get("best", "")))
                            if m:
                                sc = float(m.group(1)) * int(m.group(2))
                        if sc >= best_score:
                            best_score = sc
                            best_entry = he
                    prev_best_label = best_entry.get("best") if best_entry else ex.get("previousBest", "No logs yet")
                    sets = [
                        {"weight": float(s["weight"]), "reps": int(s["reps"]), "done": False}
                        for s in ex.get("defaultSets", [])
                    ]
                    exercises.append(
                        {
                            "id": ex.get("id") or make_id("ex"),
                            "name": ex["name"],
                            "previousBest": prev_best_label,
                            "bestVolumeScore": round(best_score, 1),
                            "note": ex.get("note"),
                            "sets": sets,
                        }
                    )
                state["workouts"]["scheduledTemplateId"] = tpl["id"]
                state["workouts"]["activeWorkout"] = {
                    "id": make_id("wk"),
                    "templateId": tpl["id"],
                    "title": tpl["title"],
                    "startedAt": now_iso(),
                    "elapsedSeconds": 0,
                    "restRemaining": 0,
                    "restTotal": 120,
                    "activeExerciseIndex": 0,
                    "exercises": exercises,
                    "shareToFriends": state["profile"].get("privacy", "friends") != "just_me",
                }

            self._send_json(self._mutate(start_workout))
            return

        if path == "/api/workouts/finish":
            def finish_workout(state: dict):
                active = state["workouts"].get("activeWorkout")
                if not active:
                    return
                if isinstance(body.get("exercises"), list):
                    active["exercises"] = body["exercises"]
                duration = int(body.get("durationSeconds", active.get("elapsedSeconds", 0)))
                share = bool(body.get("shareToFriends", active.get("shareToFriends", True)))
                total_volume = 0.0
                prs_count = 0
                summary_exercises = []
                ex_hist = state["workouts"].setdefault("exerciseHistory", {})

                for ex in active.get("exercises", []):
                    done_sets = [s for s in ex.get("sets", []) if s.get("done")]
                    if not done_sets:
                        continue
                    best_set = max(done_sets, key=lambda s: float(s["weight"]) * int(s["reps"]))
                    best_score = float(best_set["weight"]) * int(best_set["reps"])
                    ex_vol = sum(float(s["weight"]) * int(s["reps"]) for s in done_sets)
                    total_volume += ex_vol
                    prev_score = float(ex.get("bestVolumeScore", 0))
                    is_pr = best_score > prev_score and best_score > 0
                    if is_pr:
                        prs_count += 1
                    w_val = best_set["weight"]
                    w_str = f"{int(w_val) if float(w_val).is_integer() else w_val} kg × {best_set['reps']}"
                    ex_hist.setdefault(ex["name"], []).append(
                        {
                            "date": date.today().isoformat(),
                            "best": w_str,
                            "bestScore": round(best_score, 1),
                            "volume": round(ex_vol),
                        }
                    )
                    summary_exercises.append(
                        {"name": ex["name"], "sets": [{"weight": s["weight"], "reps": s["reps"]} for s in done_sets]}
                    )

                record = {
                    "id": make_id("hist"),
                    "title": active["title"],
                    "date": date.today().isoformat(),
                    "durationSeconds": duration,
                    "volumeKg": round(total_volume),
                    "prs": prs_count,
                    "exercises": summary_exercises,
                }
                state["workouts"].setdefault("history", []).insert(0, record)
                state["workouts"]["activeWorkout"] = None

                stats = state.setdefault("profile", {}).setdefault("stats", {"streakDays": 0, "workoutsTotal": 0})
                stats["workoutsTotal"] = int(stats.get("workoutsTotal", 0) or 0) + 1
                _touch_daily_streak(state)

                for h in state["trackers"].get("habits", []):
                    if h["id"] == "habit-train":
                        h["done"] = True
                        dots = list(h.get("dots") or [False] * 28)
                        dots[-1] = True
                        h["dots"] = dots
                        h["streak"] = compute_streak(dots)

                if share and state["profile"].get("privacy") != "just_me":
                    p = state["profile"]
                    mins = max(1, round(duration / 60))
                    state["feed"].insert(
                        0,
                        {
                            "id": make_id("post"),
                            "friendId": p.get("uid") or None,
                            "authorName": p["name"],
                            "authorAvatar": p["avatar"],
                            "timeAgo": "Just now",
                            "category": "workouts",
                            "locationLabel": "Gym",
                            "badge": "PR" if prs_count > 0 else "",
                            "title": f"{active['title']}" + (f" · {prs_count} PR" if prs_count > 0 else ""),
                            "caption": body.get("caption") or "Session logged and feeling strong.",
                            "stats": [
                                {"label": "Volume", "value": f"{round(total_volume):,} kg"},
                                {"label": "Duration", "value": f"{mins} min"},
                                {"label": "Exercises", "value": str(len(summary_exercises))},
                            ],
                            "exercises": [f"{e['name']} · {len(e['sets'])} sets" for e in summary_exercises[:4]],
                            "reactions": {"fire": 0, "thumbsUp": 0, "userFire": False, "userThumbsUp": False},
                            "bookmarked": False,
                            "comments": [],
                        },
                    )

            self._send_json(self._mutate(finish_workout))
            return

        if path == "/api/workouts/cancel":
            def cancel_workout(state: dict):
                state["workouts"]["activeWorkout"] = None

            self._send_json(self._mutate(cancel_workout))
            return

        if path == "/api/workouts/templates":
            def create_template(state: dict):
                tpl = {
                    "id": make_id("tpl"),
                    "isGeneral": False,
                    "title": (body.get("title") or "Custom Split").strip(),
                    "subtitle": (body.get("subtitle") or "Custom exercises").strip(),
                    "estimatedMinutes": max(10, int(body.get("estimatedMinutes", 45))),
                    "image": body.get("image") or "/assets/workouts/focus_gym.png",
                    "exercises": body.get("exercises") or [],
                }
                state["workouts"].setdefault("templates", []).insert(0, tpl)
                state["workouts"]["scheduledTemplateId"] = tpl["id"]

            self._send_json(self._mutate(create_template), status=201)
            return

        if path == "/api/trackers/toggle-habit":
            def toggle_habit(state: dict):
                habit_id = body.get("id")
                dot_index = body.get("dotIndex")
                for h in state["trackers"].get("habits", []):
                    if h["id"] == habit_id:
                        dots = list(h.get("dots") or [False] * 28)
                        if dot_index is not None and 0 <= int(dot_index) < len(dots):
                            idx = int(dot_index)
                            dots[idx] = not dots[idx]
                            if idx == len(dots) - 1:
                                h["done"] = dots[idx]
                        else:
                            new_done = not bool(h.get("done"))
                            h["done"] = new_done
                            dots[-1] = new_done
                        h["dots"] = dots
                        h["streak"] = compute_streak(dots)
                        if h.get("done"):
                            _touch_daily_streak(state)
                        break

            self._send_json(self._mutate(toggle_habit))
            return

        if path == "/api/trackers":
            def create_tracker(state: dict):
                kind = body.get("kind", "checkin")
                privacy = body.get("privacy", "friends")
                tags = ["habits"] if kind in ("checkin", "timer") else ["metrics"]
                if privacy != "just_me" and "shared" not in tags:
                    tags.append("shared")

                if kind == "checkin":
                    habit = {
                        "id": make_id("habit"),
                        "title": (body.get("title") or "New Habit").strip(),
                        "subtitle": (body.get("subtitle") or "Daily check-in").strip(),
                        "emoji": body.get("emoji") or "✅",
                        "streak": 0,
                        "done": False,
                        "tags": tags,
                        "dots": [False] * 28,
                    }
                    state["trackers"].setdefault("habits", []).append(habit)
                    return

                item = {
                    "id": make_id("tr"),
                    "title": (body.get("title") or "Custom tracker").strip(),
                    "kind": kind,
                    "privacy": privacy,
                    "tags": tags,
                    "done": False,
                    "value": int(body.get("value", 0)),
                    "target": max(1, int(body.get("target", 10))),
                    "unit": body.get("unit", "times"),
                    "rating": int(body.get("rating", 3)),
                    "timerSeconds": int(body.get("timerSeconds", 900)),
                    "initialTimerSeconds": int(body.get("timerSeconds", 900)),
                    "heatmap": [False] * 28,
                }
                state["trackers"].setdefault("custom", []).append(item)

            self._send_json(self._mutate(create_tracker), status=201)
            return

        if path == "/api/feed":
            def create_post(state: dict):
                p = state["profile"]
                category = body.get("category", "routines")
                post = {
                    "id": make_id("post"),
                    "friendId": p.get("uid") or None,
                    "authorName": p["name"],
                    "authorAvatar": p["avatar"],
                    "timeAgo": "Just now",
                    "category": category,
                    "locationLabel": {"workouts": "Gym", "meals": "Nutrition", "routines": "Routine"}.get(category, "Check-in"),
                    "badge": body.get("badge") or "",
                    "title": body.get("title"),
                    "caption": body.get("caption"),
                    "image": body.get("image"),
                    "photoPill": body.get("photoPill"),
                    "stats": body.get("stats"),
                    "exercises": body.get("exercises"),
                    "routineTitle": body.get("routineTitle"),
                    "routineItems": body.get("routineItems"),
                    "reactions": {"fire": 0, "thumbsUp": 0, "userFire": False, "userThumbsUp": False},
                    "bookmarked": False,
                    "comments": [],
                }
                state["feed"].insert(0, post)

            self._send_json(self._mutate(create_post), status=201)
            return

        if path.startswith("/api/feed/") and path.endswith("/react"):
            post_id = path.split("/api/feed/", 1)[1].rsplit("/react", 1)[0]
            kind = body.get("kind", "fire")
            def react_post(state: dict):
                for post in state.get("feed", []):
                    if post["id"] == post_id:
                        r = post.setdefault("reactions", {"fire": 0, "thumbsUp": 0, "userFire": False, "userThumbsUp": False})
                        key = "userFire" if kind == "fire" else "userThumbsUp"
                        count_key = "fire" if kind == "fire" else "thumbsUp"
                        active = not bool(r.get(key))
                        r[key] = active
                        r[count_key] = max(0, int(r.get(count_key, 0)) + (1 if active else -1))
                        break

            self._send_json(self._mutate(react_post))
            return

        if path.startswith("/api/feed/") and path.endswith("/bookmark"):
            post_id = path.split("/api/feed/", 1)[1].rsplit("/bookmark", 1)[0]
            def toggle_bm(state: dict):
                for post in state.get("feed", []):
                    if post["id"] == post_id:
                        post["bookmarked"] = not bool(post.get("bookmarked"))
                        break

            self._send_json(self._mutate(toggle_bm))
            return

        if path.startswith("/api/feed/") and path.endswith("/comments"):
            post_id = path.split("/api/feed/", 1)[1].rsplit("/comments", 1)[0]
            text = (body.get("text") or "").strip()
            def add_comment(state: dict):
                if not text:
                    return
                for post in state.get("feed", []):
                    if post["id"] == post_id:
                        post.setdefault("comments", []).append(
                            {
                                "id": make_id("c"),
                                "author": state["profile"]["name"],
                                "text": text,
                                "timeAgo": "Just now",
                            }
                        )
                        break

            self._send_json(self._mutate(add_comment))
            return

        if path.startswith("/api/friends/") and path.endswith("/nudge"):
            fid = path.split("/api/friends/", 1)[1].rsplit("/nudge", 1)[0]
            def nudge_friend(state: dict):
                for f in state.get("friends", []):
                    if f["id"] == fid:
                        f["nudged"] = not bool(f.get("nudged"))
                        break

            self._send_json(self._mutate(nudge_friend))
            return

        if path.startswith("/api/friends/") and path.endswith("/cheer"):
            fid = path.split("/api/friends/", 1)[1].rsplit("/cheer", 1)[0]
            def cheer_friend(state: dict):
                for f in state.get("friends", []):
                    if f["id"] == fid:
                        f["cheered"] = not bool(f.get("cheered"))
                        break

            self._send_json(self._mutate(cheer_friend))
            return

        if path.startswith("/api/friends/") and path.endswith("/toggle-follow"):
            fid = path.split("/api/friends/", 1)[1].rsplit("/toggle-follow", 1)[0]
            def toggle_follow(state: dict):
                friends = state.setdefault("friends", [])
                target = next((f for f in friends if f["id"] == fid), None)
                if target:
                    target["isFriend"] = not bool(target.get("isFriend"))
                    return
                # Connect a real user from discoverPeople / user_directory
                disc = next((d for d in state.get("discoverPeople", []) if d["id"] == fid), None)
                if disc:
                    new_friend = copy.deepcopy(disc)
                    new_friend["isFriend"] = True
                    new_friend["nudged"] = False
                    new_friend["cheered"] = False
                    friends.append(new_friend)

            self._send_json(self._mutate(toggle_follow))
            return

        if path.startswith("/api/friends/") and path.endswith("/copy-routine"):
            fid = path.split("/api/friends/", 1)[1].rsplit("/copy-routine", 1)[0]
            def copy_routine(state: dict):
                friend = next((f for f in state.get("friends", []) if f["id"] == fid), None)
                if not friend:
                    return
                existing_titles = {h["title"].lower() for h in state["trackers"].get("habits", [])}
                for item in friend.get("routineTimeline", []):
                    title = item.get("title", "").split("·")[0].strip()
                    if title and title.lower() not in existing_titles:
                        state["trackers"]["habits"].append(
                            {
                                "id": make_id("habit"),
                                "title": title,
                                "subtitle": f"Copied from {friend['firstName']}",
                                "streak": 0,
                                "done": False,
                                "tags": ["habits", "shared"],
                                "dots": [False] * 28,
                            }
                        )
                        existing_titles.add(title.lower())

            self._send_json(self._mutate(copy_routine))
            return

        self._send_json({"error": "Endpoint not found"}, status=404)

    def do_DELETE(self) -> None:
        path = urllib.parse.urlparse(self.path).path
        uid = self._require_uid()
        if not uid:
            return

        if path == "/api/account":
            _ensure_db_ready()
            with DB_LOCK, sqlite3.connect(DB_PATH) as conn:
                conn.execute("DELETE FROM user_states WHERE uid = ?", (uid,))
                conn.execute("DELETE FROM user_directory WHERE uid = ?", (uid,))
                conn.commit()
            self._send_json({"deleted": True, "uid": uid})
            return

        if path.startswith("/api/workouts/templates/"):
            tpl_id = path.split("/api/workouts/templates/", 1)[1]
            def del_tpl(state: dict):
                state["workouts"]["templates"] = [t for t in state["workouts"].get("templates", []) if t.get("id") != tpl_id]
                if state["workouts"].get("scheduledTemplateId") == tpl_id:
                    state["workouts"]["scheduledTemplateId"] = "tpl-push"

            self._send_json(self._mutate(del_tpl))
            return

        if path.startswith("/api/nutrition/saved/"):
            tpl_id = path.split("/api/nutrition/saved/", 1)[1]
            def del_saved(state: dict):
                state["nutrition"]["savedMeals"] = [m for m in state["nutrition"].get("savedMeals", []) if m.get("id") != tpl_id]

            self._send_json(self._mutate(del_saved))
            return

        if path.startswith("/api/nutrition/meals/"):
            meal_id = path.split("/api/nutrition/meals/", 1)[1]
            def delete_meal(state: dict):
                for day_data in state["nutrition"].get("days", {}).values():
                    day_data["meals"] = [m for m in day_data.get("meals", []) if m["id"] != meal_id]

            self._send_json(self._mutate(delete_meal))
            return

        if path.startswith("/api/trackers/"):
            tracker_id = path.split("/api/trackers/", 1)[1]
            def delete_tracker(state: dict):
                state["trackers"]["habits"] = [h for h in state["trackers"].get("habits", []) if h["id"] != tracker_id]
                state["trackers"]["custom"] = [c for c in state["trackers"].get("custom", []) if c["id"] != tracker_id]

            self._send_json(self._mutate(delete_tracker))
            return

        self._send_json({"error": "Endpoint not found"}, status=404)


PaceHandler = RepresentHandler


class ExclusiveHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = False
    daemon_threads = True


class ExclusiveHTTPServer6(ThreadingHTTPServer):
    address_family = socket.AF_INET6
    allow_reuse_address = False
    daemon_threads = True


def run_server(port: int = 8080) -> None:
    ensure_db()
    servers = []
    srv4 = ExclusiveHTTPServer(("127.0.0.1", port), RepresentHandler)
    servers.append(srv4)
    try:
        srv6 = ExclusiveHTTPServer6(("::1", port), RepresentHandler)
        servers.append(srv6)
    except OSError:
        pass

    print(f"Represent server running at http://localhost:{port}")
    for srv in servers[1:]:
        threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        servers[0].serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        for srv in servers:
            srv.server_close()


if __name__ == "__main__":
    run_server(int(os.environ.get("REPRESENT_PORT") or os.environ.get("PACE_PORT") or os.environ.get("PORT") or "8080"))
