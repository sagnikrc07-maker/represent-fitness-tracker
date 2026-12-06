# Represent

A minimalist, dark-mode fitness, AI nutrition, and daily habits tracker built for focused solo training and friend accountability.

---

## Live App & Android APK

- **Live Web App (Vercel):** https://represent-fitness-tracker.vercel.app
- **Android APK:** [Download `represent-app.apk`](apk/represent-app.apk) · [GitHub Releases](https://github.com/sagnikrc07-maker/represent-fitness-tracker/releases/latest)

---

## Features

- **Onboarding & Multi-User Isolation:** Google Sign-In, Email/Password authentication, and private device-only profiles backed per user ID with configurable visibility (`Friends only`, `Everyone`, `Just me`).
- **Today Dashboard:** Sticky navigation and headers, daily streak badge, connected friends strip, scheduled/in-progress workout hero card, synchronized calorie ring, quick water logging (`+250 ml`), and checkable daily habits.
- **Gym & Active Workout Tracker:** Scheduled and custom training splits, workout history, live workout clock, per-set weight and rep tracking, automatic multi-session PR detection, exercise history inspection, minimize bar, session summary, and rest countdown timer (`-15s`, `+15s`, `Skip`).
- **Nutrition & AI Food Scanner:** Interactive 7-day calendar strip, Today Calories ring, color-coded macro progress rings (Protein, Carbs, Fats), live camera scanner (`Scan Food`, `QR / Barcode`, `Food Label`) alongside natural-language meal entry, interactive ingredient petal breakdown chart, serving multipliers, saved meals, and collapsible AI Goal Coach insights.
- **Trackers & Consistency Trends:** Weekly consistency trend chart, filterable bento layout (`All`, `Habits`, `Metrics`, `Shared`), interactive Month / 28-day habit heatmap calendar, pages read tracker, sleep & energy rating scale, bodyweight trend sparkline, and custom check-in/counter/timer/rating builders.
- **Friends & Social Feed:** Opt-in real-user discovery directory, filterable activity feed, post reactions, live comments, bookmarks, Nudge/Cheer actions, and one-tap routine copying.

---

## Tech Stack

- **Frontend:** HTML5, CSS3 (`Represent` dark design system, responsive mobile-first PWA), Vanilla ES Modules JavaScript
- **Backend & Database:** Python HTTP / Vercel Serverless Runtime, SQLite (`WAL` mode with per-user locking and batch friend queries)
- **AI & Multimodal Analysis:** Gemini Multimodal API (`gemini-3.5-flash` structured JSON inference with local fallback estimator)
- **Authentication & Cloud Sync:** Firebase Authentication (Google OAuth & Email/Password), Cloud Firestore, Firebase Identity Toolkit token verification
- **Mobile Wrapper & CI/CD:** Android WebView APK (`com.represent.tracker`, Java 17, Gradle 8.5, Android SDK 34), GitHub Actions, Vercel
