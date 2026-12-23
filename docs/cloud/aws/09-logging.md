# Phase 9: Logging (Fluent Bit → CloudWatch Logs, Logs Insights, alarms)

All app logs in **one searchable place that outlives pods and clusters**, ready-made searches for
the demo, and an **email when things go wrong**.

| What | Where |
|---|---|
| Dashboard, log group, saved queries, alarms, email topic (kept) | [`infra/aws/logging/`](../../../infra/aws/logging/) |
| Fluent Bit's permission (write to that log group only) | `infra/aws/eks/controllers.tf` (`aws-for-fluent-bit`) |
| Fluent Bit installed (pinned chart 0.2.1) | `scripts/cloud/deploy.sh` |

**Cost:** log ingestion ≈ $0.70 per GB; a session writes a few MB to tens of MB → cents. Logs
deleted after 7 days. 2 alarms × $0.10/month. Email and saved queries: free.

## Words you need

- **Centralized logging**: instead of `kubectl logs` (one pod at a time, gone when the pod is
  gone), every line from every pod is shipped to one service and kept there.
- **Fluent Bit**: a tiny log shipper. It runs as a **DaemonSet**, one pod on every node, reads the
  files where Kubernetes stores container output (`/var/log/containers/<pod>_<namespace>_<container>-….log`),
  adds Kubernetes context (pod, namespace, labels) and sends it on. We only ship namespace `damdi`.
- **Log group / log stream** (CloudWatch Logs): a group is a folder with settings (retention,
  permissions): `/damdi/eks/app`. A stream is one source inside it: here one per pod and
  container, e.g. `order-service-6d9f…-x7k2.app`.
- **Structured (JSON) logs**: the services already write one JSON object per line. Fluent Bit
  unpacks it under `data`, so you can search fields: `data.log.level`, `data.requestId`,
  `data.status` instead of grepping text.
- **Logs Insights**: a query language over the logs (`filter`, `stats`, `sort`). **Saved
  queries** are in the console for the demo.
- **Correlation id**: the gateway gives every request an `X-Request-Id` (or keeps yours), passes it
  to the services, and they pass it on to each other. Every log line of that request carries it:
  one search shows its whole path.
- **Metric filter → alarm → SNS**: a metric filter turns matching log lines into a number
  (*ErrorLines*); an **alarm** watches the number and, above a threshold, publishes to an **SNS
  topic**, which emails you.

## The picture

```
pods in namespace damdi ─stdout─► /var/log/containers/*.log on the node
                                          │ Fluent Bit (DaemonSet, Pod Identity role: write /damdi/eks/app only)
                                          ▼
                        CloudWatch Logs  /damdi/eks/app  (7 days)      /aws/lambda/damdi-photo-verifier
                          │ Logs Insights saved queries "damdi/1…5" ◄───────────┘
                          │ metric filter: level = ERROR ─► alarm damdi-app-errors ─┐
   SQS damdi-photo-results-dlq not empty ─────────────► alarm damdi-photo-results-dlq ─┴► SNS damdi-alerts ─► email
```

## Steps

```bash
export AWS_PROFILE=damdi
cd ~/code/java/damdi/infra/aws
```

### 1. The logging stack (once, kept; cluster can be down)
```bash
cd logging
cp terraform.tfvars.example terraform.tfvars && nano terraform.tfvars    # alert_email = "…"
terraform init -backend-config=../backend.hcl
terraform plan
terraform apply
terraform output -raw dashboard_url
```

Open the printed URL or **CloudWatch → Dashboards → damdi-operations**.
For an existing stack keep your current `terraform.tfvars` and run plan and apply in `logging` again.
The dashboard shows the last three hours. Generate traffic and complete a photo delivery
to populate the ALB and Lambda charts. Idle queues, absent errors and stopped resources
can leave gaps. Check the region and time range before investigating missing data.

**Check your inbox** for *"AWS Notification - Subscription Confirmation"* and click *Confirm
subscription*. Until then no alarm email arrives (`terraform` shows the subscription as pending).

Console: *CloudWatch → Log groups* → `/damdi/eks/app` (retention 1 week);
*CloudWatch → Alarms* → two alarms, state *OK* or *Insufficient data* (normal with no data).

### 2. Next session: Fluent Bit's role, then deploy
After network → database → eks:
```bash
cd ~/code/java/damdi/infra/aws/eks
terraform apply     # 3 to add: role, policy and pod identity association for aws-for-fluent-bit
cd ~/code/java/damdi
./scripts/cloud/deploy.sh <tag>      # or: gh workflow run "Deploy to AWS"
kubectl -n kube-system get daemonset aws-for-fluent-bit       # DESIRED = READY = number of nodes
kubectl -n kube-system logs daemonset/aws-for-fluent-bit --tail=20   # no "AccessDenied"
```
Console: `/damdi/eks/app` → *Log streams*: one per pod and container, e.g. `order-service-6d9f…-x7k2.app`.
(Fluent Bit picks up pods within ~10 s; the very first lines of a pod that started before it
may be missing.)

### 3. Check it: the demo moves
**a. Follow one request through the system.** Send a request with your own id:
```bash
curl -s -o /dev/null -H "X-Request-Id: demo-$(date +%s)" -D - https://aws.jkuiplo.xyz/api/restaurants | grep -i x-request-id
```
Or in the browser: place an order, *DevTools → Network* → the `orders` request → *Response
headers* → `X-Request-Id`. Then *CloudWatch → Logs Insights* → *Saved queries* →
**`damdi/2 follow one request`** → replace the id → *Run query*. You see the gateway line and the
service lines of that one request, in order (for an order: gateway → order-service → its call
to restaurant-service for the prices).

**b. Logs survive the pod.**
```bash
kubectl -n damdi delete pod -l app.kubernetes.io/name=order-service
```
`kubectl logs` of the old pod is gone; its stream in CloudWatch is still there.

**c. Errors → alarm email.** Break order-service on purpose for a few minutes:
```bash
kubectl -n damdi set env deploy/order-service DB_URL=jdbc:postgresql://nowhere:5432/x
#   the NEW pod can't reach a database, logs ERRORs and restarts again and again;
#   the old pod keeps serving, so the app stays up
#   within ~5–10 min: email "ALARM: damdi-app-errors"
kubectl -n damdi rollout undo deploy/order-service      # repair: back to the previous version
```
Saved query **`damdi/1 errors by service`** shows them. After 5 quiet minutes a second email
says *OK*. (The next `deploy.sh` also resets it.)

**d. The other saved queries**: `3 slow requests`, `4 requests per minute by status` (switch to
*Visualization* for a chart), `5 photo checks (Lambda)`: Rekognition verdicts with confidence.

## End of session
As before. The `logging` stack stays; Fluent Bit goes with the cluster.

## Checklist
- [ ] Email subscription confirmed
- [ ] Streams appear per pod in `/damdi/eks/app`
- [ ] One request followed across services by its `X-Request-Id`
- [ ] Deleted pod's logs still in CloudWatch
- [ ] Alarm email received (and the OK email)
- [ ] You can explain: DaemonSet, log group vs stream, why JSON logs, correlation id, metric
      filter → alarm → SNS, why retention is 7 days
