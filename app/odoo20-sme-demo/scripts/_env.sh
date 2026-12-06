# shared by every script: load .env, pick docker (DOCKER="sudo docker" on a box where you are not in the docker group)
cd "$(dirname "${BASH_SOURCE[0]}")/.."
[ -f .env ] || { echo "no .env: run scripts/setup.sh first" >&2; exit 1; }
set -a; . ./.env; set +a
DC="${DOCKER:-docker} compose"

# wait until Odoo answers its login page (about two minutes at most)
wait_login() {
  local code
  for _ in $(seq 1 60); do
    code=$(curl -s -o /dev/null -w '%{http_code}' "http://$BIND:$ODOO_PORT/web/login" || true)
    [ "$code" = "200" ] && return 0
    sleep 2
  done
  echo "odoo did not answer on http://$BIND:$ODOO_PORT/web/login" >&2
  return 1
}
