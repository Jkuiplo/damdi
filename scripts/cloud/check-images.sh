#!/usr/bin/env bash
# Read-only security check for an existing ECR tag, including previously pushed images.
set -euo pipefail
tag=${1:?Usage: check-images.sh TAG [image ...]}
shift
images=("$@")
if (( ! ${#images[@]} )); then
  images=(restaurant-service order-service courier-service frontend)
fi
region=${AWS_REGION:-$(aws configure get region)}

echo "== Vulnerability scan of tag $tag"
critical_total=0
for name in "${images[@]}"; do
  args=(--region "$region" --repository-name "damdi/$name" --image-id "imageTag=$tag")
  echo "Checking damdi/$name"
  aws ecr wait image-scan-complete "${args[@]}"
  # Counts cover the entire image. Avoid CLI pagination of individual findings.
  if ! counts=$(aws ecr describe-image-scan-findings "${args[@]}" --no-paginate --output json |
    jq -ces '
      if length == 1 and .[0].imageScanStatus.status == "COMPLETE"
      then .[0].imageScanFindings.findingSeverityCounts
      else error("expected one completed ECR scan") end
      | select(type == "object")
      | select(all(.[]; type == "number" and . >= 0 and . == floor))
    '); then
    echo "Missing or invalid ECR scan for damdi/$name:$tag. Cannot verify this image." >&2
    exit 1
  fi
  printf '%-28s %s\n' "damdi/$name" "$counts"
  critical=$(jq -er '.CRITICAL // 0' <<<"$counts")
  critical_total=$((critical_total + critical))
done
if (( critical_total > 0 )); then
  echo "CRITICAL vulnerabilities: $critical_total. Details:"
  echo "  aws ecr describe-image-scan-findings --repository-name damdi/<image> --image-id imageTag=$tag \\"
  echo "    --query 'imageScanFindings.findings[?severity==\`CRITICAL\`].[name,attributes[0].value]' --output text"
  if [[ ${FAIL_ON_CRITICAL:-true} == true ]]; then
    echo "Security gate: failed (the images are in ECR, but don't deploy them)."
    exit 2
  fi
fi
