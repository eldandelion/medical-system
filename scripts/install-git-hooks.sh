#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

git -C "$ROOT_DIR" config core.hooksPath .githooks

cat <<'EOF'
Git hooks installed successfully (core.hooksPath = .githooks).

Pre-push verification modes via PRE_PUSH_MODE:
  PRE_PUSH_MODE=full      Run backend, frontend, mobile, and full-stack E2E gates (default)
  PRE_PUSH_MODE=e2e-only  Run only the full-stack E2E gate
  PRE_PUSH_MODE=skip-e2e  Run backend, frontend, and mobile gates without E2E

Examples:
  git push
  PRE_PUSH_MODE=skip-e2e git push
  PRE_PUSH_MODE=e2e-only git push

Emergency bypass:
  git push --no-verify
EOF
