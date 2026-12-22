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
  echo "Checking damdi/$name"
  repo=(--region "$region" --repository-name "damdi/$name")
  # BuildKit may wrap even a single platform in an index with attestations.
  # ECR scans the runnable manifest, which our EKS nodes pull for linux/amd64.
  digest=$(aws ecr batch-get-image "${repo[@]}" --image-ids "imageTag=$tag" --output json |
    jq -er '
      .images[0] as $image
      | ($image.imageManifest | fromjson) as $manifest
      | if $manifest.manifests then
          [$manifest.manifests[] | select(.platform.os == "linux" and .platform.architecture == "amd64")]
          | if length == 1 then .[0].digest else error("expected one linux/amd64 manifest") end
        else $image.imageId.imageDigest end
      | select(test("^sha256:[0-9a-f]{64}$"))
    ')
  args=("${repo[@]}" --image-id "imageDigest=$digest")
  echo "  $digest"
  # Scan-on-push may not have registered the scan immediately after docker push.
  for attempt in {1..7}; do
    if result=$(aws ecr wait image-scan-complete "${args[@]}" 2>&1); then
      break
    fi
    if [[ $result != *ScanNotFoundException* || $attempt == 7 ]]; then
      echo "$result" >&2
      exit 1
    fi
    sleep 5
  done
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
  if (( critical > 0 )); then
    echo "  aws ecr describe-image-scan-findings ${args[*]} --query 'imageScanFindings.findings[?severity==\`CRITICAL\`].name'"
  fi
  critical_total=$((critical_total + critical))
done
if (( critical_total > 0 )); then
  echo "CRITICAL vulnerabilities: $critical_total"
  if [[ ${FAIL_ON_CRITICAL:-true} == true ]]; then
    echo "Security gate: failed (the images are in ECR, but don't deploy them)."
    exit 2
  fi
fi
