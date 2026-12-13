#!/usr/bin/env bash
# Runs one supplier sync (called by the dokkanio-sync systemd timer).
# Updates the bot itself from GitHub first, so every auto-run uses the latest code.
cd "$HOME/Repost" || exit 1
git pull --ff-only || true
cd bot || exit 1
exec npm run scrape
