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
# Cluster controllers (official charts, pinned versions). Their IAM roles: infra/aws/eks/controllers.tf
LBC_CHART_VERSION=3.7.1          # AWS Load Balancer Controller: Ingress -> ALB
EXTERNAL_DNS_CHART_VERSION=1.24.0 # external-dns: Ingress host -> Route 53 record
FLUENT_BIT_CHART_VERSION=0.2.1    # aws-for-fluent-bit: container logs -> CloudWatch Logs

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
vpc_id=$(tf network vpc_id)
vpc_cidr=$(tf network vpc_cidr)
hostname=$(tf dns hostname)
certificate_arn=$(tf dns certificate_arn)
photo_results_queue=$(tf serverless results_queue_url)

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

# Optional: the Gemini key for the AI support chat. You create it once by hand (docs: 07);
# without it the offline demo assistant answers.
gemini_args=()
if aws secretsmanager describe-secret --region "$region" --secret-id damdi/gemini >/dev/null 2>&1; then
  aws secretsmanager get-secret-value --region "$region" --secret-id damdi/gemini --query SecretString --output text \
    | sed 's/^/GEMINI_API_KEY=/' \
    | kubectl -n "$ns" create secret generic damdi-gemini --from-env-file=/dev/stdin --dry-run=client -o yaml \
    | kubectl apply -f -
  gemini_args=(--set services.order-service.env.SUPPORT_ASSISTANT=gemini
               --set services.order-service.secretEnv.GEMINI_API_KEY=damdi-gemini)
  echo "Support chat: Gemini"
else
  echo "Support chat: offline demo assistant (no secret damdi/gemini)"
fi

echo "== Cluster controllers in kube-system (install or update)"
# Reuse the admission CA on upgrades. A new CA can reach the API server before
# the controller reloads its serving certificate from the mounted Secret.
helm upgrade --install aws-load-balancer-controller aws-load-balancer-controller \
  --repo https://aws.github.io/eks-charts --version "$LBC_CHART_VERSION" \
  --namespace kube-system \
  --set clusterName="$cluster" \
  --set region="$region" \
  --set vpcId="$vpc_id" \
  --set serviceAccount.name=aws-load-balancer-controller \
  --set keepTLSSecret=true --set replicaCount=1 \
  --set enableServiceMutatorWebhook=false \
  --wait --timeout 5m
# The app hostname is the zone apex. Keep ownership TXT records under it
# (_external-dns-a.aws.example.com), otherwise a-aws.example.com is outside our zone.
helm upgrade --install external-dns external-dns \
  --repo https://kubernetes-sigs.github.io/external-dns/ --version "$EXTERNAL_DNS_CHART_VERSION" \
  --namespace kube-system \
  --set provider.name=aws \
  --set serviceAccount.name=external-dns \
  --set "sources={ingress}" \
  --set "domainFilters={$hostname}" \
  --set policy=sync \
  --set txtOwnerId=damdi \
  --set-string "txtPrefix=_external-dns-%{record_type}." \
  --set "env[0].name=AWS_DEFAULT_REGION" --set "env[0].value=$region" \
  --wait --timeout 5m
# Logs of namespace damdi only (the file names in /var/log/containers are pod_namespace_container),
# JSON lines unpacked under "data", one stream per pod and container. Log group: infra/aws/logging.
helm upgrade --install aws-for-fluent-bit aws-for-fluent-bit \
  --repo https://aws.github.io/eks-charts --version "$FLUENT_BIT_CHART_VERSION" \
  --namespace kube-system \
  --set fullnameOverride=aws-for-fluent-bit \
  --set serviceAccount.name=aws-for-fluent-bit \
  --set input.path='/var/log/containers/*_damdi_*.log' \
  --set filter.keepLog=Off \
  --set cloudWatchLogs.region="$region" \
  --set cloudWatchLogs.logGroupName=/damdi/eks/app \
  --set cloudWatchLogs.autoCreateGroup=false \
  --set cloudWatchLogs.logStreamPrefix=app- \
  --set "cloudWatchLogs.logStreamTemplate=\$kubernetes['pod_name'].\$kubernetes['container_name']" \
  --wait --timeout 5m

app_values=(
  --values "$chart/values-aws.yaml"
  --set image.registry="$registry"
  --set-string image.tag="$tag"
  --set database.host="$db_host"
  --set storage.buckets.raw="$bucket_raw"
  --set storage.buckets.processed="$bucket_processed"
  --set storage.buckets.images="$bucket_images"
  --set gateway.trustedProxies="$vpc_cidr"
  --set services.courier-service.env.PHOTO_RESULTS_QUEUE_URL="$photo_results_queue"
  "${gemini_args[@]}"
  --set ingress.host="$hostname"
  --set ingress.certificateArn="$certificate_arn"
  --set-file gateway.defaultConf=deploy/compose/gateway/default.conf.template
  --set-file gateway.routes=deploy/compose/gateway/routes.inc.template
)

# Exercise the actual admission webhook before Helm changes the Deployments.
# Local rendering needs an explicit resolver because lookup is disabled.
echo "== Checking Ingress admission"
ingress=$(helm template damdi "$chart" -n "$ns" "${app_values[@]}" \
  --set gateway.resolver=127.0.0.1 --show-only templates/ingress.yaml)
for attempt in {1..12}; do
  if kubectl -n "$ns" apply --server-side --dry-run=server --force-conflicts -f - <<<"$ingress"; then
    break
  fi
  if (( attempt == 12 )); then
    echo "Ingress admission failed before app upgrade" >&2
    exit 1
  fi
  sleep 5
done

echo "== helm upgrade --install (db-init Job first, then the app; waits until all pods are ready)"
helm upgrade --install damdi "$chart" \
  --namespace "$ns" \
  "${app_values[@]}" \
  --force-conflicts \
  --wait --timeout 15m
# --force-conflicts: the chart is the source of truth. Helm 4 tracks which tool owns each field;
# after a manual `kubectl scale` kubectl owns the replica count, and without this flag Helm would
# refuse to set it back.

kubectl -n "$ns" get pods -o wide

echo "== Waiting for the load balancer (first time ~2-3 minutes)"
for _ in $(seq 60); do
  alb=$(kubectl -n "$ns" get ingress damdi -o jsonpath='{.status.loadBalancer.ingress[0].hostname}' 2>/dev/null || true)
  [[ -n "$alb" ]] && break
  sleep 5
done
if [[ -z "$alb" ]]; then
  kubectl -n "$ns" describe ingress damdi >&2
  exit 1
fi
echo "Load balancer: $alb"
echo "== Checking public HTTPS, frontend configuration and catalogue"
deadline=$((SECONDS + 300))
while true; do
  if curl -fsS --max-time 10 "https://$hostname/" -o /dev/null &&
     curl -fsS --max-time 10 "https://$hostname/config.json" | jq -e '.defaultLanguage and .supportedLanguages' >/dev/null &&
     curl -fsS --max-time 10 "https://$hostname/api/restaurants?lang=ru" | jq -e 'type == "array"' >/dev/null; then
    echo "App: https://$hostname"
    break
  fi
  if (( SECONDS >= deadline )); then
    echo "Public checks failed. Check DNS, ALB health and gateway logs." >&2
    exit 1
  fi
  sleep 10
done
