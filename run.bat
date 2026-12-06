@echo off
title Represent — Fitness, Nutrition & Habits
set REPRESENT_PORT=8080
echo Starting Represent server on http://localhost:%REPRESENT_PORT% ...
start "" http://localhost:%REPRESENT_PORT%
py "%~dp0server.py"
pause
