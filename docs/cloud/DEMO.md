# Demonstration: showing that every technology is really in use
> [Защита за 6–8 минут · CloudWatch, удаление Pod, HPA, Terraform и RDS](aws/LIVE_DEFENSE_RU.md)

What to show your teacher, in what order, with what commands, and what to do if something fails.
Commands for starting and stopping the cloud: [aws/RUNBOOK.md](aws/RUNBOOK.md).

- [1. The rehearsal session](#1-the-rehearsal-session-do-this-once-before-the-demo): do it once, collect evidence
- [2. Architecture](#2-architecture): the one picture
- [3. Requirements map](#3-requirements-map): each requirement → code → live → proof
- [4. Demo script (15 min)](#4-demo-script-15-minutes): the story
- [5. If something fails](#5-if-something-fails)
- [6. Questions you may get](#6-questions-you-may-get)

---

## 1. The rehearsal session (do this once before the demo)

One session (~2 h, ~$1) that also finishes the steps left open in Phases 8–10.

1. **Up:** runbook B1 (network → database → eks). The eks apply now also creates: the CI role's
   cluster access (Phase 8), Fluent Bit's role (Phase 9), the tagged launch template (Phase 10).
2. **Deploy through the pipeline** (checks Phase 8): `gh workflow run "Deploy to AWS" && gh run watch`.
   It deploys the newest commit of `main` (push first). If it fails, `./scripts/cloud/deploy.sh <tag>`
   still works, and send me the failing step.
3. **Logging** (Phase 9, step 2–3 of [09](aws/09-logging.md)): Fluent Bit is installed by the
   deploy; check streams appear in `/damdi/eks/app`.
4. **Run the demo script (section 4) once, out loud, with a timer.** Note where you got stuck.
5. **Collect the evidence:**
   ```bash
   ./scripts/cloud/demo-evidence.sh
   ```
   It writes `demo-evidence/<date-time>/` (git-ignored): 12 text files, one per technology, incl.
   an end-to-end smoke test on the cloud, and `SCREENSHOTS.md`, a list of 13 console pages to
   capture by hand. Take those screenshots now and put them in the same folder.
6. **Down:** runbook B5 + B6.

On demo day you then have: the live system (start it ~40 min before, runbook B1–B3) **and** a
folder of proof if anything breaks.

### Demo day checklist (40 min before)
- [ ] Session up (B1–B3), `curl -sI https://aws.jkuiplo.xyz` → 200
- [ ] Warm-up: `BASE_URL=https://aws.jkuiplo.xyz ./scripts/smoke-test.sh` (wakes everything up,
      first Lambda start is slower)
- [ ] Phone charged, on mobile data or Wi-Fi, logged in as `courier@damdi.kz`
- [ ] Laptop browser tabs open (logged in to the AWS console, region Sydney): the app; EKS
      cluster; RDS; VPC resource map; EC2 → Load Balancers; ECR; Lambda `damdi-photo-verifier`;
      S3 `processed-data`; CloudWatch Logs Insights; GitHub Actions; Billing → Budgets
- [ ] Terminal in `~/code/java/damdi` with `AWS_PROFILE=damdi`, font size large
- [ ] The evidence folder from the rehearsal at hand
- [ ] A bag or box nearby for the delivery photo
- [ ] After the demo: runbook B5 + B6 (the 23:00 reminder will tell you if you forget)

Demo accounts (dev seed, password `demo1234`): `customer@damdi.kz`, `owner@damdi.kz` (restaurant
"Tandyr & Co"), `courier@damdi.kz`, `admin@damdi.kz`.

---

## 2. Architecture

```mermaid
flowchart LR
  user([Browser / phone]) -->|HTTPS aws.jkuiplo.xyz| r53[Route 53<br/>DNS]
  user -->|TLS 1.3| alb[ALB + ACM certificate<br/>public subnets]
  subgraph vpc[VPC 10.20.0.0/16]
    alb --> gw[gateway nginx]
    subgraph eks[EKS cluster, private subnets]
      gw --> fe[frontend]
      gw --> rs[restaurant-service]
      gw --> os[order-service]
      gw --> cs[courier-service]
      fb[Fluent Bit]
    end
    rs & os & cs --> rds[(RDS PostgreSQL)]
    nat[NAT gateway]
  end
  os -->|via NAT| gemini[Google Gemini<br/>support chat AI]
  user -->|presigned PUT| s3raw[(S3 raw-uploads)]
  s3raw -->|S3 event| lambda[Lambda photo-verifier]
  lambda -->|DetectLabels| rek[Rekognition AI]
  lambda --> s3proc[(S3 processed-data)]
  lambda --> sqs[[SQS photo-results]] --> cs
  fb --> cw[CloudWatch Logs<br/>alarms → email]
  gh[GitHub Actions<br/>OIDC, no keys] -->|push images| ecr[(ECR)] --> eks
  gh -->|helm deploy| eks
  tf[Terraform<br/>state in S3] -.creates.-> vpc & rds & eks & lambda & sqs & ecr
```

(GitHub draws this diagram. Text version: [README.md](README.md), "Local → cloud".)

---

## 3. Requirements map

For each requirement: where it is, how to show it live in ~1 minute, and which evidence file
proves it (`demo-evidence/<date>/…`).

| # | Requirement | Code | Show it live | Proof |
|---|---|---|---|---|
| 1 | **Terraform + state bucket** | `infra/aws/*` (10 stacks) | `ls infra/aws`; `terraform -chdir=infra/aws/eks state list`; S3 console → `damdi-tfstate-…` (one state file per stack, versioning on) | `01-terraform-state.txt` |
| 2 | **VPC** | `infra/aws/network` | VPC → *Resource map*: 2 public + 2 private subnets in 2 zones, NAT, S3 endpoint; "the database and the cluster have no public address" | `02-network.txt`, screenshot 3 |
| 3 | **IAM** | `infra/aws/eks/pod_identity.tf`, `serverless/iam.tf`, `github/` | `aws eks list-pod-identity-associations --cluster-name damdi --output table`; open role `damdi-courier-service`: may only write photos to one bucket and read one queue. "No access key anywhere in the app" | `03-iam.txt` |
| 4 | **Managed PostgreSQL** | `infra/aws/database`, `deploy/helm/damdi/files/db-init.sh` | RDS console: PostgreSQL 17, encrypted, *Publicly accessible: No*; password generated and kept in Secrets Manager | `04-database.txt`, screenshot 5 |
| 5 | **Object Storage** | `infra/aws/storage` | During the order: the courier's photo goes **from the phone straight to S3** (presigned URL), menu images come from S3; S3 console → `processed-data/verifications/…json` | `05-storage-registry.txt` |
| 6 | **Container registry + Docker** | `services/*/Dockerfile`, `scripts/cloud/push-images.sh` | ECR → `damdi/order-service`: images tagged with the git commit, scan results; `kubectl -n damdi get deploy -o wide` → the same tags | `05-…`, `06-kubernetes.txt`, screenshot 7 |
| 7 | **Managed Kubernetes** | `infra/aws/eks`, `deploy/helm/damdi` | `kubectl get nodes`, `kubectl -n damdi get pods`; self-healing: `kubectl -n damdi delete pod -l app.kubernetes.io/name=frontend` → a new one appears, the site keeps working | `06-kubernetes.txt`, screenshot 4 |
| 8 | **Ingress: ALB + TLS** | `deploy/helm/damdi/templates/ingress.yaml`, `infra/aws/dns` | Padlock in the browser (certificate for `aws.jkuiplo.xyz`, Amazon); `curl -sI http://aws.jkuiplo.xyz` → 301 to https; EC2 → Load Balancers → listeners + healthy target | `07-ingress-tls.txt`, screenshots 1, 6 |
| 9 | **CI/CD (GitHub Actions)** | `.github/workflows/` | Actions tab: a green *Deploy to AWS* run: tests → images + security gate → deploy; Settings → Secrets: **no AWS keys** (OIDC) | `09-cicd.txt`, screenshot 10 |
| 10 | **Serverless + AI** | `infra/aws/serverless`, `functions/photo-verifier`, order-service Gemini | Courier photo → Lambda (S3 trigger) → Rekognition → order DELIVERED; the result JSON with labels; support chat answers via Gemini | `08-smoke-test.txt`, `10-serverless-ai.txt`, screenshots 2, 8, 9 |
| 11 | **Logging** | `infra/aws/logging`, Fluent Bit in `deploy.sh` | Logs Insights → saved query *follow one request*: one request through gateway → services; alarm email | `11-logging.txt`, screenshots 11, 12 |
| 12 | **FinOps** | `infra/aws/finops`, `scripts/cloud/cost-report.sh`, [10-finops.md](aws/10-finops.md) | `./scripts/cloud/cost-report.sh`; Budgets; the decision table (session model saves ~95%) | `12-finops.txt`, screenshot 13 |

---

## 4. Demo script (15 minutes)

One story, an order from click to delivery; each step points at the technology underneath.
Laptop screen shared, phone in your hand.

**0:00 – The idea (1 min).** Show the diagram (section 2). "Dämdi is a food delivery app:
four services in containers. Everything you'll see in AWS was created from code, nothing by
hand, and is deleted after each session to save money."

**1:00 – Infrastructure as code (2 min)** → *Terraform, state bucket, VPC*
```bash
ls infra/aws
terraform -chdir=infra/aws/network state list | head
```
"Ten stacks. Kept ones (storage, DNS, …) cost cents; network, database and cluster are created for
the session." S3 console → state bucket: one state file per stack. VPC resource map: public and
private subnets.

**3:00 – The app, over HTTPS (1 min)** → *ALB + TLS, DNS*
Open `https://aws.jkuiplo.xyz`, click the padlock. "Route 53 resolves the name, the load balancer
holds a free ACM certificate and only speaks TLS; http redirects." As `customer@damdi.kz`, order
something from Tandyr & Co.

**4:00 – Where it runs (2.5 min)** → *EKS, Docker + ECR, Managed PostgreSQL*
```bash
kubectl get nodes
kubectl -n damdi get pods
kubectl -n damdi get deploy -o wide        # image tags = git commits, from ECR
```
As `owner@damdi.kz` (second browser/private window): accept → start cooking → ready. Meanwhile:
RDS console: managed PostgreSQL, private, encrypted. Optional self-healing: delete the frontend
pod, reload the page, a new pod is already there.

**6:30 – Delivery and the AI photo check (3 min)** → *Object Storage, Serverless + AI, IAM*
On the phone as `courier@damdi.kz`: accept, pick up, **photograph the bag**. In a terminal:
```bash
aws logs tail /aws/lambda/damdi-photo-verifier --since 5m --format short
```
"The phone uploads straight to S3; S3 calls the Lambda; Rekognition looks at the photo; the
verdict goes through an SQS queue to courier-service, which marks the order delivered." Show the
order **DELIVERED**, then S3 → `processed-data/verifications/` → the JSON with what Rekognition saw.
IAM point: "no service has an access key: each pod gets its own IAM role through Pod Identity, the
courier service may only write photos and read that queue."

**9:30 – Support chat (0.5 min)** → *AI (LLM)*
As the customer, open support: "Where is my order?". Gemini answers using the real order.

**10:00 – Logging (1.5 min)** → *Logging*
Browser DevTools → Network → the `orders` request → copy `X-Request-Id`. CloudWatch → Logs
Insights → saved query *damdi/2 follow one request* → paste → Run: the same request in the gateway
and the services. Mention the alarm → email.

**11:30 – CI/CD (2 min)** → *CI/CD, Container registry*
GitHub → Actions → the last *Deploy to AWS* run: the job graph. "Every push to main: tests, build,
vulnerability scan that blocks on critical findings, deploy. AWS trusts only this repository's main
branch through OIDC; there's no AWS key in GitHub." Show *Settings → Secrets*: empty. ECR: scan results.

**13:30 – Cost (1.5 min)** → *FinOps*
```bash
./scripts/cloud/cost-report.sh
```
"Running: ~$0.36/hour; between sessions ~$1.50/month. Guardrails: a monthly and a daily budget,
anomaly detection, and a Lambda that emails me at 23:00 if I forgot to shut down." One or two lines
from the decision table (single NAT gateway, session model).

**15:00 – Questions.** Close with: "After the demo I run the shutdown: in 20 minutes everything
expensive is gone."

---

## 5. If something fails

| Problem | Do this |
|---|---|
| Site doesn't open | Show `07-ingress-tls.txt` + screenshots 1, 6; keep going with the console tabs |
| Photo stays "checking" | Show `08-smoke-test.txt` (the same flow passed) + `10-serverless-ai.txt`; later: `kubectl -n damdi logs deploy/courier-service \| grep -i photo` |
| Gemini error / quota | "Without a key it falls back to an offline assistant": not critical |
| No internet / AWS console down | The evidence folder: walk through the 12 files in requirement order |
| You run out of time | Skip self-healing and support chat; never skip CI/CD, logging, FinOps (requirements) |
| Something asks for a password you don't remember | Demo accounts use `demo1234` |

---

## 6. Questions you may get

Short answers; say them in your own words.

- **Why Kubernetes, not one virtual machine?** Restarts crashed containers by itself, rolls out new
  versions without downtime, scales services separately, and the same Helm chart works on any
  managed Kubernetes (Yandex next).
- **Why so many services?** Each owns its data (its own database and user); one can fail or be
  updated without the others. The cost is more moving parts: hence logging with request ids.
- **How are secrets handled?** Generated by Terraform/RDS, stored in Secrets Manager, copied into
  Kubernetes Secrets at deploy, never in git. AWS access uses IAM roles, not keys.
- **Why no AWS keys in GitHub?** OIDC: GitHub signs a token per run; AWS's trust policy accepts it
  only for this repo's main branch and gives 1-hour credentials. Nothing to leak or rotate.
- **What if a pod dies? A node?** A pod: Kubernetes starts a new one (shown live). The node: with
  one node, downtime until EKS replaces it: a cost/availability trade-off; production would run 2+.
- **What does the load balancer do?** Ends TLS with the certificate, forwards to healthy gateway
  pods only, redirects http → https. It's created by Kubernetes from the Ingress, not by Terraform.
- **Why a queue between the Lambda and the service?** The service isn't reachable from outside;
  the queue keeps results if it's down, retries, and has a dead-letter queue for bad messages.
- **What does the AI actually do?** Rekognition returns labels with confidence (Box 97%, Food 91%);
  the function accepts the photo if a delivery-related label is ≥ 70%. Gemini answers support
  questions with the customer's recent orders as context.
- **How do you know it's secure?** Private subnets for database and nodes, security groups, least-
  privilege IAM per pod, TLS only, images scanned with a gate on critical vulnerabilities, internal
  endpoints blocked at the gateway.
- **How much does it cost? How do you control it?** ~$0.36/h running, ~$1.50/month idle. Budgets
  (monthly and daily), anomaly detection, the evening leftovers reminder, and destroying the
  expensive part after each session.
- **Why AWS here and Yandex Cloud for the final?** AWS for practice on free-plan credit; the same
  architecture is rebuilt on Yandex Cloud (Terraform, managed Kubernetes, Managed PostgreSQL,
  Object Storage, Cloud Functions + Vision/YandexGPT).
- **What would you improve?** Two nodes and a Multi-AZ database for availability, branch
  protection (needs a paid GitHub plan for private repos), Terraform plan in CI with reviewed
  apply, metrics and tracing besides logs.
