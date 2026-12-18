#!/usr/bin/env bash
# Makes the settings file for compose.prod.yml (default: .env.production in the repository root).
#
#   scripts/setup-prod-env.sh                     ask for each value
#   scripts/setup-prod-env.sh --non-interactive   take the values from environment variables
#   scripts/setup-prod-env.sh --output FILE       write to FILE instead of .env.production
#
# The script generates the passwords for TiDB and RustFS. When the file already exists, the
# script keeps every value in it, the passwords too, and only asks again for the other values.
#
# With --non-interactive (or when stdin is not a terminal), the values come from environment
# variables with the same names, for example:
#   GEMINI_API_KEY=... GEMINI_MODEL=... FRONTEND_ORIGINS=https://app.example.com \
#     scripts/setup-prod-env.sh --non-interactive
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUTPUT="$ROOT/.env.production"
INTERACTIVE=1
[[ -t 0 ]] || INTERACTIVE=0

usage() {
    sed -n '2,15p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

while [[ $# -gt 0 ]]; do
    case "$1" in
        -o | --output)
            [[ $# -ge 2 ]] || { echo "error: $1 needs a file name" >&2; exit 2; }
            OUTPUT="$2"
            shift 2
            ;;
        -n | --non-interactive)
            INTERACTIVE=0
            shift
            ;;
        -h | --help)
            usage
            exit 0
            ;;
        *)
            echo "error: unknown option: $1" >&2
            usage >&2
            exit 2
            ;;
    esac
done

die() {
    echo "error: $*" >&2
    exit 1
}

warn() {
    echo "warning: $*" >&2
}

# --- Read the existing file -----------------------------------------------------------------
# The file is parsed, not sourced, so a value in it can never run as a command.
declare -A EXISTING=()
if [[ -f "$OUTPUT" ]]; then
    while IFS= read -r line || [[ -n "$line" ]]; do
        [[ "$line" =~ ^([A-Z][A-Z0-9_]*)=(.*)$ ]] || continue
        key="${BASH_REMATCH[1]}"
        value="${BASH_REMATCH[2]}"
        if [[ "$value" =~ ^\'(.*)\'$ ]]; then
            value="${BASH_REMATCH[1]}"
        fi
        EXISTING[$key]="$value"
    done < "$OUTPUT"
    echo "Found $OUTPUT. Its values are the defaults; the passwords in it stay the same."
fi

declare -A VALUES=()

# The current value of a setting, or $2 if it has none.
# Interactive: the existing file first, then the environment.
# Non-interactive: the environment first, so a CI job can change a value in an existing file.
current() {
    local key="$1" default="${2:-}"
    if [[ "$INTERACTIVE" -eq 0 && -n "${!key+set}" ]]; then
        printf '%s' "${!key}"
    elif [[ -n "${EXISTING[$key]+set}" ]]; then
        printf '%s' "${EXISTING[$key]}"
    elif [[ -n "${!key+set}" ]]; then
        printf '%s' "${!key}"
    else
        printf '%s' "$default"
    fi
}

# Docker Compose reads values in single quotes as they are, with no ${...} expansion.
# A value in single quotes cannot contain a single quote, so the script refuses those.
check_value() {
    local key="$1" value="$2"
    [[ "$value" != *"'"* ]] || die "$key must not contain a single quote (')."
    [[ "$value" != *$'\n'* ]] || die "$key must not contain a line break."
}

# ask KEY "Question" DEFAULT [secret]
ask() {
    local key="$1" question="$2" default="$3" secret="${4:-}" answer=""
    if [[ "$INTERACTIVE" -eq 1 ]]; then
        if [[ -n "$secret" ]]; then
            local hint="empty"
            [[ -n "$default" ]] && hint="keep the current value"
            read -r -s -p "$question [Enter = $hint]: " answer
            echo
        else
            read -r -p "$question [${default}]: " answer
        fi
    fi
    [[ -n "$answer" ]] || answer="$default"
    check_value "$key" "$answer"
    VALUES[$key]="$answer"
}

require() {
    local key="$1"
    [[ -n "${VALUES[$key]}" ]] || die "$key is required."
}

# A random password of $1 letters and digits.
random_secret() {
    local length="$1" secret=""
    while [[ ${#secret} -lt $length ]]; do
        secret+="$(LC_ALL=C tr -dc 'A-Za-z0-9' < /dev/urandom | head -c "$length" || true)"
    done
    printf '%s' "${secret:0:$length}"
}

GENERATED=()
# Keep the password from the existing file, else take it from the environment, else generate
# one. The environment never replaces a password in the file: TiDB would not accept it.
secret_value() {
    local key="$1" length="$2" value=""
    if [[ -n "${EXISTING[$key]+set}" ]]; then
        value="${EXISTING[$key]}"
    elif [[ -n "${!key+set}" ]]; then
        value="${!key}"
    fi
    if [[ -z "$value" ]]; then
        value="$(random_secret "$length")"
        GENERATED+=("$key")
    fi
    check_value "$key" "$value"
    VALUES[$key]="$value"
}

check_thinking_level() {
    local key="$1" level="${VALUES[$1]}"
    case "$level" in
        "" | minimal | low | medium | high | xhigh) ;;
        *) die "$key must be empty or one of: minimal, low, medium, high, xhigh." ;;
    esac
}

check_number() {
    [[ "${VALUES[$1]}" =~ ^[0-9]+$ ]] || die "$1 must be a whole number."
}

# --- Ask for the settings --------------------------------------------------------------------
[[ "$INTERACTIVE" -eq 1 ]] && echo && echo "Gemini (https://aistudio.google.com/apikey)"
ask GEMINI_API_KEY "Gemini API key" "$(current GEMINI_API_KEY)" secret
require GEMINI_API_KEY
ask GEMINI_MODEL "Gemini model" "$(current GEMINI_MODEL)"
require GEMINI_MODEL
ask GEMINI_THINKING_LEVEL "Thinking level (empty, minimal, low, medium, high, xhigh)" \
    "$(current GEMINI_THINKING_LEVEL)"
check_thinking_level GEMINI_THINKING_LEVEL
ask GEMINI_FALLBACK_MODEL "Backup model (empty = no backup)" "$(current GEMINI_FALLBACK_MODEL)"
ask GEMINI_FALLBACK_THINKING_LEVEL "Backup model thinking level" \
    "$(current GEMINI_FALLBACK_THINKING_LEVEL)"
check_thinking_level GEMINI_FALLBACK_THINKING_LEVEL
ask GEMINI_TIMEOUT_SECONDS "Gemini timeout in seconds" "$(current GEMINI_TIMEOUT_SECONDS 180)"
check_number GEMINI_TIMEOUT_SECONDS

[[ "$INTERACTIVE" -eq 1 ]] && echo && echo "Web app and sign-in"
ask FRONTEND_ORIGINS "Web app address(es), comma-separated (e.g. https://app.example.com)" \
    "$(current FRONTEND_ORIGINS)"
require FRONTEND_ORIGINS
IFS=',' read -r -a origins <<< "${VALUES[FRONTEND_ORIGINS]}"
for origin in "${origins[@]}"; do
    origin="${origin// /}"
    [[ "$origin" =~ ^https?://[^/]+$ ]] \
        || die "FRONTEND_ORIGINS: '$origin' must look like https://app.example.com (no path, no / at the end)."
done
ask SUPABASE_URL "Supabase URL (empty = sign-in off)" "$(current SUPABASE_URL)"
if [[ -n "${VALUES[SUPABASE_URL]}" && ! "${VALUES[SUPABASE_URL]}" =~ ^https:// ]]; then
    die "SUPABASE_URL must start with https://."
fi
ask SUPABASE_JWT_SECRET "Supabase legacy JWT secret (only for HS256 projects)" \
    "$(current SUPABASE_JWT_SECRET)" secret

[[ "$INTERACTIVE" -eq 1 ]] && echo && echo "API server"
ask API_BIND "Address to publish the API on (127.0.0.1 = only a reverse proxy on this host)" \
    "$(current API_BIND 127.0.0.1)"
ask API_PORT "Port to publish the API on" "$(current API_PORT 8000)"
check_number API_PORT
ask FORWARDED_ALLOW_IPS "Reverse proxy IPs to trust for X-Forwarded-* headers" \
    "$(current FORWARDED_ALLOW_IPS 127.0.0.1)"
ask MAX_UPLOAD_MB "Largest upload in MB, for PDF, PPTX and PPT (at most 100)" "$(current MAX_UPLOAD_MB 30)"
check_number MAX_UPLOAD_MB
# Gotenberg in compose.prod.yml accepts at most 100 MB (--api-body-limit).
(( 10#${VALUES[MAX_UPLOAD_MB]} >= 1 && 10#${VALUES[MAX_UPLOAD_MB]} <= 100 )) || die "MAX_UPLOAD_MB must be from 1 to 100."
ask MAX_PAGES "Most pages (PDF) or slides (PPTX, PPT) in one upload" "$(current MAX_PAGES 150)"
check_number MAX_PAGES
(( 10#${VALUES[MAX_PAGES]} >= 1 )) || die "MAX_PAGES must be 1 or more."

[[ "$INTERACTIVE" -eq 1 ]] && echo && echo "Gotenberg on another server (optional, see compose.gotenberg.yml)"
ask GOTENBERG_URL "Gotenberg address, e.g. https://convert.example.com (empty = the local container)" \
    "$(current GOTENBERG_URL)"
if [[ -n "${VALUES[GOTENBERG_URL]}" ]]; then
    [[ "${VALUES[GOTENBERG_URL]}" =~ ^https://[^/]+$ ]] \
        || die "GOTENBERG_URL must look like https://convert.example.com (no path, no / at the end)."
    ask GOTENBERG_USERNAME "Gotenberg username (the same as in .env.gotenberg)" \
        "$(current GOTENBERG_USERNAME solvefirst)"
    require GOTENBERG_USERNAME
    [[ "${VALUES[GOTENBERG_USERNAME]}" != *:* ]] || die "GOTENBERG_USERNAME must not contain a colon."
    ask GOTENBERG_PASSWORD "Gotenberg password (the same as in .env.gotenberg)" \
        "$(current GOTENBERG_PASSWORD)" secret
    require GOTENBERG_PASSWORD
else
    VALUES[GOTENBERG_USERNAME]=""
    VALUES[GOTENBERG_PASSWORD]=""
fi

[[ "$INTERACTIVE" -eq 1 ]] && echo && echo "Images (built by .github/workflows/docker-images.yml)"
ask IMAGE_REGISTRY "Registry and owner of the images" "$(current IMAGE_REGISTRY ghcr.io/reynadi531)"
[[ "${VALUES[IMAGE_REGISTRY]}" =~ ^[a-z0-9._:/-]+$ ]] \
    || die "IMAGE_REGISTRY must be lowercase, e.g. ghcr.io/reynadi531."
ask API_IMAGE_TAG "API image tag (latest, a release such as 1.2.3, or sha-<commit>)" \
    "$(current API_IMAGE_TAG latest)"
ask TIDB_IMAGE_TAG "TiDB image tag (the TiDB version; change it only to upgrade TiDB)" \
    "$(current TIDB_IMAGE_TAG v8.5.8)"
for key in API_IMAGE_TAG TIDB_IMAGE_TAG; do
    [[ "${VALUES[$key]}" =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$ ]] || die "$key is not a valid image tag."
done

# --- Database and storage passwords --------------------------------------------------------
VALUES[TIDB_APP_USER]="$(current TIDB_APP_USER solvefirst)"
VALUES[TIDB_APP_DATABASE]="$(current TIDB_APP_DATABASE solvefirst)"
check_value TIDB_APP_USER "${VALUES[TIDB_APP_USER]}"
check_value TIDB_APP_DATABASE "${VALUES[TIDB_APP_DATABASE]}"
secret_value TIDB_ROOT_PASSWORD 32
secret_value TIDB_APP_PASSWORD 32
secret_value RUSTFS_ACCESS_KEY 20
secret_value RUSTFS_SECRET_KEY 40

# TiDB sets its passwords only on the first start of a new cluster. New passwords for an
# existing database do not work: the API then cannot sign in.
if [[ " ${GENERATED[*]} " == *" TIDB_"* ]] && command -v docker > /dev/null \
    && docker volume inspect solvefirst_tikv-data > /dev/null 2>&1; then
    warn "The volume solvefirst_tikv-data exists, but this script made new TiDB passwords."
    warn "TiDB keeps the passwords from its first start. Restore the old $OUTPUT, or"
    warn "change the passwords in TiDB with ALTER USER before you start the API."
fi

# --- Write the file --------------------------------------------------------------------------
KEYS_PUBLIC=(
    GEMINI_API_KEY GEMINI_MODEL GEMINI_THINKING_LEVEL GEMINI_FALLBACK_MODEL
    GEMINI_FALLBACK_THINKING_LEVEL GEMINI_TIMEOUT_SECONDS
    FRONTEND_ORIGINS SUPABASE_URL SUPABASE_JWT_SECRET
    API_BIND API_PORT FORWARDED_ALLOW_IPS MAX_UPLOAD_MB MAX_PAGES
    GOTENBERG_URL GOTENBERG_USERNAME GOTENBERG_PASSWORD
    IMAGE_REGISTRY API_IMAGE_TAG TIDB_IMAGE_TAG
)
KEYS_GENERATED=(
    TIDB_APP_USER TIDB_APP_DATABASE TIDB_APP_PASSWORD TIDB_ROOT_PASSWORD
    RUSTFS_ACCESS_KEY RUSTFS_SECRET_KEY
)

umask 077
mkdir -p "$(dirname "$OUTPUT")"
temporary="$(mktemp "$OUTPUT.XXXXXX")"
trap 'rm -f "$temporary"' EXIT

{
    echo "# Settings for compose.prod.yml, made by scripts/setup-prod-env.sh on $(date -u +%Y-%m-%d)."
    echo "# Never commit this file. Run the script again to change a value."
    echo
    for key in "${KEYS_PUBLIC[@]}"; do
        echo "$key='${VALUES[$key]}'"
    done
    echo
    echo "# Generated. TiDB uses these passwords only on its first start: do not change them"
    echo "# here afterwards, change them in TiDB with ALTER USER first."
    for key in "${KEYS_GENERATED[@]}"; do
        echo "$key='${VALUES[$key]}'"
    done
} > "$temporary"

if [[ -f "$OUTPUT" ]]; then
    cp -p "$OUTPUT" "$OUTPUT.bak"
    chmod 600 "$OUTPUT.bak"
fi
mv "$temporary" "$OUTPUT"
trap - EXIT
chmod 600 "$OUTPUT"

echo
echo "Wrote $OUTPUT (only you can read it)."
if [[ ${#GENERATED[@]} -gt 0 ]]; then
    echo "Generated: ${GENERATED[*]}"
fi

# --- Check the file with Docker Compose ------------------------------------------------------
# With a Gotenberg on another server, every command also needs compose.prod.remote-gotenberg.yml.
COMPOSE_FILES=(compose.prod.yml)
[[ -n "${VALUES[GOTENBERG_URL]}" ]] && COMPOSE_FILES+=(compose.prod.remote-gotenberg.yml)
COMPOSE_ARGS=()
for file in "${COMPOSE_FILES[@]}"; do
    COMPOSE_ARGS+=(-f "$ROOT/$file")
done
if command -v docker > /dev/null && docker compose version > /dev/null 2>&1; then
    if docker compose "${COMPOSE_ARGS[@]}" --env-file "$OUTPUT" config -q; then
        echo "docker compose accepts the settings."
    else
        die "docker compose does not accept the settings. Read the message above."
    fi
else
    warn "Docker Compose was not found. The settings file was not checked."
fi

cat << EOF

Next steps:
  1. Get the prebuilt images:
       docker compose ${COMPOSE_FILES[*]/#/-f } --env-file ${OUTPUT#"$ROOT/"} pull
  2. Start the stack:
       docker compose ${COMPOSE_FILES[*]/#/-f } --env-file ${OUTPUT#"$ROOT/"} up -d --wait --remove-orphans
  3. Check the API:
       curl http://${VALUES[API_BIND]/0.0.0.0/127.0.0.1}:${VALUES[API_PORT]}/health
  4. Put a reverse proxy with TLS in front of port ${VALUES[API_PORT]}.
EOF
