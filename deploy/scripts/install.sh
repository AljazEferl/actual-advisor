#!/usr/bin/env bash
# One-time install on Rocky Linux 9/10 (Hetzner CX23). Run as root from the repo root:
#   sudo ./deploy/scripts/install.sh
# Idempotent: safe to run again after `git pull` to rebuild and restart.
set -euo pipefail

APP_USER=budget
BASE=/srv/budget
REPO_DIR="$(cd "$(dirname "$0")/../.." && pwd)"

echo "==> Packages"
dnf -y install podman git epel-release
dnf -y install restic

if ! command -v tailscale >/dev/null; then
  echo "==> Tailscale"
  dnf config-manager --add-repo "https://pkgs.tailscale.com/stable/rhel/$(rpm -E %rhel)/tailscale.repo"
  dnf -y install tailscale
  systemctl enable --now tailscaled
fi

echo "==> User and directories"
id "$APP_USER" >/dev/null 2>&1 || useradd --system --create-home --shell /sbin/nologin "$APP_USER"
loginctl enable-linger "$APP_USER"
# Rootless Podman needs subordinate UID/GID ranges; `useradd --system` does not create them.
if ! grep -q "^$APP_USER:" /etc/subuid || ! grep -q "^$APP_USER:" /etc/subgid; then
  START=$(awk -F: '{e=$2+$3; if (e>m) m=e} END {print (m>100000 ? m : 100000)}' /etc/subuid /etc/subgid)
  END=$((START + 65535))
  usermod --add-subuids "$START-$END" --add-subgids "$START-$END" "$APP_USER"
  echo "   subuid/subgid za $APP_USER: $START-$END"
  sudo -u "$APP_USER" -H bash -c "cd /tmp && XDG_RUNTIME_DIR=/run/user/\$(id -u) podman system migrate" || true
fi
install -d -o "$APP_USER" -g "$APP_USER" -m 700 "$BASE" "$BASE/actual" "$BASE/advisor"

if [ ! -f "$BASE/advisor.env" ]; then
  install -o "$APP_USER" -g "$APP_USER" -m 600 "$REPO_DIR/.env.example" "$BASE/advisor.env"
  echo "!! Uredi $BASE/advisor.env (ACTUAL_PASSWORD, ACTUAL_SYNC_ID) in ponovno zaženi skripto."
fi

echo "==> Build advisor image (as $APP_USER)"
SRC="$BASE/src"
rm -rf "$SRC" && cp -r "$REPO_DIR" "$SRC" && rm -rf "$SRC/node_modules" "$SRC/data" && chown -R "$APP_USER:$APP_USER" "$SRC"
sudo -u "$APP_USER" -H bash -c "cd '$SRC' && XDG_RUNTIME_DIR=/run/user/\$(id -u) podman build -t localhost/actual-advisor:latest ."

echo "==> Quadlets"
QDIR="/home/$APP_USER/.config/containers/systemd"
install -d -o "$APP_USER" -g "$APP_USER" "$QDIR"
install -o "$APP_USER" -g "$APP_USER" -m 644 "$REPO_DIR"/deploy/quadlet/* "$QDIR/"
UID_NUM=$(id -u "$APP_USER")
run_user() { sudo -u "$APP_USER" XDG_RUNTIME_DIR="/run/user/$UID_NUM" DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$UID_NUM/bus" "$@"; }
run_user systemctl --user daemon-reload
run_user systemctl --user restart actual.service
run_user systemctl --user restart advisor.service || echo "!! advisor se ni zagnal — najprej nastavi advisor.env (glej docs/SETUP.sl.md, korak 5)"
run_user systemctl --user enable --now podman-auto-update.timer

echo "==> Backup timer"
install -m 755 "$REPO_DIR/deploy/backup/budget-backup.sh" /usr/local/bin/budget-backup.sh
install -m 644 "$REPO_DIR/deploy/backup/budget-backup.service" "$REPO_DIR/deploy/backup/budget-backup.timer" /etc/systemd/system/
systemctl daemon-reload
if [ -f "$BASE/restic.env" ]; then
  systemctl enable --now budget-backup.timer
else
  echo "!! Za backup ustvari $BASE/restic.env po vzorcu deploy/backup/restic.env.example, nato: systemctl enable --now budget-backup.timer"
fi

echo "==> Tailscale HTTPS (tailnet only)"
if tailscale status >/dev/null 2>&1; then
  tailscale serve --bg --https=443 http://127.0.0.1:5006
  tailscale serve --bg --https=8443 http://127.0.0.1:5007
  tailscale serve status
else
  echo "!! Najprej: tailscale up --ssh   (nato ponovno zaženi skripto)"
fi
echo "Končano."
