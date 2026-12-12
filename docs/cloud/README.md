# Dämdi in the cloud

Course project: run the same Dämdi images on a cloud platform, built entirely from code.
First on **AWS** (practice, paid from free-plan credits, Region `ap-southeast-2` because the
new AWS sign-up experience fixes the Region from the contact address), then on **Yandex Cloud** (the final target).
What the app needs from any platform is listed in [../deployment-inventory.md](../deployment-inventory.md).

**Preparing the demonstration?** → [DEMO.md](DEMO.md).
**Just want to deploy or shut down?** → [aws/RUNBOOK.md](aws/RUNBOOK.md): all the commands in order,
including what's optional (Gemini key, CI/CD) and how to delete everything at the end.

## Local → cloud

| Local piece | AWS | Yandex Cloud | Course requirement |
|---|---|---|---|
| creating things by hand | Terraform, state in an S3 bucket | Terraform, state in Object Storage | Terraform + state bucket |
| home network | VPC: public/private subnets, NAT, security groups | VPC: subnets, NAT gateway, security groups | VPC |
| passwords in `.env` | IAM roles and policies; CI signs in with OIDC (no stored keys) | service accounts and roles | IAM |
| `postgres` container | RDS for PostgreSQL | Managed Service for PostgreSQL | managed Postgres |
| `minio` | S3 | Object Storage | object storage |
| `docker compose build` | images in ECR | Container Registry | registry + Docker |
| docker compose | EKS | Managed Service for Kubernetes | managed Kubernetes |
| `localhost:8080` | ALB + ACM certificate | ALB + Certificate Manager | Ingress: ALB + TLS |
| typing commands | GitHub Actions: test → build → push → deploy | same workflow, other target | CI/CD |
| `photo-verifier` container | Lambda on S3 upload + Rekognition; support chat uses Gemini | Cloud Function + Vision / YandexGPT | serverless + AI |
| `docker logs` | CloudWatch Logs | Cloud Logging | logging |
| no costs | tags, AWS Budgets, Cost Explorer | labels, budgets, billing | FinOps |

The Kubernetes part (one Helm chart) is shared by both clouds. Only the Terraform differs.

## Where the code lives

```
infra/aws/bootstrap/   state bucket + budget (applied once, never destroyed)
infra/aws/backend.hcl  shared backend settings, generated, git-ignored
infra/aws/network/     VPC, subnets, NAT (destroy after each session: the NAT costs money)
infra/aws/storage/     S3 buckets + ECR repositories (kept, cents per month)
infra/aws/database/    RDS PostgreSQL (destroy after each session, before network)
infra/aws/dns/         Route 53 zone aws.<domain> + ACM certificate (kept, $0.50/month)
infra/aws/serverless/  Lambda photo-verifier, SQS queues, S3 trigger (kept, ~free while idle)
infra/aws/github/      GitHub Actions OIDC provider + deploy role (kept, free)
infra/aws/logging/     CloudWatch log group, saved queries, alarms → email (kept, ~$0.20/month)
infra/aws/finops/      daily budget, cost anomaly detection, evening leftovers reminder (kept, ~free)
infra/aws/eks/         EKS cluster, nodes, IAM roles (destroy after each session, first)
deploy/helm/damdi/     Helm chart: the app in Kubernetes (shared by AWS and Yandex)
```

Session start: network → database → eks → `scripts/cloud/deploy.sh <tag>`.
Session end: `helm uninstall` → wait until the ALB is gone → eks → database → network.

Security groups and IAM roles live in the stack of the thing they protect or empower
(database firewall with the database, node roles with EKS, ...), not in one central place.

## Design decision: keep the nginx gateway

The cloud load balancer terminates HTTPS and forwards **everything** to the existing nginx
gateway inside Kubernetes. nginx keeps doing what it does locally: path routing, login and
partner-form rate limits, blocking `/internal` and `/actuator`, adding `X-Request-Id`. The
behaviour is therefore identical locally, on AWS and on Yandex.

## Phases

| # | Phase | Status |
|---|---|---|
| 0 | [Account safety, budget alarms, tools](aws/00-account-and-tools.md) | done |
| 1 | [Terraform bootstrap: state bucket + budget](aws/01-terraform-bootstrap.md) | done |
| 2 | [Network: VPC, subnets, NAT, routes, S3 endpoint](aws/02-network.md) | done |
| 3 | [Data: S3 buckets, ECR repositories, RDS Postgres (+ its security group)](aws/03-data.md) | done |
| 4 | [Docker images → ECR (+ S3 via IAM role in the code)](aws/04-images.md) | done |
| 5 | [EKS cluster (+ node IAM roles, pod IAM) + Helm chart for the app](aws/05-eks.md) | done |
| 6 | [Ingress: ALB + HTTPS (ACM) + DNS (Route 53, external-dns)](aws/06-ingress.md) | done |
| 7 | [Serverless + AI: Lambda + Rekognition photo check, SQS, Gemini support chat](aws/07-serverless-ai.md) | done |
| 8 | [CI/CD with GitHub Actions (OIDC role, no stored keys; CRITICAL-vulnerability gate)](aws/08-cicd.md) | done |
| 9 | [Logging: Fluent Bit → CloudWatch Logs, Logs Insights, alarms → email](aws/09-logging.md) | done |
| 10 | [FinOps: daily budget, anomaly detection, leftovers reminder, cost report, tag coverage](aws/10-finops.md) | done |
| 11 | [Demonstration: requirements map, 15-min script, evidence collector, Q&A](DEMO.md) | done (rehearsal pending) |
| Y | The same on Yandex Cloud | |

## Cost (AWS, ap-southeast-2 Sydney, rough)

| Thing | ≈ $/hour |
|---|---|
| EKS control plane | 0.10 |
| 1 × m7i-flex.large worker node (2 vCPU, 8 GB) | 0.12 |
| NAT gateway | 0.06 |
| Application Load Balancer (+ its public IPs) | 0.04 |
| RDS db.t4g.micro | 0.02 |
| public IPv4 addresses, logs, S3, Lambda, Rekognition | 0.02 |
| **Total while running** | **≈ 0.36/h ≈ $8.50/day** |

**Rule: `terraform destroy` at the end of every work session.** Running nonstop, $120 of credit
lasts about two weeks. Destroyed after each session, it covers about 350 running hours. Only the
state bucket and the container images stay between sessions, and they cost a few cents.
