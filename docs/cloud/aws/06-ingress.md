# Phase 6: public HTTPS address (Ingress → ALB + TLS, DNS)

The app at **`https://aws.<your domain>`** with a real certificate. Phones allow location
access only over HTTPS, so from now on the courier part works on a real phone.

| What | Where |
|---|---|
| DNS zone `aws.<domain>` + certificate (kept) | [`infra/aws/dns/`](../../../infra/aws/dns/) |
| IAM roles for the two controllers | [`infra/aws/eks/controllers.tf`](../../../infra/aws/eks/controllers.tf) |
| The Ingress | [`deploy/helm/damdi/templates/ingress.yaml`](../../../deploy/helm/damdi/templates/ingress.yaml), annotations in `values-aws.yaml` |
| Controllers installed by | [`scripts/cloud/deploy.sh`](../../../scripts/cloud/deploy.sh) |
| Real client IP behind the ALB | `deploy/compose/gateway/default.conf.template` (`set_real_ip_from`) |

**Cost:** ALB ≈ $0.025/h + traffic units, its public IPs ≈ $0.01/h → full stack **≈ $0.36/h**.
Route 53 zone $0.50/month (kept). Certificate free.

## Words you need

- **DNS**: the internet's phone book, name → address. A **zone** holds the records of a name
  and everything below it; its **name servers (NS)** are the servers that answer for it.
- **Delegation**: your registrar runs DNS for `jkuiplo.xyz`. Four NS records named `aws`
  there say "for `aws.jkuiplo.xyz` and below, ask these Route 53 servers". AWS then fully
  controls `aws.jkuiplo.xyz`; the rest of the domain stays at the registrar. Later
  `yandex.jkuiplo.xyz` gets delegated to Yandex Cloud DNS the same way.
- **TLS certificate**: proves to the browser that the server really is `aws.jkuiplo.xyz` and
  encrypts the connection (the padlock). **ACM** issues one for free after checking you control
  the name (*DNS validation*: it asks for a special record in the zone; Terraform adds it) and
  renews it every year by itself.
- **ALB** (Application Load Balancer): AWS's managed HTTP(S) entry point. It sits in the public
  subnets, ends TLS (decrypts) with the certificate, and forwards plain HTTP inside the VPC to
  its **targets** in a **target group**, checking their health (`/health`) all the time.
  **Listeners**: port 80 (redirects to HTTPS) and 443.
- **Ingress**: a Kubernetes object that says "requests for this host and path go to this
  Service". It does nothing by itself: an **ingress controller** makes it real. The **AWS Load
  Balancer Controller** (a pod in `kube-system`) turns our Ingress into an ALB, keeps the target
  group up to date with the gateway pods' IPs, and deletes the ALB when the Ingress is deleted.
- **external-dns**: a second controller that reads the Ingress's host and writes the record
  `aws.jkuiplo.xyz → the ALB` into Route 53 (an *alias* record, which follows the ALB's
  changing IPs).
- **X-Forwarded-For**: the ALB adds the client's IP to this header. nginx believes it only when
  the request comes from inside the VPC (`GATEWAY_TRUSTED_PROXIES`), so rate limits count
  real clients again. Locally nobody is trusted, so the header can't be faked.

## The picture

```
browser ──https://aws.jkuiplo.xyz──► DNS: registrar ─(NS for "aws")─► Route 53 zone ─► ALB address
   │                                                         (record written by external-dns)
   └──TLS 1.3──► ALB (public subnets, ACM certificate) ──http──► gateway pod(s) ──► services as before
                   ▲ created and updated by the AWS Load Balancer Controller from the Ingress
```

## Steps

```bash
export AWS_PROFILE=damdi
cd ~/code/java/damdi/infra/aws
```

### 1. DNS zone (once, kept)
```bash
cd dns
cp terraform.tfvars.example terraform.tfvars && nano terraform.tfvars    # domain = "jkuiplo.xyz"
terraform init -backend-config=../backend.hcl
terraform apply -target=aws_route53_zone.app      # only the zone for now
terraform output name_servers
```
`-target` applies just one resource. Normally you avoid it; here the certificate has to wait
until step 2 is done, otherwise ACM can't see its validation record (and Terraform would wait
up to 75 minutes).

### 2. Delegate `aws.jkuiplo.xyz` at your registrar
Add **four NS records**, host/name **`aws`**, one per name server from the output (copy them
exactly, a trailing dot is fine). TTL: the default or 600.
- **Porkbun**: *Domain Management* → *DNS* → type `NS`, host `aws`, answer = one name server. ×4.
- **Namecheap**: *Domain List* → *Manage* → *Advanced DNS* → *Add new record* → `NS Record`,
  host `aws`, value = one name server. ×4.

Check (can take a few minutes):
```bash
curl -s "https://dns.google/resolve?name=aws.jkuiplo.xyz&type=NS" | jq -r '.Answer[].data'
# the four awsdns-… servers = delegation works
```

### 3. The certificate
```bash
terraform apply      # validation record + certificate; waits until ACM issues it (2–10 min)
terraform output     # hostname, zone_id, name_servers, certificate_arn
```
*Certificate Manager* in the console: status **Issued**.

### 4. CORS only for the app's address (storage stack)
```bash
cd ../storage
cp terraform.tfvars.example terraform.tfvars && nano terraform.tfvars
#   cors_allowed_origins = ["https://aws.jkuiplo.xyz", "http://localhost:8080"]
terraform plan       # 2 to change (the CORS rules of raw-uploads and catalog-images)
terraform apply
```

### 5. Controller roles (eks stack)
Network, database and eks must be up (Phase 5 order).
```bash
cd ../eks
terraform init -backend-config=../backend.hcl    # once more (the .terraform folder was removed)
terraform plan       # 6 to add: 2 roles, 2 policies, 2 pod identity associations
terraform apply
```

### 6. Deploy
No new images: the change is in the chart and the gateway config (the gateway is the public
nginx image). Use the tag you deployed in Phase 5:
```bash
cd ~/code/java/damdi
./scripts/cloud/deploy.sh <tag>
```
New in the output: the two controllers in `kube-system`, then the app, then the ALB's
address, then `https://aws.jkuiplo.xyz`. A brand-new ALB needs ~2–3 minutes, the DNS record
appears within ~1 minute after that.

### 7. Check it
```bash
curl -sI http://aws.jkuiplo.xyz | head -3          # 301 → https://
curl -sI https://aws.jkuiplo.xyz | head -1         # HTTP/2 200
curl -s https://aws.jkuiplo.xyz/internal/x         # still 404: the gateway blocks it
curl -s https://aws.jkuiplo.xyz/health             # {"status":"UP"}
kubectl -n damdi get ingress damdi                 # ADDRESS = the ALB
kubectl -n damdi logs deploy/gateway --tail=3 | jq -r .clientIp   # your public IP, not 10.20.x.x
```
- Browser: open the address, click the **padlock** → certificate for `aws.jkuiplo.xyz`, issued
  by Amazon; connection TLS 1.3.
- **Phone** (mobile data or Wi-Fi): log in as `courier@damdi.kz`, go online: the browser asks
  for location, and the map follows you.
- Console: *EC2 → Load Balancers* → `damdi` → *Listeners* (80 → redirect, 443 → forward, the
  certificate), *Resource map* → target group → the gateway pod's IP, **healthy**.
  *Route 53* → zone → `A` alias record to the ALB, and `TXT` records (external-dns's ownership
  markers).

### 8. End of session (the order matters even more now)
```bash
helm -n damdi uninstall damdi        # the controller deletes the ALB, external-dns the record
sleep 90
aws elbv2 describe-load-balancers --query 'LoadBalancers[].LoadBalancerName' --output text
#   must print nothing. If "damdi" is still listed, wait longer: the controller is still deleting it.
cd ~/code/java/damdi/infra/aws/eks && terraform destroy
cd ../database && terraform destroy
cd ../network  && terraform destroy
```
**Why:** the ALB is created by Kubernetes, not by Terraform. Destroy the cluster first, and
nobody is left to delete the ALB: it keeps costing money, and its network interfaces block
deleting the VPC (`DependencyViolation`). If that ever happens: delete the load balancer
`damdi` and its target groups by hand in the EC2 console, then destroy again.

Next session: network → database → eks → `deploy.sh <tag>`. dns and storage stay.

## Checklist
- [ ] `aws.jkuiplo.xyz` is delegated: dns.google shows the four awsdns servers
- [ ] Certificate *Issued*; the browser shows the padlock with TLS 1.3
- [ ] `http://` redirects to `https://`; `/internal/…` is still 404
- [ ] The target group shows the gateway pod as healthy
- [ ] Gateway logs show your real public IP as `clientIp`
- [ ] Courier location works on a phone
- [ ] You can explain: delegation, DNS validation, Ingress vs ingress controller, why the ALB
      must be deleted before the cluster
- [ ] End of session: no load balancer left, then eks → database → network destroyed
