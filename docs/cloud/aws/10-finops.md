# Phase 10: FinOps (see, control, optimize cloud costs)

FinOps = managing cloud cost like an engineering problem: **see** where the money goes,
**control** it with alerts and guardrails, **optimize** it with decisions you can explain.

| What | Where |
|---|---|
| Daily budget, anomaly detection, evening "leftovers" reminder (kept) | [`infra/aws/finops/`](../../../infra/aws/finops/) |
| The reminder's code (Python) | `infra/aws/finops/leftovers/check.py` |
| Cost report (real cost, credit left, forecast, tag inventory) | [`scripts/cloud/cost-report.sh`](../../../scripts/cloud/cost-report.sh) |
| Tags on the node's server and disk | `infra/aws/eks/nodes.tf` (launch template) |
| Monthly $100 budget (since Phase 1) | `infra/aws/bootstrap/budget.tf` |

**Cost of this phase:** ~$0. Budgets (2 per account free), anomaly detection (free), the reminder
(Lambda + Scheduler free tier). `cost-report.sh`: $0.02 per run.

## 1. See: where does the money go?

### Prices (Sydney, per session hour and per idle day)

| Item | Running | Kept, idle |
|---|---|---|
| EKS control plane | $0.10/h | — |
| Node m7i-flex.large + 20 GB disk | ~$0.12/h | — |
| NAT gateway | ~$0.06/h | — |
| Load balancer | ~$0.03/h | — |
| RDS db.t4g.micro + 20 GB | ~$0.03/h | — |
| 3 public IPv4 | $0.015/h | — |
| DNS zone, Gemini secret, ECR, S3, Lambda/SQS, logs, alarms | ~$0.003/h | **≈ $0.05/day** |
| **Total** | **≈ $0.36/h ≈ $8.70/day** | **≈ $1.50/month** |

**Cost per session** (2 h working + ~1 h of create/destroy) ≈ 3 × $0.36 ≈ **$1.10**.
The free plan credit (~$180, check with the report) covers ~150 sessions.

### Tags
Every resource Terraform creates gets `Project=damdi`, `Env=aws-course`, `Stack=<stack>`,
`ManagedBy=terraform` (`default_tags` in each `providers.tf`). Things created by others get them
too: the load balancer (Ingress annotation, Phase 6) and, since this phase, the **node's EC2
server, disk and network cards** (a launch template; EKS creates those itself, so default_tags
never reached them). Untagged resources are "unowned cost", the classic FinOps problem.

**Limit of your account type:** turning tags into Cost Explorer columns ("cost by Stack") is a
*cost allocation tag* setting that only the organization's management account can switch on. In
the new AWS sign-up experience your project is a linked account, so it's not available (the API
answers *"Linked account doesn't have access to cost allocation tags"*). In a company account
you'd activate `Project` and `Stack` and get cost per team/stack. Here the report shows the
**tag inventory** instead: which resources carry `Project=damdi`.

### The report
```bash
./scripts/cloud/cost-report.sh
```
1. real cost this month by service, **credits excluded** (what it would cost without credits),
2. free plan: remaining credit and expiry,
3. forecast for the rest of the month,
4. resources tagged `Project=damdi`, by type.

Billing data lags **8–24 hours** (sometimes more): today's session appears tomorrow. In the
console: *Billing and Cost Management → Cost Explorer* (group by *Service*, filter *Charge
type ≠ Credit*), and *→ Credits*.

## 2. Control: alerts and guardrails

| Guardrail | Catches | Reacts after |
|---|---|---|
| **Evening reminder** (23:00 Astana) | "I forgot to shut down" | same evening |
| **Daily budget $5** (`damdi-daily`) | a day costlier than a session | ~1 day (billing lag) |
| **Cost Anomaly Detection** (`damdi-anomalies`) | unusual jump in one service | ~1 day, needs ~10 days of history to learn |
| **Monthly budget $100** (Phase 1) | the month going badly; forecast alert | days |

The reminder **only emails**: a small Lambda lists EKS clusters, RDS databases, NAT gateways and
load balancers; if any exist it sends *"Damdi: cloud resources still running"* with the hourly
cost and the shutdown order. It never deletes anything: a guardrail, not an autopilot.

## 3. Optimize: decisions and what they save

| Decision | Saves | Trade-off |
|---|---|---|
| **Session model**: destroy network, database, EKS after each session | ~$8/day (≈ 95%) | ~25 min to start, ~20 min to stop |
| **1 NAT gateway** instead of one per zone | ~$1.50/day | if zone 2a fails, private subnets lose internet |
| **Single-AZ RDS**, smallest Graviton class `db.t4g.micro` | ~$0.70/day vs Multi-AZ | a zone failure = database down; fine for a course |
| **1 free-tier-eligible node** (`m7i-flex.large`) | vs 2 nodes ~$2.90/day | no spare capacity; a node failure = downtime |
| **EKS standard support only** (`upgrade_policy STANDARD`) | $0.50/h × 24 = $12/day if a version entered extended support | must upgrade Kubernetes versions in time |
| **One load balancer** for everything (all paths → gateway) | ~$0.70/day per ALB avoided | one entry point to protect |
| **S3 gateway endpoint** | NAT's $0.059/GB on every photo/image | none (it's free) |
| **arm64 (Graviton) Lambdas** | ~20% per GB-second | the code must run on ARM (plain JS/Python: yes) |
| **Log retention 7 days**, only namespace `damdi` shipped | growing storage, noise | older logs gone |
| **ECR keeps 5 images**, untagged deleted after 1 day; S3 `incoming/` after 1 day | storage that would grow forever | can't roll back further than 5 versions |
| No Container Insights / control-plane logs | per-metric and per-GB charges | fewer built-in dashboards |

### Exercise: right-sizing (next session)
metrics-server (Phase 5) measures real usage. Compare it with what pods *reserve* (`requests`),
because the node must have room for the requests, not the usage:
```bash
kubectl top nodes
kubectl top pods -n damdi
kubectl -n damdi get pods -o custom-columns='POD:.metadata.name,CPU_REQ:.spec.containers[0].resources.requests.cpu,MEM_REQ:.spec.containers[0].resources.requests.memory'
```
Java services typically use ~400–500 MiB of their 640 MiB request and almost no CPU when idle:
memory, not CPU, decides the node size. Question to answer: would a smaller node fit all
requests (sum them up and compare with *Allocatable* in `kubectl describe node`)? On the free
plan the eligible types are limited (`./scripts/cloud/check-tools.sh` lists them).

## Steps

```bash
export AWS_PROFILE=damdi
cd ~/code/java/damdi/infra/aws/finops
cp terraform.tfvars.example terraform.tfvars && nano terraform.tfvars    # alert_email = "…"
terraform init -backend-config=../backend.hcl
terraform plan      # 10 to add: budget, anomaly monitor + subscription, Lambda, log group, 2 roles, 2 policies, schedule
terraform apply
```
(The `logging` stack must exist: the reminder uses its alert topic and confirmed email.)

Try the reminder now instead of waiting for 23:00:
```bash
aws lambda invoke --function-name damdi-leftovers-check /dev/stdout
#   {"leftovers": 0} with everything down: no email
```
In a session, run it again: you get the email within a minute.

Then:
```bash
cd ~/code/java/damdi && ./scripts/cloud/cost-report.sh
```
Console: *Budgets* → `damdi-daily`; *Cost Anomaly Detection* → monitor `damdi-services`;
*EventBridge → Schedules* → `damdi-leftovers-check`.

Next session's `eks` apply replaces the node group once (launch template): normal, the cluster
is new anyway.

## Checklist
- [ ] `finops` applied; the reminder runs by hand (`leftovers: 0`)
- [ ] In a session: the reminder email arrives when invoked
- [ ] `cost-report.sh` shows cost by service, remaining credit, tagged resources
- [ ] Next session: the EC2 node and its disk carry `Project=damdi` (EC2 console → Tags)
- [ ] You can explain: see/control/optimize, why credits are excluded from budgets, why tags
      matter, three optimizations with their trade-offs, why the reminder doesn't auto-delete
