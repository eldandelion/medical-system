#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

E2E_ONLY=false
SKIP_E2E=false

usage() {
  cat <<'EOF'
Usage: ./scripts/verify-before-push.sh [OPTIONS]

Run pre-push verification gates for backend, frontend, mobile, and full-stack E2E.

Options:
  --e2e-only    Run only the full-stack E2E suite
  --skip-e2e    Run backend/frontend/mobile gates and skip full-stack E2E
  -h, --help    Show this help message
EOF
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --e2e-only)
      E2E_ONLY=true
      shift
      ;;
    --skip-e2e)
      SKIP_E2E=true
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "ERROR: Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

if [ "$E2E_ONLY" = true ] && [ "$SKIP_E2E" = true ]; then
  echo "ERROR: --e2e-only and --skip-e2e cannot be used together." >&2
  exit 1
fi

if [ -z "${JAVA_HOME:-}" ] && [ -d "/Library/Java/JavaVirtualMachines/jdk-17.jdk/Contents/Home" ]; then
  export JAVA_HOME="/Library/Java/JavaVirtualMachines/jdk-17.jdk/Contents/Home"
fi

if [ "$E2E_ONLY" = false ]; then
  echo "=== [1/4] Backend unit & integration tests ==="
  "$ROOT_DIR/backend/mvnw" -f "$ROOT_DIR/backend/pom.xml" test

  echo "=== [2/4] Frontend lint, test, and build ==="
  npm --prefix "$ROOT_DIR/frontend" run lint
  npm --prefix "$ROOT_DIR/frontend" run test -- --run
  npm --prefix "$ROOT_DIR/frontend" run build

  echo "=== [3/4] Mobile lint, test, and build ==="
  npm --prefix "$ROOT_DIR/mobile" run lint
  npm --prefix "$ROOT_DIR/mobile" run test -- --run
  npm --prefix "$ROOT_DIR/mobile" run build
fi

if [ "$SKIP_E2E" = false ]; then
  echo "=== [4/4] Full-stack E2E gate ==="
  "$ROOT_DIR/scripts/run-e2e-full-stack.sh"
fi

echo "All requested verification gates passed."
