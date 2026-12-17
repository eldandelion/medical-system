#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

E2E_BACKEND_PORT="${E2E_BACKEND_PORT:-18080}"
E2E_DESKTOP_PORT="13000"
E2E_MOBILE_PORT="13005"
E2E_MIST_PORT="${E2E_MIST_PORT:-18765}"

ARTIFACTS_DIR="$ROOT_DIR/e2e/artifacts"
mkdir -p "$ARTIFACTS_DIR"

if [ -z "${JAVA_HOME:-}" ] && [ -d "/Library/Java/JavaVirtualMachines/jdk-17.jdk/Contents/Home" ]; then
  export JAVA_HOME="/Library/Java/JavaVirtualMachines/jdk-17.jdk/Contents/Home"
fi

BE_PID=""
FE_PID=""
MOB_PID=""
MIST_PID=""
CLEANED_UP=0

collect_descendants() {
  local parent_pid="$1"
  local child_pids=""
  if command -v pgrep >/dev/null 2>&1; then
    child_pids="$(pgrep -P "$parent_pid" 2>/dev/null || true)"
  else
    child_pids="$(ps -eo pid=,ppid= 2>/dev/null | awk -v p="$parent_pid" '$2 == p {print $1}' || true)"
  fi
  local child
  for child in $child_pids; do
    collect_descendants "$child"
    echo "$child"
  done
}

stop_pid_tree() {
  local root_pid="${1:-}"
  if [ -z "$root_pid" ]; then
    return 0
  fi

  local initial_descendants
  initial_descendants="$(collect_descendants "$root_pid")"

  local pid
  for pid in $initial_descendants "$root_pid"; do
    if kill -0 "$pid" >/dev/null 2>&1; then
      kill -TERM "$pid" >/dev/null 2>&1 || true
    fi
  done

  for _ in 1 2 3 4 5; do
    if ! kill -0 "$root_pid" >/dev/null 2>&1; then
      break
    fi
    sleep 0.2
  done

  local remaining_descendants
  remaining_descendants="$(collect_descendants "$root_pid")"
  for pid in $initial_descendants $remaining_descendants "$root_pid"; do
    if kill -0 "$pid" >/dev/null 2>&1; then
      kill -KILL "$pid" >/dev/null 2>&1 || true
    fi
  done

  wait "$root_pid" >/dev/null 2>&1 || true
}

cleanup() {
  local exit_code=$?
  if [ "$CLEANED_UP" -eq 1 ]; then
    return 0
  fi
  CLEANED_UP=1
  trap - EXIT INT TERM

  stop_pid_tree "$MOB_PID"
  stop_pid_tree "$FE_PID"
  stop_pid_tree "$BE_PID"
  stop_pid_tree "$MIST_PID"

  if [ "$exit_code" -ne 0 ] && [ -f "$ARTIFACTS_DIR/backend.log" ]; then
    echo "" >&2
    echo "=== Last 60 lines of $ARTIFACTS_DIR/backend.log ===" >&2
    tail -n 60 "$ARTIFACTS_DIR/backend.log" >&2 || true
  fi

  exit "$exit_code"
}
trap cleanup EXIT INT TERM

check_port_free() {
  local port="$1"
  if command -v nc >/dev/null 2>&1; then
    if nc -z 127.0.0.1 "$port" >/dev/null 2>&1; then
      echo "ERROR: Port 127.0.0.1:${port} is already occupied. Stop the process using it and retry." >&2
      exit 1
    fi
  elif (echo >/dev/tcp/127.0.0.1/"$port") >/dev/null 2>&1; then
    echo "ERROR: Port 127.0.0.1:${port} is already occupied. Stop the process using it and retry." >&2
    exit 1
  fi
}

wait_for_http_200() {
  local url="$1"
  local pid="$2"
  local label="$3"
  local timeout_s="${4:-45}"
  local code=""

  for _ in $(seq 1 "$timeout_s"); do
    if ! kill -0 "$pid" >/dev/null 2>&1; then
      echo "ERROR: ${label} process (PID ${pid}) exited before becoming ready." >&2
      return 1
    fi
    code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 2 "$url" || true)"
    if [ "$code" = "200" ]; then
      return 0
    fi
    sleep 1
  done

  echo "ERROR: ${label} did not return HTTP 200 within ${timeout_s}s at ${url} (last status: ${code:-none})." >&2
  return 1
}

# Database Mode
if [ -n "${E2E_DB_URL:-}" ]; then
  SPRING_DATASOURCE_URL="$E2E_DB_URL"
  SPRING_DATASOURCE_USERNAME="${E2E_DB_USERNAME:-root}"
  SPRING_DATASOURCE_PASSWORD="${E2E_DB_PASSWORD:-rootpassword}"
else
  if ! docker info >/dev/null 2>&1; then
    echo "ERROR: Docker is not running. Start Docker Desktop/daemon (or set E2E_DB_URL) before running full-stack E2E tests." >&2
    exit 1
  fi

  if ! docker ps --format '{{.Names}}' | grep -qx 'medical-system-db'; then
    echo "Starting medical-system-db container via docker compose..."
    (cd "$ROOT_DIR" && docker compose -p medical-system up -d db)
  fi

  LOCAL_DB_PASSWORD="${E2E_DB_PASSWORD:-rootpassword}"

  echo "Waiting for medical-system-db MySQL readiness (up to 30s)..."
  db_ready=0
  for _ in $(seq 1 30); do
    if docker exec -e MYSQL_PWD="$LOCAL_DB_PASSWORD" medical-system-db mysqladmin ping -h 127.0.0.1 -uroot --silent >/dev/null 2>&1; then
      db_ready=1
      break
    fi
    sleep 1
  done

  if [ "$db_ready" -ne 1 ]; then
    echo "ERROR: medical-system-db did not become ready within 30s." >&2
    exit 1
  fi

  echo "Recreating disposable schema medical_db_e2e..."
  docker exec -e MYSQL_PWD="$LOCAL_DB_PASSWORD" medical-system-db mysql -uroot -e "DROP DATABASE IF EXISTS medical_db_e2e; CREATE DATABASE medical_db_e2e CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"

  SPRING_DATASOURCE_URL="jdbc:mysql://127.0.0.1:3307/medical_db_e2e?useSSL=false&allowPublicKeyRetrieval=true"
  SPRING_DATASOURCE_USERNAME="root"
  SPRING_DATASOURCE_PASSWORD="$LOCAL_DB_PASSWORD"
fi

# Required backend and frontend environment variables
export SERVER_PORT="$E2E_BACKEND_PORT"
export SPRING_DATASOURCE_URL SPRING_DATASOURCE_USERNAME SPRING_DATASOURCE_PASSWORD
export SPRING_JPA_HIBERNATE_DDL_AUTO="update"
export STORAGE_S3_ACCESS_KEY="${STORAGE_S3_ACCESS_KEY:-e2e-dummy-access-key}"
export STORAGE_S3_SECRET_KEY="${STORAGE_S3_SECRET_KEY:-e2e-dummy-secret-key}"
export JWT_SECRET="${JWT_SECRET:-$(openssl rand -base64 48 | tr -d '\n')}"
export SEED_DEMO_DATA="true"
export VITE_ENABLE_MOCK="false"
export TRIAL_STRICT_DAY_LOCK="${TRIAL_STRICT_DAY_LOCK:-false}"

# Fail fast if any isolated E2E port is already occupied
check_port_free "$E2E_BACKEND_PORT"
check_port_free "$E2E_DESKTOP_PORT"
check_port_free "$E2E_MOBILE_PORT"

# Start the deterministic local MIST stub when no real MIST_BASE_URL is supplied.
# The backend reads MIST_BASE_URL at startup, so it must be exported before launch.
if [ -z "${MIST_BASE_URL:-}" ]; then
  check_port_free "$E2E_MIST_PORT"
  echo "Starting MIST mock server on 127.0.0.1:${E2E_MIST_PORT}..."
  node "$ROOT_DIR/e2e/mock-mist-server.mjs" --port "$E2E_MIST_PORT" > "$ARTIFACTS_DIR/mist-mock.log" 2>&1 &
  MIST_PID=$!
  wait_for_http_200 "http://127.0.0.1:${E2E_MIST_PORT}/health" "$MIST_PID" "MIST mock server" 30
  export MIST_BASE_URL="http://127.0.0.1:${E2E_MIST_PORT}"
  echo "MIST mock server is ready at ${MIST_BASE_URL}."
else
  export MIST_BASE_URL
  echo "Using externally configured MIST_BASE_URL."
fi

# Resolve relative E2E_BACKEND_JAR path against ROOT_DIR if needed
if [ -n "${E2E_BACKEND_JAR:-}" ] && [ ! -f "$E2E_BACKEND_JAR" ] && [ -f "$ROOT_DIR/$E2E_BACKEND_JAR" ]; then
  E2E_BACKEND_JAR="$ROOT_DIR/$E2E_BACKEND_JAR"
fi

# Launch backend
if [ -n "${E2E_BACKEND_JAR:-}" ] && [ -f "$E2E_BACKEND_JAR" ]; then
  echo "Starting backend JAR ($E2E_BACKEND_JAR) on 127.0.0.1:${E2E_BACKEND_PORT}..."
  java -jar "$E2E_BACKEND_JAR" > "$ARTIFACTS_DIR/backend.log" 2>&1 &
else
  echo "Starting backend via mvnw spring-boot:run on 127.0.0.1:${E2E_BACKEND_PORT}..."
  "$ROOT_DIR/backend/mvnw" -f "$ROOT_DIR/backend/pom.xml" spring-boot:run > "$ARTIFACTS_DIR/backend.log" 2>&1 &
fi
BE_PID=$!

echo "Waiting for backend readiness & demo seed completion at http://127.0.0.1:${E2E_BACKEND_PORT}/api/auth/me (up to 120s)..."
be_ready=0
be_code=""
for _ in $(seq 1 120); do
  if ! kill -0 "$BE_PID" >/dev/null 2>&1; then
    echo "ERROR: Backend process (PID ${BE_PID}) exited prematurely." >&2
    exit 1
  fi
  be_code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 2 "http://127.0.0.1:${E2E_BACKEND_PORT}/api/auth/me" || true)"
  case "$be_code" in
    200|401|403)
      if grep -qE 'Initialized Colleges, Majors, Students, Referrals, and Assessments|Boot seed mode: (NO-OP|WIPE REFUSED)' "$ARTIFACTS_DIR/backend.log" 2>/dev/null; then
        be_ready=1
        break
      fi
      ;;
  esac
  sleep 1
done

if [ "$be_ready" -ne 1 ]; then
  echo "ERROR: Backend or DataInitializer seeding did not become ready within 120s (last HTTP: ${be_code:-none})." >&2
  exit 1
fi
echo "Backend is ready and seeded (HTTP ${be_code})."

# Launch Vite loopback proxies
echo "Starting desktop loopback proxy on 127.0.0.1:${E2E_DESKTOP_PORT}..."
E2E_BACKEND_URL="http://127.0.0.1:${E2E_BACKEND_PORT}" \
  node "$ROOT_DIR/e2e/local-desktop-server.mjs" > "$ARTIFACTS_DIR/desktop.log" 2>&1 &
FE_PID=$!

echo "Starting mobile loopback proxy on 127.0.0.1:${E2E_MOBILE_PORT}..."
E2E_BACKEND_URL="http://127.0.0.1:${E2E_BACKEND_PORT}" \
  node "$ROOT_DIR/e2e/local-mobile-server.mjs" > "$ARTIFACTS_DIR/mobile.log" 2>&1 &
MOB_PID=$!

echo "Waiting for desktop and mobile proxies (up to 45s)..."
wait_for_http_200 "http://127.0.0.1:${E2E_DESKTOP_PORT}/medical-system/" "$FE_PID" "Desktop proxy" 45
wait_for_http_200 "http://127.0.0.1:${E2E_MOBILE_PORT}/" "$MOB_PID" "Mobile proxy" 45
echo "Desktop and mobile proxies are ready."

# Execute E2E suites sequentially
echo "=== [1/3] Running browser role crawl ==="
E2E_DESKTOP_URL="http://127.0.0.1:${E2E_DESKTOP_PORT}/medical-system/" \
E2E_MOBILE_URL="http://127.0.0.1:${E2E_MOBILE_PORT}/" \
E2E_BACKEND_URL="http://127.0.0.1:${E2E_BACKEND_PORT}" \
  node "$ROOT_DIR/e2e/browser-role-crawl.cjs"

echo "=== [2/3] Running API E2E suite ==="
node "$ROOT_DIR/e2e/run-e2e.mjs" "http://127.0.0.1:${E2E_BACKEND_PORT}"

echo "=== [3/3] Running 2-account trial dry run ==="
node "$ROOT_DIR/e2e/run-trial-e2e.mjs" "http://127.0.0.1:${E2E_BACKEND_PORT}" --mist-url "$MIST_BASE_URL"

echo "Full-stack E2E suite completed successfully."
