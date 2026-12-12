#!/usr/bin/env bash
# Deploy (or update) Dämdi on the EKS cluster with Helm.
# Every step is explained in docs/cloud/aws/05-eks.md; CI runs the same script in Phase 8.
#
# Usage:  ./scripts/cloud/deploy.sh <image tag>         e.g. ./scripts/cloud/deploy.sh cb754371566d
# Needs:  the network, database and eks stacks applied, and the images pushed with that tag.
set -euo pipefail
cd "$(dirname "$0")/../.."

tag=${1:?"usage: $0 <image tag>   (the commit the images were pushed with, see scripts/cloud/push-images.sh)"}
ns=damdi
chart=deploy/helm/damdi

tf() { terraform -chdir="infra/aws/$1" output -raw "$2"; }   # read one output of a stack

echo "== Reading the Terraform outputs"
region=$(tf eks region)
cluster=$(tf eks cluster_name)
registry=$(tf storage registry)
db_host=$(tf database endpoint)
admin_secret=$(tf database admin_secret_arn)
app_secret=$(tf database app_secret_arn)
bucket_raw=$(tf storage bucket_raw)
bucket_processed=$(tf storage bucket_processed)
bucket_images=$(tf storage bucket_images)

echo "== Checking that the images with tag $tag are in ECR"
for repo in restaurant-service order-service courier-service frontend; do
  aws ecr describe-images --region "$region" --repository-name "damdi/$repo" --image-ids imageTag="$tag" >/dev/null \
    || { echo "damdi/$repo:$tag is not in ECR: run ./scripts/cloud/push-images.sh first"; exit 1; }
done

echo "== Connecting kubectl to cluster $cluster"
aws eks update-kubeconfig --region "$region" --name "$cluster" --alias "$cluster" >/dev/null
kubectl get nodes

echo "== Copying the secrets from Secrets Manager into Kubernetes Secrets (namespace $ns)"
kubectl create namespace "$ns" --dry-run=client -o yaml | kubectl apply -f -
# Values travel through pipes (never command-line arguments, never printed).
# "create --dry-run -o yaml | apply" = create or update.
aws secretsmanager get-secret-value --region "$region" --secret-id "$app_secret" --query SecretString --output text \
  | jq -r 'to_entries[] | "\(.key)=\(.value)"' \
  | kubectl -n "$ns" create secret generic damdi-secrets --from-env-file=/dev/stdin --dry-run=client -o yaml \
  | kubectl apply -f -
aws secretsmanager get-secret-value --region "$region" --secret-id "$admin_secret" --query SecretString --output text \
  | jq -r '"username=\(.username)", "password=\(.password)"' \
  | kubectl -n "$ns" create secret generic damdi-db-admin --from-env-file=/dev/stdin --dry-run=client -o yaml \
  | kubectl apply -f -

echo "== helm upgrade --install (db-init Job first, then the app; waits until all pods are ready)"
helm upgrade --install damdi "$chart" \
  --namespace "$ns" \
  --values "$chart/values-aws.yaml" \
  --set image.registry="$registry" \
  --set image.tag="$tag" \
  --set database.host="$db_host" \
  --set storage.buckets.raw="$bucket_raw" \
  --set storage.buckets.processed="$bucket_processed" \
  --set storage.buckets.images="$bucket_images" \
  --set-file gateway.defaultConf=deploy/compose/gateway/default.conf.template \
  --set-file gateway.routes=deploy/compose/gateway/routes.inc.template \
  --wait --timeout 15m

kubectl -n "$ns" get pods -o wide
echo
echo "Open the app:  kubectl -n $ns port-forward svc/gateway 8080:8080   then http://localhost:8080"
