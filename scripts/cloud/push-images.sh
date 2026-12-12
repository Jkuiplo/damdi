#!/usr/bin/env bash
# Build the app images and push them to ECR, tagged with the current git commit.
# The by-hand version of every step is in docs/cloud/aws/04-images.md. GitHub Actions runs this
# same script (Phase 8, .github/workflows/deploy-aws.yml).
#
# Security gate: waits for ECR's vulnerability scan and fails if an image has a CRITICAL finding
# (FAIL_ON_CRITICAL=false to only report).
#
# Usage:  ./scripts/cloud/push-images.sh                  all four images
#         ./scripts/cloud/push-images.sh frontend ...     only these
set -euo pipefail
cd "$(dirname "$0")/../.."

# image name -> folder with its Dockerfile
declare -A CONTEXT=(
  [restaurant-service]=services/restaurant-service
  [order-service]=services/order-service
  [courier-service]=services/courier-service
  [frontend]=frontend
)
images=("$@")
[[ ${#images[@]} -eq 0 ]] && images=(restaurant-service order-service courier-service frontend)
for name in "${images[@]}"; do
  [[ -n "${CONTEXT[$name]:-}" ]] || { echo "unknown image '$name' (known: ${!CONTEXT[*]})"; exit 1; }
done

# Tags are immutable in ECR and must say exactly which code is inside: refuse uncommitted changes.
if [[ -n "$(git status --porcelain)" ]]; then
  echo "Uncommitted changes. Commit first: the image tag is the commit, and a tag can't be pushed twice."
  git status --short
  exit 1
fi
tag=$(git rev-parse --short=12 HEAD)

region=${AWS_REGION:-$(aws configure get region)}
account=$(aws sts get-caller-identity --query Account --output text)
registry="$account.dkr.ecr.$region.amazonaws.com"
echo "Registry $registry, tag $tag"

# A 12-hour registry password from your AWS identity; docker keeps it in ~/.docker/config.json.
aws ecr get-login-password --region "$region" | docker login --username AWS --password-stdin "$registry"

for name in "${images[@]}"; do
  repo="damdi/$name"
  if aws ecr describe-images --region "$region" --repository-name "$repo" --image-ids imageTag="$tag" >/dev/null 2>&1; then
    echo "== $repo:$tag already in ECR, skipped"
    continue
  fi
  echo "== $repo:$tag"
  # amd64 = the processor type of the cluster's servers (Phase 5: m7i-flex.large)
  docker build --platform linux/amd64 -t "$registry/$repo:$tag" "${CONTEXT[$name]}"
  docker push "$registry/$repo:$tag"
done

echo
echo "In ECR now (newest first; size in bytes, compressed):"
for name in "${images[@]}"; do
  aws ecr describe-images --region "$region" --repository-name "damdi/$name" \
    --query 'reverse(sort_by(imageDetails,&imagePushedAt))[:3].[repositoryName,imageTags[0],to_string(imageSizeInBytes)]' \
    --output text
done
echo
echo "== Vulnerability scan of tag $tag (ECR scans each pushed image; waiting for the results)"
critical_total=0
for name in "${images[@]}"; do
  aws ecr wait image-scan-complete --region "$region" --repository-name "damdi/$name" --image-id imageTag="$tag"
  counts=$(aws ecr describe-image-scan-findings --region "$region" --repository-name "damdi/$name" \
    --image-id imageTag="$tag" --query 'imageScanFindings.findingSeverityCounts' --output json | jq -c '. // {}')
  printf '%-28s %s\n' "damdi/$name" "$counts"
  critical_total=$((critical_total + $(jq '.CRITICAL // 0' <<<"$counts")))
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
echo "Image tag for the deployment: $tag"
