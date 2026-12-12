# Phase 5: EKS + the app in Kubernetes

| What | Where |
|---|---|
| Cluster, nodes, IAM roles, add-ons (Terraform) | [`infra/aws/eks/`](../../../infra/aws/eks/) |
| App secrets in Secrets Manager (Terraform, added to the database stack) | [`infra/aws/database/app_secrets.tf`](../../../infra/aws/database/app_secrets.tf) |
| The app in Kubernetes (Helm chart) | [`deploy/helm/damdi/`](../../../deploy/helm/damdi/) |
| One deploy command | [`scripts/cloud/deploy.sh`](../../../scripts/cloud/deploy.sh) |

**Cost while up:** EKS $0.10/h + 1 × m7i-flex.large ≈ $0.12/h + disk; with network and database
**≈ $0.32/h**. Destroy after the session (order at the end of this page).

## Words you need

**Kubernetes** runs containers on a group of servers and keeps them in the state you declared.
- **Cluster** = **control plane** (the API you talk to with `kubectl`, the scheduler, the
  database of desired state) + **nodes** (servers that run containers). In **EKS**, AWS runs the
  control plane; you provide the nodes (here a *managed node group*: AWS creates and replaces
  the EC2 servers for you).
- **Pod**: one running instance of a container (sometimes a few that belong together). Pods are
  disposable: they die and get replaced with a new name and a new IP.
- **Deployment**: "keep N pods of this image running, with these settings". Delete a pod and
  the Deployment creates a new one. Change the image and it replaces the pods one by one.
- **Service**: a stable name and address in front of the pods of a Deployment
  (`order-service:8080`), so callers don't care which pod answers or what its IP is.
- **Namespace**: a folder for objects. The app lives in `damdi`; AWS's own parts in `kube-system`.
- **ConfigMap / Secret**: configuration and secret values that pods read (env vars or files).
- **ServiceAccount**: the identity a pod runs as inside Kubernetes. With **EKS Pod Identity**,
  an IAM role is attached to a ServiceAccount: pods with that account get the role's temporary
  AWS credentials, and nothing else does.
- **Probes**: Kubernetes asks the app regularly. *startup*: started yet? *readiness*: may I
  send it traffic? (no → removed from the Service). *liveness*: still alive? (no → restarted).
- **Requests / limits**: how much CPU and memory the scheduler reserves for a pod, and the
  memory ceiling above which it's killed (`OOMKilled`) and restarted.
- **Job**: a pod that runs to completion once (our database setup).
- **Helm**: a package manager for Kubernetes. A **chart** is templates + default **values**;
  `helm upgrade --install` renders them with your values and applies the result as a
  **release** with a version history (`helm history`, `helm rollback`). A **hook** is a part
  that runs at a specific moment (our db-init Job runs before every install/upgrade).
- **Add-ons**: cluster components AWS installs and keeps compatible: `vpc-cni` (pods get VPC
  addresses), `kube-proxy`, `coredns` (cluster DNS), `eks-pod-identity-agent`,
  `metrics-server` (`kubectl top`).
- **Access entry**: which IAM identities may use the cluster, with which Kubernetes rights.
  Your IAM user is cluster admin; nobody else has access.
- **kubeconfig** (`~/.kube/config`): where `kubectl` finds the cluster and how it logs in
  (here: through `aws eks get-token`, i.e. your AWS identity).

## The picture

```
 your laptop ── kubectl port-forward ──► Service gateway ──► gateway pod (nginx, same config as locally)
                                                              │  /api/orders  → Service order-service ─► pod ─┐
                                                              │  /api/restau… → Service restaurant-service ► pod ─┼─► RDS (private subnets, SSL)
                                                              │  /api/courier → Service courier-service ──► pod ─┘
                                                              └  /            → Service frontend ─► pod
  restaurant-service pod ─(pod IAM role: catalog-images only)─► S3        browser ─(presigned URL)─► S3
  courier-service pod    ─(pod IAM role: raw-uploads only)────► S3
  order-service pod: no AWS rights at all
```
All pods run on the node(s) in the private subnets. Images come from ECR (node role: pull only).
Outgoing internet calls (map router, address lookup) leave through the NAT.

## What gets created

**eks stack** (21 resources):
| File | What |
|---|---|
| `cluster.tf` | Cluster `damdi`, Kubernetes 1.37, API public + private, cluster IAM role; **standard support only** (FinOps: extended support costs 6×) |
| `access.tf` | Your IAM user → cluster admin (access entry) |
| `nodes.tf` | Node IAM role (join cluster, pod networking, pull from ECR, nothing else); node group: 1 × m7i-flex.large (2 vCPU, 8 GB), Amazon Linux 2023, private subnets |
| `addons.tf` | The 5 add-ons, newest version for 1.37 |
| `pod_identity.tf` | Roles `damdi-restaurant-service` (get/put/delete in catalog-images) and `damdi-courier-service` (get/put in raw-uploads), tied to ServiceAccounts `damdi/restaurant-service` and `damdi/courier-service` |

**database stack, added** (6 resources): random JWT key + 3 database passwords → Secrets Manager
secret `damdi/app` (deleted immediately on destroy, so the name is free next session).

**Helm chart** `deploy/helm/damdi`:
| Template | What |
|---|---|
| `restaurant-service.yaml`, `order-service.yaml`, `courier-service.yaml` | ServiceAccount + Deployment + Service each, built from one shared template (`_helpers.tpl`): env vars as in compose, secrets from the Secret, probes on port 8081, requests 200m CPU / 640 Mi, limit 1 Gi, non-root user 10001 |
| `frontend.yaml` | Deployment + Service |
| `gateway-config.yaml`, `gateway.yaml` | The nginx config files from `deploy/compose/gateway/` (not copied: passed in by deploy.sh) + Deployment + Service |
| `db-init-job.yaml` + `files/db-init.sh` | Before every install/upgrade: creates the 3 databases and users on RDS (safe to rerun) |
| `values.yaml`, `values-aws.yaml` | Settings; AWS: S3 endpoint in Sydney, no S3 keys |

**Server type and the free plan.** The free plan only launches *Free Tier eligible* EC2 types
(`aws ec2 describe-instance-types --filters Name=free-tier-eligible,Values=true`). t3.medium is
not one: the node group stayed `CREATING` for half an hour while every launch failed with
`InstanceType is not eligible for Free Tier` (visible in *EC2 → Auto Scaling groups → Activity*,
or `aws autoscaling describe-scaling-activities`). So the node is **1 × m7i-flex.large**
(2 vCPU, 8 GB, eligible, ≈ $0.12/h). For the demo you can show 2 nodes for an hour:
`terraform apply -var node_count=2` (+ $0.12/h), and back to 1 afterwards.

**One fix from testing:** the Java images ran as user *name* `damdi`; Kubernetes can only
verify "not root" for a user *number*, and refused to start them. The Dockerfiles now use the
fixed id 10001 → the images must be **rebuilt and pushed once more** (step 1).

The chart was tested end to end on a local Kubernetes (k3s) with a stand-in PostgreSQL whose
admin has RDS-like rights: db-init, all pods ready, and `scripts/smoke-test.sh` passed up to the
delivery photo (which needs real S3 and the Phase 7 Lambda).

## Steps

```bash
export AWS_PROFILE=damdi
cd ~/code/java/damdi
```

### 1. New images (the Dockerfiles changed)
```bash
git status                       # clean
./scripts/cloud/push-images.sh   # prints the new tag at the end: note it
```
Only the three services are rebuilt; the frontend is unchanged but gets the new tag too.

### 2. Network and database
```bash
cd infra/aws/network  && terraform apply       # if you destroyed it
cd ../database
terraform init -backend-config=../backend.hcl   # needed again: new provider "random"
terraform plan                                  # existing DB: 6 to add; fresh: 10 to add
terraform apply
```

### 3. The cluster (~15 minutes)
```bash
cd ../eks
terraform init -backend-config=../backend.hcl
terraform plan       # expect: 21 to add. Read the IAM roles and policies in the plan
terraform apply      # cluster ~10 min, then nodes ~3 min, then coredns + metrics-server
```

### 4. Talk to it
```bash
$(terraform output -raw kubeconfig_command)   # writes ~/.kube/config
kubectl get nodes -o wide        # 1 node, Ready, private 10.20.x.x addresses, no external IP
kubectl get pods -A              # AWS's components in kube-system
kubectl top nodes                # CPU / memory (metrics-server)
```

### 5. Deploy
```bash
cd ~/code/java/damdi
./scripts/cloud/deploy.sh <tag from step 1>
```
It reads the Terraform outputs, copies the secrets into Kubernetes, and runs `helm upgrade
--install`. Helm first runs the db-init Job, then starts everything and waits until all pods are
ready (first time: ~2–4 minutes; Java starts slowly with 2 vCPUs).

### 6. Use it
```bash
kubectl -n damdi port-forward svc/gateway 8080:8080    # keep it running; stop compose first if it uses 8080
```
Open <http://localhost:8080>. That's the cluster in Sydney through an encrypted tunnel.
- Log in as `customer@damdi.kz` / `demo1234`, order something; `staff@damdi.kz` accepts it.
- **Proof of the pod IAM role:** log in as `owner@damdi.kz` → *Menu* → upload a picture for a
  dish. The browser uploads straight to S3 (presigned URL), restaurant-service checks and copies
  it with its role. Then look in the `catalog-images` bucket: `images/…`.
- The courier's delivery photo uploads, but nothing confirms it yet: that's Phase 7.

### 7. Look around (exercises)
```bash
kubectl -n damdi get deploy,pods,svc                     # what runs
kubectl -n damdi describe pod -l app.kubernetes.io/name=order-service   # events, probes, limits
kubectl -n damdi logs deploy/order-service -f            # JSON logs, with requestId
kubectl -n damdi top pods                                # live CPU / memory

# Pod Identity: only the two pods with a role get AWS credentials
kubectl -n damdi exec deploy/restaurant-service -- env | grep AWS_CONTAINER
kubectl -n damdi exec deploy/order-service -- env | grep AWS_CONTAINER || echo "order-service: none"

# Self-healing: delete a pod, watch the Deployment replace it
kubectl -n damdi delete pod -l app.kubernetes.io/name=frontend
kubectl -n damdi get pods -w                             # Ctrl+C to stop watching

# Scaling: 2 copies of the gateway; the Service spreads requests over both
kubectl -n damdi scale deploy/gateway --replicas=2 && kubectl -n damdi get pods -o wide

helm -n damdi list && helm -n damdi history damdi        # releases and their versions
```
(`kubectl scale` is a manual change: the next `deploy.sh` sets the replicas back to the chart's value.)

### 8. End of session (reverse order)
```bash
helm -n damdi uninstall damdi                   # habit from now on: Phase 6 adds a load balancer
cd infra/aws/eks      && terraform destroy      # ~10 min
cd ../database        && terraform destroy
cd ../network         && terraform destroy
```
Next session: network → database → eks → `./scripts/cloud/deploy.sh <tag>`.

## When something goes wrong
| You see | Meaning | Look at |
|---|---|---|
| Pod `Pending` | doesn't fit on a node (CPU/memory requests) | `kubectl describe pod …` → *Events* |
| `ImagePullBackOff` | wrong tag, or image not in ECR | `kubectl describe pod …`; `aws ecr describe-images …` |
| `CrashLoopBackOff` | the app starts and exits | `kubectl logs <pod> --previous` |
| `CreateContainerConfigError` | a Secret/key it needs is missing, or a security rule | `kubectl describe pod …` |
| deploy.sh fails at db-init | can't reach or log in to RDS | `kubectl -n damdi logs job/db-init` (a failed Job is kept) |
| helm timeout, pods 0/1 Ready for minutes | readiness fails (e.g. database) | `kubectl -n damdi logs deploy/<name>` |

## Checklist
- [ ] New images pushed; `deploy.sh <tag>` finished with all pods `1/1 Running`
- [ ] `kubectl get nodes`: the node is in a private subnet, no external IP
- [ ] The app works through `port-forward`: order placed and accepted
- [ ] A dish picture uploaded as owner appears under `images/` in the bucket
- [ ] `AWS_CONTAINER_*` env vars exist in restaurant-service, not in order-service
- [ ] You deleted a pod and watched it come back
- [ ] You can explain Deployment vs Pod vs Service, and why order-service has no IAM role
- [ ] End of session: helm uninstall → eks → database → network destroyed
