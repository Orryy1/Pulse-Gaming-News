#!/bin/bash
# Keeps the factory running on the Mac (launchd starts this at boot; see com.pulse.factory.plist).
# Code arrives by `git push mac` from the PC (mac/post-receive checks and restarts), so unlike the
# Windows launcher this loop does not pull updates itself.
cd "$HOME/PulseFactory/factory" || exit 1
export PATH="/opt/homebrew/bin:$PATH"
mkdir -p data/logs data/admin
PREV="$HOME/PulseFactory/factory-prev"

# A short note to the owner's Discord (the webhook from .env), best effort.
notify() {
  local url
  url=$(grep -m1 '^DISCORD_WEBHOOK_URL=' .env 2>/dev/null | cut -d= -f2-)
  [ -n "$url" ] || return 0
  curl -s -m 15 -H 'content-type: application/json' -d "$(printf '{"content":"%s"}' "$1")" "$url" >/dev/null 2>&1 || true
}

while true; do
  log="data/logs/factory-$(date +%Y-%m-%d).log"
  release=$(cat data/admin/release 2>/dev/null)
  good=$(cat data/admin/good_release 2>/dev/null)
  # One factory at a time (9 Dec 2026): a restart (launchctl kickstart, a deploy) can kill this loop and leave its node
  # behind; the next copy then found the database in use, exited in a second, and the loop took that for a release
  # that died at boot and rolled good code back. An orphan of this folder's server is stopped first.
  for pid in $(pgrep -f "node --import tsx src/server.ts" 2>/dev/null); do
    if [ "$(/usr/sbin/lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')" = "$(pwd -P)" ]; then
      echo "[$(date -Iseconds)] stopping a leftover factory process $pid" >> "$log"
      kill "$pid" 2>/dev/null
      for _ in 1 2 3 4 5 6 7 8 9 10; do kill -0 "$pid" 2>/dev/null || break; sleep 2; done
      kill -0 "$pid" 2>/dev/null && kill -9 "$pid" 2>/dev/null
    fi
  done
  echo "[$(date -Iseconds)] starting factory${release:+ ($release)}" >> "$log"
  started=$(date +%s)
  lines=$(wc -l < "$log" 2>/dev/null || echo 0)
  # Stopped (kickstart, unload): the server goes with it, so nothing is left holding the database.
  child=""
  trap '[ -n "$child" ] && kill "$child" 2>/dev/null && wait "$child" 2>/dev/null; exit 0' TERM INT HUP
  node --import tsx src/server.ts >> "$log" 2>&1 &
  child=$!
  wait "$child"
  code=$?
  trap - TERM INT HUP
  ran=$(( $(date +%s) - started ))
  echo "[$(date -Iseconds)] factory exited with $code after ${ran}s; restarting in 30s" >> "$log"
  # A start refused because the database was still held is not the release's fault.
  locked=$(tail -n +$((lines + 1)) "$log" | grep -c "database is in use")
  # Something else holding the database (a cli run over ssh) is left alone, but the owner hears after three refusals.
  if [ "$locked" != 0 ]; then
    locks=$((${locks:-0} + 1))
    [ "$locks" = 3 ] && notify "Pulse Factory (Mac): the factory cannot start because something else holds its database (see data/logs/factory-$(date +%Y-%m-%d).log)."
  else
    locks=0
  fi
  if [ "$ran" -lt 180 ] && [ "$locked" = 0 ] && [ -n "$release" ] && [ "$release" != "$good" ] && [ -d "$PREV" ]; then
    # Fresh code (deployed by mac/post-receive), and it died inside three minutes: back to the version that ran.
    echo "[$(date -Iseconds)] release $release died ${ran}s after boot; rolling back to ${good:-the previous code}" >> "$log"
    echo "$release" > data/admin/bad_release
    rsync -a --delete --exclude /data --exclude /.env --exclude /node_modules --exclude /public/music/es "$PREV/" "$HOME/PulseFactory/factory/"
    if ! cmp -s package-lock.json "$PREV/package-lock.json" 2>/dev/null; then npm ci --no-audit --no-fund >/dev/null 2>&1; fi
    [ -n "$good" ] && echo "$good" > data/admin/release || rm -f data/admin/release
    notify "⚠️ Pulse Factory (Mac): the update ${release:0:9} died ${ran}s after starting, so I went back to the previous version, which is running again. That update will not be deployed again; push a fix on top of it. The log has the error: data/logs/factory-$(date +%Y-%m-%d).log"
  elif [ "$ran" -ge 180 ] && [ -n "$release" ]; then
    # It ran: this is the version to fall back to from now on.
    echo "$release" > data/admin/good_release
    rm -f data/admin/bad_release
  fi
  sleep 30
done
