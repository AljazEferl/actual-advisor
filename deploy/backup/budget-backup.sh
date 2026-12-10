#!/usr/bin/env bash
# Encrypted, deduplicated backup of Actual + advisor data to Cloudflare R2 (restic).
set -euo pipefail
source /srv/budget/restic.env
export RESTIC_REPOSITORY RESTIC_PASSWORD AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_DEFAULT_REGION

restic snapshots >/dev/null 2>&1 || restic init
restic backup /srv/budget/actual /srv/budget/advisor --tag budget --exclude '/srv/budget/advisor/actual-cache'
restic forget --tag budget --keep-daily 7 --keep-weekly 8 --keep-monthly 12 --prune
restic check --read-data-subset=2%
