#!/usr/bin/env bash
# What has the project cost? Real cost (credits excluded), by service, for this month; the
# free plan's remaining credit; the month's forecast; and which resources carry the Project tag.
#
#   ./scripts/cloud/cost-report.sh
#
# Cost Explorer charges $0.01 per query: one run makes 2 queries = $0.02 (the rest is free).
# Billing data lags 8-24 hours: today's session shows up tomorrow.
set -euo pipefail

region=${AWS_REGION:-$(aws configure get region)}
today=$(date -u +%F)
month_start=$(date -u +%Y-%m-01)
next_month=$(date -u -d "$month_start +1 month" +%F)
tomorrow=$(date -u -d "$today +1 day" +%F)
ce() { aws ce "$@" --region us-east-1 --output json; }   # Cost Explorer's API lives in us-east-1
no_credits='{"Not":{"Dimensions":{"Key":"RECORD_TYPE","Values":["Credit","Refund"]}}}'
money() { jq -r 'tonumber | . * 100 | round / 100 | tostring | "$" + .'; }

echo "== Real cost this month ($month_start .. $today), credits excluded, by service"
ce get-cost-and-usage --time-period Start="$month_start",End="$tomorrow" --granularity MONTHLY \
  --metrics UnblendedCost --filter "$no_credits" --group-by Type=DIMENSION,Key=SERVICE \
  | jq -r '[.ResultsByTime[].Groups[] | {s: .Keys[0], c: (.Metrics.UnblendedCost.Amount | tonumber)}]
           | group_by(.s) | map({s: .[0].s, c: (map(.c) | add)}) | sort_by(-.c)
           | (map(select(.c >= 0.005)) | .[] | "  \(.c * 100 | round / 100 | tostring | .[0:8] | (" " * (8 - length)) + .)  \(.s)"),
             "  --------",
             "  \(map(.c) | add // 0 | . * 100 | round / 100)  total"'

echo
echo "== Free plan credit (free API)"
aws freetier get-account-plan-state --region us-east-1 --output json \
  | jq -r '"  plan: \(.accountPlanType) \(.accountPlanStatus), expires \(.accountPlanExpirationDate[0:10])",
           "  remaining credit: $\(.accountPlanRemainingCredits.amount * 100 | round / 100)"'

echo
echo "== Forecast for the whole month (credits excluded)"
if fc=$(ce get-cost-forecast --time-period Start="$tomorrow",End="$next_month" --granularity MONTHLY \
          --metric UNBLENDED_COST --filter "$no_credits" 2>/dev/null); then
  echo "  rest of the month: $(jq -r '.Total.Amount' <<<"$fc" | money) (if you keep working like so far)"
else
  echo "  not available yet (Cost Explorer needs some days of history, or it's the last day of the month)"
fi

echo
echo "== Resources tagged Project=damdi right now (free API), by type"
aws resourcegroupstaggingapi get-resources --region "$region" --tag-filters Key=Project,Values=damdi \
  --query 'ResourceTagMappingList[].ResourceARN' --output json \
  | jq -r 'map(split(":") as $a | $a[2] + ":" + (if ($a[5] | contains("/")) then ($a[5] | split("/")[0])
             else ({"s3": "bucket", "sqs": "queue", "sns": "topic"}[$a[2]] // $a[5]) end))
           | group_by(.) | map("  \(length)\t\(.[0])") | .[]'
echo "  (per-session resources appear only while a session is up; terminated ones may linger ~1 h)"
