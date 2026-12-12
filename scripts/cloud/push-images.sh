#!/usr/bin/env bash
# Build the app images and push them to ECR, tagged with the current git commit.
# The by-hand version of every step is in docs/cloud/aws/04-images.md; CI replaces this in Phase 8.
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
echo "Vulnerability scan of tag $tag (takes a minute after the push; empty = no findings or not done yet):"
for name in "${images[@]}"; do
  printf '%-28s ' "damdi/$name"
  aws ecr describe-image-scan-findings --region "$region" --repository-name "damdi/$name" --image-id imageTag="$tag" \
    --query 'imageScanFindings.findingSeverityCounts' --output json 2>/dev/null | jq -c . || echo "scan not available yet"
done
echo "Image tag for the deployment (Phase 5): $tag"
