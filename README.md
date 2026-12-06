# Represent — Fitness, AI Nutrition & Habits App

Built with the Represent dark design system (`#090909` obsidian black, `#161616` warm charcoal surfaces, `#FFFFFF` primary accents, `#FF4D2E` vermilion coral, and `#30D158` green).

## Features

- **Profile Setup & Onboarding (`#/onboarding`)**: 3-step profile flow with live portrait/handle preview, avatar photo upload or preset selection, interactive 2×2 focus selector, privacy visibility controls, and daily target setup.
- **Today Dashboard (`#/today`)**: Sticky header, live date, streak counter, active friends strip, scheduled/in-progress workout hero card, synchronized daily calorie ring, interactive water intake tile (`+ 250 ml`), and checkable daily habits.
- **Gym & Active Workout (`#/gym`, `#/gym/active`)**: Saved & custom splits, workout history, live ticking workout timer, editable weight/reps per set, automatic multi-session PR detection, exercise history inspection, `+ Add set` / `+ Add exercise`, minimize bar, Finish summary, and countdown rest timer (`-15s`, `+15s`, `Skip`).
- **Nutrition Dashboard (`#/nutrition`)**: 7-day weekly date strip (`S M T W T F S`), Today Calories hero card with animated ring, 3 macro progress cards (Protein, Carbs, Fats), collapsible AI Goal Coach notes & Q&A, quick-add chips, Saved Meals shortcut, and logged meal activity cards.
- **AI Food Scanner & Natural-Language Logger (`#/nutrition/scan`)**: Camera viewfinder (`getUserMedia`) with drag-and-drop/upload fallback, horizontal scanning animation, 4 modes (`Scan Food`, `QR / Barcode`, `Food Label`, `Type Meal`), quick portion/cooking note, and client-side JPEG compression.
- **Meal Breakdown & Ingredient Petal View (`#/nutrition/meal`)**: Interactive radial ingredient petal chart, editable meal name & serving multiplier (`0.5×`–`2×`), AI goal note pill, itemized ingredient sheet with live-recalculating gram weights, bookmarking, and meal category logging.
- **Trackers (`#/trackers`)**: Consistency Trends wave chart, filterable bento grid (`All`, `Habits`, `Metrics`, `Shared`), interactive Month / 28-day habit heatmap calendar, pages read counter, sleep & 5-dot energy scale, bodyweight trend with SVG sparkline, and custom tracker builder.
- **Friends & Profiles (`#/friends`, `#/friend/<id>`)**: Privacy-respecting real-user discovery, filterable social feed, reactions, bookmarks, live comments, Nudge/Cheer, and `Copy routine to my trackers`.

## Environment Configuration

1. Copy `.env.example` to `.env` for local runs (`Copy-Item .env.example .env`) — `.env` is gitignored and must never be committed.
2. Fill in `FIREBASE_*` variables (loaded dynamically via `GET /api/firebase-config`) and optionally `GEMINI_API_KEY` / `GEMINI_MODEL`.
3. In Firebase Console:
   - Enable **Authentication → Sign-in method → Google** (and Email/Password).
   - Add your local host (`localhost`) and deployed Vercel domain (`*.vercel.app`) to **Authorized domains**.
   - Publish [firestore.rules](firestore.rules) in **Firestore Database → Rules**.

## Running Locally

Requires **Python 3.10+** (zero third-party Python or Node packages needed).

1. Start the server:
   ```powershell
   python server.py
   ```
2. Open `http://localhost:8080` in your browser.

## Deploying on Vercel & Building the Android APK

- **Vercel:** Static frontend assets are copied to `public/` during build (`vercel.json`) and `/api/*` requests run through `api/index.py` (Python serverless runtime) with `FIREBASE_*` and `GEMINI_API_KEY` set as Vercel Environment Variables.
- **Android APK:** The Gradle wrapper project under `android/` builds an installable Android WebView/PWA APK (built locally or automatically via `.github/workflows/build-apk.yml`).
