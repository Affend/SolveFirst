#!/bin/sh
# Starts tidb-server. On the first start of a new cluster, TiDB also runs an SQL file that
# sets the root password and creates the app's database and user.
# The file is made from environment variables, so no password is stored in the image.
# TiDB runs the file only once: to change a password later, use ALTER USER.
set -eu

: "${TIDB_ROOT_PASSWORD:?TIDB_ROOT_PASSWORD is missing}"
: "${TIDB_APP_USER:?TIDB_APP_USER is missing}"
: "${TIDB_APP_PASSWORD:?TIDB_APP_PASSWORD is missing}"
: "${TIDB_APP_DATABASE:?TIDB_APP_DATABASE is missing}"

# A value inside '...' in SQL: double each backslash and each single quote.
sql_string() {
    printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e "s/'/''/g"
}
# A name inside `...` in SQL: double each backtick.
sql_name() {
    # shellcheck disable=SC2016 # the backticks are SQL, not a shell command
    printf '%s' "$1" | sed -e 's/`/``/g'
}

init_file="$(mktemp /tmp/tidb-init.XXXXXX)"
chmod 600 "$init_file"
cat > "$init_file" <<SQL
ALTER USER 'root'@'%' IDENTIFIED BY '$(sql_string "$TIDB_ROOT_PASSWORD")';
CREATE DATABASE IF NOT EXISTS \`$(sql_name "$TIDB_APP_DATABASE")\`;
CREATE USER IF NOT EXISTS '$(sql_string "$TIDB_APP_USER")'@'%' IDENTIFIED BY '$(sql_string "$TIDB_APP_PASSWORD")';
GRANT ALL PRIVILEGES ON \`$(sql_name "$TIDB_APP_DATABASE")\`.* TO '$(sql_string "$TIDB_APP_USER")'@'%';
SQL

# The passwords are now in the file. Remove them from the environment of tidb-server.
unset TIDB_ROOT_PASSWORD TIDB_APP_PASSWORD

exec /usr/local/bin/tidb-server --initialize-sql-file="$init_file" "$@"
