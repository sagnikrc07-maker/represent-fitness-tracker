@echo off
title Pace — Fitness, Nutrition & Habits
set PACE_PORT=8080
echo Starting Pace server on http://localhost:%PACE_PORT% ...
start "" http://localhost:%PACE_PORT%
py "%~dp0server.py"
pause
