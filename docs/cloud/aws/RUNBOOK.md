# Runbook: deploy Dämdi on AWS, and shut it down
> [Защита и включение мониторинга EKS](LIVE_DEFENSE_RU.md)

Commands only, in the right order. The _why_ behind every step is in the phase guides
(`00`–`08` in this folder); each section links to the one it comes from.

Three parts:

- **A. One-time setup**: the "kept" stacks. Cheap, created once, left running.
- **B. Session**: bring the expensive part up, work or demo, take it down. **≈ $0.36/hour.**
- **C. End of the course**: delete everything.

Every block assumes:

```bash
export AWS_PROFILE=damdi
cd ~/code/java/damdi
```

**Terraform rule:** read `terraform plan`/`apply` output before typing `yes`. If it wants to
**destroy** something you didn't expect, answer `no`.

## What runs where

| Stack (`infra/aws/…`)     | Contains                                            | Kept?       | Cost                        |
| ------------------------- | --------------------------------------------------- | ----------- | --------------------------- |
| `bootstrap`               | Terraform state bucket, budget alert                | kept        | cents                       |
| `storage`                 | 3 S3 buckets, 4 ECR image repositories              | kept        | cents                       |
| `dns`                     | Route 53 zone `aws.<domain>`, TLS certificate       | kept        | $0.50/month                 |
| `serverless`              | photo-verifier Lambda, SQS queues, S3 trigger       | kept        | ~0 while idle               |
| `github`                  | OIDC login + role for GitHub Actions                | kept        | free                        |
| `logging`                 | CloudWatch dashboard, log group, saved queries, alarms → email | kept        | ~$0.20/month + cents per GB |
| `finops`                  | daily budget, anomaly detection, 23:00 reminder     | kept        | ~free                       |
| `network`                 | VPC, subnets, **NAT gateway**                       | per session | ~$0.06/h                    |
| `database`                | RDS PostgreSQL                                      | per session | ~$0.02/h                    |
| `eks`                     | Kubernetes cluster + 1 node, IAM roles              | per session | ~$0.22/h                    |
| _(created by Kubernetes)_ | **Application Load Balancer**                       | per session | ~$0.04/h                    |

---

## A. One-time setup

### A0. Tools and AWS login ([00](00-account-and-tools.md))

Required: `aws` CLI v2, `terraform` ≥ 1.10, `kubectl`, `helm` 4, `docker`, `jq`, `node` 24,
`gh` (only for CI/CD). The AWS profile `damdi` must exist (`aws configure --profile damdi`).

```bash
./scripts/cloud/check-tools.sh     # every line "ok"
```

### A1. Terraform state bucket + budget ([01](01-terraform-bootstrap.md))

```bash
cd infra/aws/bootstrap
cp terraform.tfvars.example terraform.tfvars && nano terraform.tfvars   # budget_email
mv backend.tf backend.tf.off
terraform init && terraform apply
terraform output -raw backend_hcl > ../backend.hcl
mv backend.tf.off backend.tf
terraform init -backend-config=../backend.hcl -migrate-state            # "yes"
rm terraform.tfstate terraform.tfstate.backup
```

`infra/aws/backend.hcl` is used by every other stack. If you lose it, rerun the `output` line.

### A2. Storage: buckets + image registry ([03](03-data.md))

```bash
cd ~/code/java/damdi/infra/aws/storage
cp terraform.tfvars.example terraform.tfvars && nano terraform.tfvars
#   cors_allowed_origins = ["https://aws.jkuiplo.xyz", "http://localhost:8080"]
terraform init -backend-config=../backend.hcl && terraform apply
```

### A3. Domain and certificate ([06](06-ingress.md))

```bash
cd ~/code/java/damdi/infra/aws/dns
cp terraform.tfvars.example terraform.tfvars && nano terraform.tfvars   # domain = "jkuiplo.xyz"
terraform init -backend-config=../backend.hcl
terraform apply -target=aws_route53_zone.app
terraform output name_servers
```

At your registrar, add **4 NS records** with host **`aws`**, one per name server. Wait until this
lists them:

```bash
curl -s "https://dns.google/resolve?name=aws.jkuiplo.xyz&type=NS" | jq -r '.Answer[].data'
```

Then:

```bash
terraform apply          # certificate; waits until it's issued (2–10 min)
```

### A4. Serverless photo check ([07](07-serverless-ai.md))

```bash
cd ~/code/java/damdi
./scripts/cloud/build-function.sh
cd infra/aws/serverless
terraform init -backend-config=../backend.hcl && terraform apply
```

Rerun both commands whenever the code in `functions/photo-verifier` changes.

### A5. CI/CD login for GitHub ([08](08-cicd.md)), optional

Skip it if you deploy by hand (B3a).

```bash
cd ~/code/java/damdi/infra/aws/github
terraform init -backend-config=../backend.hcl && terraform apply
gh variable set AWS_ROLE_ARN --body "$(terraform output -raw role_arn)"
```

### A5b. Operations dashboard, logs and alarm emails ([09](09-logging.md))

```bash
cd ~/code/java/damdi/infra/aws/logging
cp terraform.tfvars.example terraform.tfvars && nano terraform.tfvars   # alert_email = "…"
terraform init -backend-config=../backend.hcl && terraform apply
terraform output -raw dashboard_url
```

Open the printed URL or **CloudWatch → Dashboards → damdi-operations**.
For an existing stack keep your current `terraform.tfvars` and run plan and apply in `logging` again.
The dashboard shows the last three hours. Generate traffic and complete a photo delivery
to populate the ALB and Lambda charts. Idle queues, absent errors and stopped resources
can leave gaps. Check the region and time range before investigating missing data.


Then click _Confirm subscription_ in the email from AWS. deploy.sh installs Fluent Bit itself.

### A5c. Cost guardrails ([10](10-finops.md))
Needs `logging` (A5b): the reminder uses its alert email.
```bash
cd ~/code/java/damdi/infra/aws/finops
cp terraform.tfvars.example terraform.tfvars && nano terraform.tfvars   # alert_email = "…"
terraform init -backend-config=../backend.hcl && terraform apply
```
Every evening at 23:00 (Astana) you get an email if a cluster, database, NAT gateway or load
balancer is still running. `./scripts/cloud/cost-report.sh` shows cost and remaining credit.

### A6. Gemini key for the support chat ([07](07-serverless-ai.md) step 4), optional

Without it, the support chat uses the offline demo assistant: everything else works the same.

```bash
read -rs GEMINI_KEY      # paste the key from aistudio.google.com, Enter
printf %s "$GEMINI_KEY" | aws secretsmanager create-secret --name damdi/gemini \
  --secret-string file:///dev/stdin --query Name --output text
unset GEMINI_KEY
```

$0.40/month. deploy.sh picks it up by itself.

---

## B. Session: up, use, down

### B1. Infrastructure up (≈ 25 min, mostly waiting)

The order matters: each stack reads the outputs of the ones before it. Hello me, i have a things to mention there. CICD pipeline wasn't checked, so check it before demonstration(or even skip it), and logging, if you(me(us)) want it, after you apply terraforms below, you should go to 09-logging.md and finish setup step 2

```bash
cd ~/code/java/damdi/infra/aws
(cd network  && terraform apply)     # ~3 min
(cd database && terraform apply)     # ~8 min
(cd eks      && terraform apply)     # ~15 min
```

First time in a folder (or after deleting `.terraform`): `terraform init -backend-config=../backend.hcl`
before `apply`.

### B2. Images

You need images in ECR for the commit you deploy. **Pick one:**

- **CI/CD** (A5 done): every push to `main` builds and scans them already. Nothing to do.
- **By hand** (clean git tree required):
  ```bash
  cd ~/code/java/damdi
  ./scripts/cloud/push-images.sh       # prints the tag at the end
  ```

### B3. Deploy the app (≈ 5 min)

**a. By hand:**

```bash
cd ~/code/java/damdi
./scripts/cloud/deploy.sh <tag>      # tag = git rev-parse --short=12 HEAD of the pushed commit
```

**b. Through the pipeline:**

```bash
gh workflow run "Deploy to AWS" && gh run watch
```

The first time on a new cluster, give the load balancer and DNS 2–5 minutes.

### B4. Check it works

```bash
curl -sI https://aws.jkuiplo.xyz | head -1          # HTTP/2 200
kubectl -n damdi get pods                           # all Running, READY 1/1
```

Open `https://aws.jkuiplo.xyz`. Demo accounts are the dev seed users (e.g. `courier@damdi.kz`).

### B5. Shut down: **in this order**

```bash
helm -n damdi uninstall damdi        # Kubernetes deletes the load balancer and the DNS record
sleep 90
aws elbv2 describe-load-balancers --query 'LoadBalancers[].LoadBalancerName' --output text
#   must print NOTHING. If "damdi" is listed: wait 30 s and check again.
cd ~/code/java/damdi/infra/aws
(cd eks      && terraform destroy)   # ~10 min
(cd database && terraform destroy)   # ~5 min
(cd network  && terraform destroy)   # ~2 min
```

**Why the order:** the load balancer isn't Terraform's, Kubernetes created it. Destroy the cluster
first, and nothing is left to delete it: it keeps billing and blocks deleting the network.

### B6. Make sure nothing expensive is left

```bash
aws eks list-clusters --query clusters --output text
aws rds describe-db-instances --query 'DBInstances[].DBInstanceIdentifier' --output text
aws ec2 describe-nat-gateways --filter Name=state,Values=available --query 'NatGateways[].NatGatewayId' --output text
aws elbv2 describe-load-balancers --query 'LoadBalancers[].LoadBalancerName' --output text
```

All four print nothing → only the kept stacks remain (cents per day).

---

## C. End of the course: delete everything

After B5. Reverse order of A (stacks that use other stacks go first):

```bash
cd ~/code/java/damdi/infra/aws
(cd finops     && terraform destroy)
(cd logging    && terraform destroy)     # deletes the stored logs too
(cd github     && terraform destroy)
(cd serverless && terraform destroy)
(cd dns        && terraform destroy)     # then remove the 4 "aws" NS records at the registrar
(cd storage    && terraform destroy)     # deletes all photos and images (force_destroy)
aws secretsmanager delete-secret --secret-id damdi/gemini --force-delete-without-recovery   # if A6
```

The **bootstrap** stack refuses `destroy` on purpose (`prevent_destroy`: it holds every stack's
state). Delete it last, in the console:

1. _S3_ → `damdi-tfstate-<account>` → **Empty** (type _permanently delete_) → **Delete**.
2. _Billing → Budgets_ → `damdi-monthly` → **Delete**.

---

## When something goes wrong

| Symptom                                                              | Fix                                                                                                                                       |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `network` destroy hangs / `DependencyViolation`                      | A load balancer is left over: _EC2 → Load Balancers_ → delete `damdi`, _Target Groups_ → delete `k8s-damdi-…`, then destroy again         |
| `deploy.sh`: image not found in ECR                                  | Push it first (B2), or wait for the CI run to finish                                                                                      |
| `deploy.sh`: helm "conflict … kubectl"                               | Old deploy.sh: `git pull`/use the current one (it has `--force-conflicts`)                                                                |
| Page doesn't open after deploy                                       | `kubectl -n damdi describe ingress damdi` (events at the bottom); a new ALB needs a few minutes                                           |
| Photo stays "checking"                                               | `kubectl -n damdi logs deploy/courier-service \| grep -i photo` (403 = run `eks` apply); `aws logs tail /aws/lambda/damdi-photo-verifier` |
| eks plan: "Unable to find remote state"                              | A kept stack is missing: apply `storage`, `dns`, `serverless` first                                                                       |
| No logs in `/damdi/eks/app`                                          | `kubectl -n kube-system logs daemonset/aws-for-fluent-bit` (AccessDenied = run `eks` apply; ResourceNotFound = apply `logging`)           |
| Node group stuck "creating" ~30 min                                  | Instance type not allowed on the free plan: keep the default `m7i-flex.large`                                                             |
| CI deploy: "Not authorized to perform sts:AssumeRoleWithWebIdentity" | `AWS_ROLE_ARN` variable missing/wrong (A5), or the run isn't on `main`                                                                    |
| Security gate fails (CRITICAL)                                       | New vulnerability in a base image: push a new commit (fresh build with `apk upgrade`); see [08](08-cicd.md)                               |
