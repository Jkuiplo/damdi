#!/usr/bin/env bash
# Collects proof that every course technology is really in use, while a session is up.
# Run it once during the rehearsal: if something fails live on demo day, you show these files.
#
#   ./scripts/cloud/demo-evidence.sh            -> demo-evidence/<date-time>/ (git-ignored)
#
# Read-only, except section 08: the end-to-end smoke test places one real order (test data in
# the dev database). Never prints secret values. Costs about $0.03 (Cost Explorer queries).
set -uo pipefail   # no -e: one failing section must not stop the others
cd "$(dirname "$0")/../.."

out="demo-evidence/$(date +%Y-%m-%d_%H%M)"
mkdir -p "$out"
region=${AWS_REGION:-$(aws configure get region)}
account=$(aws sts get-caller-identity --query Account --output text)
cluster=damdi
host=$(terraform -chdir=infra/aws/dns output -raw hostname 2>/dev/null || echo "aws.jkuiplo.xyz")
failed=()

# section <file> <title> <command...>: runs the command, saves title + command + output.
section() {
  local file=$1 title=$2; shift 2
  printf '%-34s' "$file"
  { echo "# $title"; echo "# $(date -Is)   \$ $*"; echo; } > "$out/$file"
  if bash -c "$*" >> "$out/$file" 2>&1; then echo "ok"; else echo "FAILED (see file)"; failed+=("$file"); fi
}

echo "Collecting into $out/  (account $account, region $region, https://$host)"

section 01-terraform-state.txt "Terraform: state files in the S3 bucket + resources of every stack" '
  aws s3 ls "s3://damdi-tfstate-'"$account"'/" --recursive --human-readable
  for s in bootstrap storage dns serverless github logging finops network database eks; do
    echo; echo "== stack $s"; terraform -chdir="infra/aws/$s" state list 2>&1 | sed "s/^/  /"
  done'

section 02-network.txt "VPC: network, subnets, NAT, S3 endpoint" '
  aws ec2 describe-vpcs --filters Name=tag:Project,Values=damdi --query "Vpcs[].[VpcId,CidrBlock,Tags[?Key==\`Name\`].Value|[0]]" --output table
  aws ec2 describe-subnets --filters Name=tag:Project,Values=damdi --query "Subnets[].[Tags[?Key==\`Name\`].Value|[0],CidrBlock,AvailabilityZone,MapPublicIpOnLaunch]" --output table
  aws ec2 describe-nat-gateways --filter Name=state,Values=available --query "NatGateways[].[NatGatewayId,SubnetId,NatGatewayAddresses[0].PublicIp]" --output table
  aws ec2 describe-vpc-endpoints --query "VpcEndpoints[].[VpcEndpointId,ServiceName,VpcEndpointType]" --output table'

section 03-iam.txt "IAM: least-privilege roles (pods, Lambda, GitHub) - no stored keys" '
  echo "== EKS Pod Identity: which Kubernetes service account gets which IAM role"
  aws eks list-pod-identity-associations --cluster-name '"$cluster"' --query "associations[].[namespace,serviceAccount,associationArn]" --output table
  for r in damdi-courier-service damdi-restaurant-service damdi-photo-verifier damdi-github-actions; do
    echo; echo "== role $r: inline policies"
    for p in $(aws iam list-role-policies --role-name $r --query PolicyNames --output text); do
      echo "-- $p"; aws iam get-role-policy --role-name $r --policy-name $p --query PolicyDocument --output json
    done
  done
  echo; echo "== GitHub role trust policy (only repo + main branch may log in)"
  aws iam get-role --role-name damdi-github-actions --query Role.AssumeRolePolicyDocument --output json
  echo; echo "== IAM users with access keys (only yours, for the CLI)"
  aws iam list-users --query "Users[].UserName" --output text'

section 04-database.txt "Managed PostgreSQL (RDS)" '
  aws rds describe-db-instances --query "DBInstances[].{id:DBInstanceIdentifier,engine:Engine,version:EngineVersion,class:DBInstanceClass,multiAZ:MultiAZ,encrypted:StorageEncrypted,public:PubliclyAccessible,storageGB:AllocatedStorage,status:DBInstanceStatus,passwordIn:MasterUserSecret.SecretArn}" --output json
  echo; echo "== databases and roles created by the db-init Job"; kubectl -n damdi logs job/db-init 2>/dev/null || echo "(job already cleaned up after success - normal)"'

section 05-storage-registry.txt "Object Storage (S3) + Container registry (ECR) + image scans" '
  for b in raw-uploads processed-data catalog-images; do
    echo "== s3://damdi-$b-'"$account"'"; aws s3 ls "s3://damdi-$b-'"$account"'/" --recursive --summarize | tail -2
  done
  echo; echo "== ECR repositories: newest images"
  for r in restaurant-service order-service courier-service frontend; do
    aws ecr describe-images --repository-name damdi/$r --query "reverse(sort_by(imageDetails,&imagePushedAt))[:2].[repositoryName,imageTags[0],imagePushedAt,imageScanFindingsSummary.findingSeverityCounts]" --output json | jq -c ".[]"
  done'

section 06-kubernetes.txt "Managed Kubernetes (EKS): cluster, node, pods, images, controllers" '
  aws eks describe-cluster --name '"$cluster"' --query "cluster.{name:name,version:version,status:status,endpointPublic:resourcesVpcConfig.endpointPublicAccess}" --output json
  kubectl get nodes -o wide
  echo; kubectl -n damdi get deploy -o wide
  echo; kubectl -n damdi get pods -o wide
  echo; kubectl -n kube-system get deploy,daemonset
  echo; kubectl top nodes; kubectl -n damdi top pods
  echo; echo "== helm releases"; helm list -A'

section 07-ingress-tls.txt "Ingress -> ALB + TLS certificate + DNS" '
  kubectl -n damdi get ingress damdi -o wide
  echo; echo "== http redirects to https"; curl -sI "http://'"$host"'" | head -3
  echo; echo "== https"; curl -sI "https://'"$host"'" | head -1
  echo; echo "== certificate and TLS version"
  echo | openssl s_client -connect "'"$host"':443" -servername "'"$host"'" 2>/dev/null | openssl x509 -noout -subject -issuer -dates
  echo | openssl s_client -connect "'"$host"':443" -servername "'"$host"'" 2>/dev/null | grep -E "^(New|Protocol)|Cipher is" | head -3
  echo; echo "== DNS delegation (NS of the subdomain) and the record"
  curl -s "https://dns.google/resolve?name='"$host"'&type=NS" | jq -r ".Answer[]?.data"
  curl -s "https://dns.google/resolve?name='"$host"'&type=A" | jq -r ".Answer[]?.data"
  echo; echo "== /internal and /actuator are not reachable from the internet"
  curl -s -o /dev/null -w "/internal/x -> %{http_code}\n" "https://'"$host"'/internal/x"
  curl -s -o /dev/null -w "/actuator/health -> %{http_code}\n" "https://'"$host"'/actuator/health"'

section 08-smoke-test.txt "End-to-end: one order through its whole life on the cloud (incl. photo -> Lambda -> Rekognition)" \
  "BASE_URL=https://$host ./scripts/smoke-test.sh"

section 09-cicd.txt "CI/CD: recent GitHub Actions runs" '
  gh run list --workflow "Deploy to AWS" --limit 5
  echo; gh run list --workflow CI --limit 5
  echo; echo "== repository variables (no AWS secrets stored)"; gh variable list; gh secret list'

section 10-serverless-ai.txt "Serverless + AI: Lambda, Rekognition verdicts, SQS queue" '
  aws lambda get-function-configuration --function-name damdi-photo-verifier --query "{runtime:Runtime,arch:Architectures[0],memoryMB:MemorySize,timeout:Timeout,env:Environment.Variables.VERIFIER_PROVIDER}" --output json
  echo; echo "== latest verification results (what Rekognition saw)"
  b=damdi-processed-data-'"$account"'
  for k in $(aws s3api list-objects-v2 --bucket $b --prefix verifications/ --query "reverse(sort_by(Contents,&LastModified))[:3].Key" --output text); do
    aws s3 cp "s3://$b/$k" - | jq -c "{checkedAt, verified, reason, labels: [.details.labels[]? | \"\(.name) \(.confidence)\"]}"
  done
  echo; echo "== Lambda log: photo checks in the last 24 h"
  aws logs filter-log-events --log-group-name /aws/lambda/damdi-photo-verifier --start-time $(( ($(date +%s) - 86400) * 1000 )) --filter-pattern "\"Photo checked\"" --query "events[-5:].message" --output text
  echo; echo "== SQS queues"
  for q in damdi-photo-results damdi-photo-results-dlq; do
    u=$(aws sqs get-queue-url --queue-name $q --query QueueUrl --output text)
    echo "$q: $(aws sqs get-queue-attributes --queue-url $u --attribute-names ApproximateNumberOfMessages --query Attributes.ApproximateNumberOfMessages --output text) waiting"
  done
  echo; echo "== support chat assistant"; kubectl -n damdi get deploy order-service -o jsonpath="{.spec.template.spec.containers[0].env[?(@.name==\"SUPPORT_ASSISTANT\")].value}"; echo'

section 11-logging.txt "Logging: CloudWatch Logs, the smoke test followed by request id, alarms" '
  aws logs describe-log-streams --log-group-name /damdi/eks/app --order-by LastEventTime --descending --max-items 10 --query "logStreams[].logStreamName" --output text | tr "\t" "\n"
  echo; echo "== Logs Insights: lines of the smoke test (request ids start with smoke-), by service"
  qid=$(aws logs start-query --log-group-name /damdi/eks/app --start-time $(( $(date +%s) - 3600 )) --end-time $(date +%s) \
    --query-string "filter data.requestId like /smoke-/ | stats count(*) as lines by coalesce(data.service.name, data.service) as service" --query queryId --output text)
  for _ in $(seq 20); do sleep 2; r=$(aws logs get-query-results --query-id $qid); [[ $(jq -r .status <<<"$r") == Complete ]] && break; done
  jq -r ".results[] | map(.value) | @tsv" <<<"$r"
  echo; echo "== alarms"; aws cloudwatch describe-alarms --alarm-name-prefix damdi --query "MetricAlarms[].[AlarmName,StateValue]" --output table'

section 12-finops.txt "FinOps: cost report, budgets, guardrails, tags on the node" '
  ./scripts/cloud/cost-report.sh
  echo; aws budgets describe-budgets --account-id '"$account"' --query "Budgets[].[BudgetName,TimeUnit,BudgetLimit.Amount,CalculatedSpend.ActualSpend.Amount]" --output table
  echo; aws scheduler get-schedule --name damdi-leftovers-check --query "{schedule:ScheduleExpression,tz:ScheduleExpressionTimezone,state:State}" --output json
  echo; echo "== the node (created by EKS) is tagged too"
  aws ec2 describe-instances --filters Name=tag:Project,Values=damdi Name=instance-state-name,Values=running --query "Reservations[].Instances[].[InstanceId,InstanceType,Tags[?Key==\`Stack\`].Value|[0]]" --output table'

cat > "$out/SCREENSHOTS.md" <<MD
# Screenshots to take by hand (console pages), $(date +%F)

1. Browser: https://$host with the padlock clicked open (certificate for $host, Amazon)
2. The app on the phone: courier map + "Photo verified" / order DELIVERED
3. VPC → Your VPCs → damdi → Resource map
4. EKS → Clusters → damdi → Resources → Workloads (namespace damdi)
5. RDS → Databases → damdi (Configuration: engine, class, encryption, not public)
6. EC2 → Load Balancers → damdi → Listeners (80 → redirect, 443 → certificate) + Resource map (healthy target)
7. ECR → damdi/order-service → image list with scan results
8. Lambda → damdi-photo-verifier → diagram with the S3 trigger; Monitor tab
9. SQS → damdi-photo-results → Monitoring (messages sent/received/deleted)
10. GitHub → Actions → a green "Deploy to AWS" run (the job graph) + Settings → Secrets: no AWS keys
11. CloudWatch → Logs Insights → saved query "damdi/2 follow one request" with results
12. CloudWatch → Alarms (damdi-app-errors, damdi-photo-results-dlq) + an alarm email
13. Billing → Budgets (damdi-monthly, damdi-daily) and Cost Explorer by service
MD

echo
echo "Saved in $out/  (text files + SCREENSHOTS.md: the console pages to capture by hand)"
if (( ${#failed[@]} )); then
  echo "Sections with errors: ${failed[*]}  - open the file to see why; rerun after fixing."
  exit 1
fi
