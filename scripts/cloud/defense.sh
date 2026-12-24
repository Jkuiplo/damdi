#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
export AWS_PAGER=""
export AWS_REGION="${AWS_REGION:-ap-southeast-2}"
service=restaurant-service
selector="app.kubernetes.io/name=$service,app.kubernetes.io/part-of=damdi"
die() { echo "$*" >&2; exit 1; }
db() {
  aws rds describe-db-instances --db-instance-identifier damdi --output table \
    --query 'DBInstances[0].{Status:DBInstanceStatus,MultiAZ:MultiAZ,Primary:AvailabilityZone,Standby:SecondaryAvailabilityZone,Endpoint:Endpoint.Address}'
}
case ${1:-} in
  db) db; exit ;;
  board|check|watch|probe|delete-one|load) ;;
  *) die "Usage: $0 board|check|watch|probe|delete-one|load|db" ;;
esac
ctx=$(kubectl config current-context)
k() { kubectl --context "$ctx" --request-timeout=10s -n damdi "$@"; }
server=$(k config view --minify -o jsonpath='{.clusters[0].cluster.server}')
expected=$(aws eks describe-cluster --name damdi --query cluster.endpoint --output text)
[[ $expected == https://* && $server == "$expected" ]] || die "Wrong EKS context: $ctx"
echo "EKS damdi · $AWS_REGION · $ctx"
snapshot() {
  date -Is
  k get hpa "$service"
  k get pods -l "$selector" -o wide
  k top nodes || echo "Metrics API unavailable" >&2
}
case $1 in
  watch) while true; do snapshot; sleep 5; done ;;
  delete-one)
    k rollout status deployment/"$service" --timeout=15s
    pods=$(k get pods -l "$selector" -o json)
    victim=$(jq -er '[.items[] | select(.metadata.deletionTimestamp == null and
      any(.status.conditions[]?; .type == "Ready" and .status == "True"))] |
      if length >= 2 then .[0].metadata.name else error("Need two Ready pods") end' <<<"$pods")
    [[ $victim == restaurant-service-* ]] || die "Unexpected pod"
    if [[ -n ${BOARD_CONFIRM_PID:-} ]]; then
      [[ $ctx == "$BOARD_CONTEXT" && $server == "$BOARD_SERVER" ]] && kill -0 "$BOARD_CONFIRM_PID" || die "Board closed or cluster changed"
    fi
    echo "Deleting only $victim"
    k delete pod "$victim" --wait=false
    exit ;;
esac
host=$(terraform -chdir=infra/aws/dns output -raw hostname)
[[ $host =~ ^[a-zA-Z0-9.-]+$ ]] || die "Invalid DNS output"
ingress=$(k get ingress -o json)
jq -e --arg host "$host" 'any(.items[].spec.rules[]?; .host == $host)' <<<"$ingress" >/dev/null || die "DNS does not match Ingress"
url="https://$host/api/restaurants?lang=ru"
request() { curl --max-time 4 -sS -o /dev/null -w '%{http_code} %{time_total}s' "$url"; }
case $1 in
  board) exec python3 scripts/cloud/board.py "$ctx" "$host" "$server" ;;
  check)
    snapshot
    k top pods -l "$selector"
    k get deployment
    db
    result=$(request)
    echo "$url $result"
    [[ $result == '200 '* ]] || die "Catalogue unavailable" ;;
  probe)
    failures=0
    total=0
    while true; do
      total=$((total+1))
      if ! result=$(request) || [[ $result != '200 '* ]]; then failures=$((failures+1)); fi
      echo "$(date +%T) $result failures=$failures/$total"
      sleep 1
    done ;;
  load)
    k get hpa "$service"
    k top pods -l "$selector"
    exec k6 run -e BASE_URL="https://$host" -e LIVE_DEMO=1 scripts/cloud/load-test.js ;;
esac
