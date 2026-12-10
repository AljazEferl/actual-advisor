#!/usr/bin/env bash
# One-time install on Rocky Linux 9/10 (e.g. Hetzner CX23). Run as root from the repo root:
#   sudo ./deploy/scripts/install.sh
# Idempotent: safe to run again after `git pull` to rebuild and restart.
set -euo pipefail

APP_USER=budget
BASE=/srv/budget
REPO_DIR="$(cd "$(dirname "$0")/../.." && pwd)"

[ "$(id -u)" -eq 0 ] || { echo "Zaženi kot root: sudo $0"; exit 1; }

echo "==> Paketi"
dnf -y install podman git epel-release
dnf -y install restic || echo "!! restic ni na voljo (EPEL) — backup preskočen, ostalo deluje"

if ! command -v tailscale >/dev/null; then
  echo "==> Tailscale"
  dnf config-manager --add-repo "https://pkgs.tailscale.com/stable/rhel/$(rpm -E %rhel)/tailscale.repo"
  dnf -y install tailscale
  systemctl enable --now tailscaled
fi

echo "==> Uporabnik $APP_USER"
id "$APP_USER" >/dev/null 2>&1 || useradd --system --create-home --home-dir "/home/$APP_USER" --shell /sbin/nologin "$APP_USER"
UID_NUM=$(id -u "$APP_USER")
APP_HOME=$(getent passwd "$APP_USER" | cut -d: -f6)

# Rootless Podman needs subordinate UID/GID ranges; `useradd --system` does not create them.
FRESH_IDS=0
if ! grep -q "^$APP_USER:" /etc/subuid || ! grep -q "^$APP_USER:" /etc/subgid; then
  START=$(awk -F: '{e=$2+$3; if (e>m) m=e} END {print (m>100000 ? m : 100000)}' /etc/subuid /etc/subgid)
  usermod --add-subuids "$START-$((START + 65535))" --add-subgids "$START-$((START + 65535))" "$APP_USER"
  echo "   subuid/subgid za $APP_USER: $START-$((START + 65535))"
  FRESH_IDS=1
fi

loginctl enable-linger "$APP_USER"
# Wait for the user's systemd instance (created by linger).
for _ in $(seq 1 30); do [ -S "/run/user/$UID_NUM/bus" ] && break; sleep 1; done
[ -S "/run/user/$UID_NUM/bus" ] || { echo "!! systemd --user za $APP_USER se ni zagnal"; exit 1; }

run_user() {
  (cd / && sudo -u "$APP_USER" -H XDG_RUNTIME_DIR="/run/user/$UID_NUM" \
    DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$UID_NUM/bus" "$@")
}

if [ "$FRESH_IDS" -eq 1 ]; then
  # Layers pulled before the subuid range existed are unusable — start storage clean.
  run_user podman system migrate || true
  run_user podman system reset -f || true
fi

echo "==> Mape"
install -d -o "$APP_USER" -g "$APP_USER" -m 700 "$BASE" "$BASE/actual" "$BASE/advisor"
if [ ! -f "$BASE/advisor.env" ]; then
  install -o "$APP_USER" -g "$APP_USER" -m 600 "$REPO_DIR/.env.example" "$BASE/advisor.env"
  NEED_ENV=1
else
  NEED_ENV=0
fi

echo "==> Gradnja slike svetovalca"
SRC="$BASE/src"
rm -rf "$SRC"
cp -r "$REPO_DIR" "$SRC"
rm -rf "$SRC/node_modules" "$SRC/data" "$SRC/.env"
chown -R "$APP_USER:$APP_USER" "$SRC"
run_user podman build --pull=newer -f "$SRC/Containerfile" -t localhost/actual-advisor:latest "$SRC"

echo "==> Quadleti"
QDIR="$APP_HOME/.config/containers/systemd"
run_user mkdir -p "$QDIR"
install -o "$APP_USER" -g "$APP_USER" -m 644 "$REPO_DIR"/deploy/quadlet/* "$QDIR/"
run_user systemctl --user daemon-reload
run_user systemctl --user restart actual.service
if [ "$NEED_ENV" -eq 1 ] || grep -q '^ACTUAL_PASSWORD=change-me' "$BASE/advisor.env"; then
  echo "!! Svetovalec še ni nastavljen: uredi $BASE/advisor.env (ACTUAL_PASSWORD, ACTUAL_SYNC_ID) in ponovno zaženi skripto."
else
  run_user systemctl --user restart advisor.service
fi
run_user systemctl --user enable --now podman-auto-update.timer

echo "==> Backup"
install -m 755 "$REPO_DIR/deploy/backup/budget-backup.sh" /usr/local/bin/budget-backup.sh
install -m 644 "$REPO_DIR/deploy/backup/budget-backup.service" "$REPO_DIR/deploy/backup/budget-backup.timer" /etc/systemd/system/
systemctl daemon-reload
if [ -f "$BASE/restic.env" ] && command -v restic >/dev/null; then
  systemctl enable --now budget-backup.timer
else
  echo "   (preskočeno) za backup ustvari $BASE/restic.env po vzorcu deploy/backup/restic.env.example"
fi

echo "==> Tailscale HTTPS (samo tailnet)"
if tailscale status >/dev/null 2>&1; then
  tailscale serve --bg --https=443 http://127.0.0.1:5006
  tailscale serve --bg --https=8443 http://127.0.0.1:5007
  HOST=$(tailscale status --json | sed -n 's/.*"DNSName": *"\([^"]*\)\.".*/\1/p' | head -1)
  echo "   Actual:     https://$HOST"
  echo "   Svetovalec: https://$HOST:8443"
else
  echo "!! Tailscale ni prijavljen: zaženi 'sudo tailscale up --ssh', nato to skripto ponovno."
fi

echo "==> Stanje"
sleep 3
run_user systemctl --user --no-pager --lines=0 status actual.service advisor.service || true
ss -tlnp | grep -E ':(5006|5007)\b' || true
echo "Končano."
