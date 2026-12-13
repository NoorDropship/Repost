#!/usr/bin/env bash
# ONE-TIME setup: makes Dokkanio sync supplier products AUTOMATICALLY.
# Installs a systemd user timer on this Chromebook (Linux) that runs the bot
# EVERY 15 MINUTES — each run refreshes prices/categories, imports new
# products, and hides products the supplier no longer lists (stock check).
# Missed runs catch up automatically after the Chromebook was off.
#
# Run it once:   bash bot/setup-auto-sync.sh
# Check it:      systemctl --user status dokkanio-sync.timer
# See the log:   tail -30 ~/Repost/bot/sync.log
# Turn it off:   systemctl --user disable --now dokkanio-sync.timer
set -e

UNIT_DIR="$HOME/.config/systemd/user"
mkdir -p "$UNIT_DIR"

if ! command -v systemctl >/dev/null 2>&1; then
  echo "systemctl not found — this Chromebook Linux doesn't have systemd."
  echo "Tell the Dokkanio assistant and they'll give you a cron version."
  exit 1
fi

cat > "$UNIT_DIR/dokkanio-sync.service" <<'EOF'
[Unit]
Description=Dokkanio supplier product sync (one shot)

[Service]
Type=oneshot
ExecStart=/bin/bash -lc 'flock -n /tmp/dokkanio-sync.lock bash %h/Repost/bot/auto-sync-run.sh >> %h/Repost/bot/sync.log 2>&1'
EOF

cat > "$UNIT_DIR/dokkanio-sync.timer" <<'EOF'
[Unit]
Description=Sync supplier products into Dokkanio every 15 minutes

[Timer]
OnCalendar=*:0/15
RandomizedDelaySec=60
Persistent=true

[Install]
WantedBy=timers.target
EOF

systemctl --user daemon-reload
systemctl --user enable --now dokkanio-sync.timer

echo ""
echo "✔ DONE — Dokkanio now syncs automatically, every 15 minutes."
echo "  The bot also updates itself each run, so future fixes apply on their own."
echo ""
echo "  Check anytime:   systemctl --user status dokkanio-sync.timer"
echo "  See the log:     tail -30 ~/Repost/bot/sync.log"
echo "  Stop auto-sync:  systemctl --user disable --now dokkanio-sync.timer"
