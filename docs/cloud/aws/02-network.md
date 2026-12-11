# Phase 2: network (VPC)

Code: [`infra/aws/network/`](../../../infra/aws/network/). **Costs money while it exists**:
the NAT gateway, ≈ $0.06/h + $0.005/h for its public IP (everything else in this stack is free).
Destroy it at the end of the session.

## Words you need

- **VPC** (Virtual Private Cloud): your own private network inside AWS, with an address range
  you choose (`10.20.0.0/16` = 65,536 addresses). Isolated from other customers and, by
  default, from the internet.
- **CIDR** notation: `10.20.0.0/16` means "the first 16 bits are fixed": 10.20.x.x.
  `/24` = 256 addresses, `/20` = 4,096.
- **Availability zone (AZ)**: a separate data centre (own power, own network) inside the
  Region. Sydney has `a`, `b`, `c`. We use two, so a failure of one zone doesn't take
  everything down. EKS and RDS refuse to run with fewer than two.
- **Subnet**: a slice of the VPC range that lives in *one* zone. A subnet is *public* or
  *private* only because of its route table.
- **Route table**: a list of "destination → next hop" rules. Each one also has a built-in
  `local` route, so everything inside `10.20.0.0/16` can reach everything else in the VPC.
- **Internet Gateway (IGW)**: the VPC's door to the internet, both ways, for things that have a
  public IP. Public subnets route `0.0.0.0/0` (= "everything else") to it.
- **NAT gateway**: the way *out only*. Private machines can open connections to the internet
  (map router, Gemini, Docker Hub); nobody outside can open a connection to them. Everything
  they send appears to come from the NAT's public IP (output `nat_public_ip`).
- **Elastic IP**: a fixed public IPv4 address. AWS charges for every public IPv4 address.
- **VPC endpoint (gateway type)**: a private, free path from the VPC to S3, so S3 traffic doesn't
  go through the NAT (which charges per GB).
- **Stacks and remote state**: each folder under `infra/aws/` is a separate stack with its own
  state file in the bucket (`network/terraform.tfstate`). Later stacks *read* this stack's
  outputs (`data "terraform_remote_state"`); they can't change its resources. So you can
  destroy and recreate the expensive stacks without touching the others.

## The picture

```
                     internet
                        │
               Internet Gateway (IGW)
                        │
  ┌──────────── VPC 10.20.0.0/16 ──────────────────────────────┐
  │   zone ap-southeast-2a          zone ap-southeast-2b       │
  │ ┌ public 10.20.0.0/24 ┐       ┌ public 10.20.1.0/24 ┐      │ ← ALB (Phase 6), NAT
  │ │  NAT gateway        │       │                     │      │   route: 0.0.0.0/0 → IGW
  │ └─────────┬───────────┘       └─────────────────────┘      │
  │           │ (way out only)                                 │
  │ ┌ private 10.20.16.0/20 ┐     ┌ private 10.20.32.0/20 ┐    │ ← EKS nodes + pods, RDS
  │ └───────────────────────┘     └───────────────────────┘    │   route: 0.0.0.0/0 → NAT
  │      S3 gateway endpoint (private route to S3, free)       │          S3 → endpoint
  └────────────────────────────────────────────────────────────┘
```

**How a packet travels.** A pod (10.20.17.5) calls the map router on the internet. The private
route table sends it to the NAT, which replaces the sender address with its public IP and sends
it out through the IGW. The answer comes back the same way. A stranger on the internet who
tries 10.20.17.5 gets nowhere: that address doesn't exist outside the VPC, and there is no route
in. In Phase 6, visitors come in through the ALB, which sits in the public subnets.

## Files

| File | What |
|---|---|
| `vpc.tf` | The VPC; 2 public and 2 private subnets, with Kubernetes discovery tags (`kubernetes.io/role/elb`, `…/internal-elb`, `kubernetes.io/cluster/damdi`) |
| `gateways.tf` | Internet Gateway, Elastic IP + NAT gateway (one, in zone a, to save money), S3 endpoint |
| `routes.tf` | Public table (→ IGW) and private table (→ NAT), and which subnet uses which |
| `outputs.tf` | `vpc_id`, `vpc_cidr`, subnet ids, `nat_public_ip`, `cluster_name`: what later stacks read |
| `backend.tf` | State key `network/terraform.tfstate` |

## Steps

### 0. Once: share the provider download between stacks (saves ~800 MB per stack)
```bash
mkdir -p ~/.terraform.d/plugin-cache
echo 'plugin_cache_dir = "$HOME/.terraform.d/plugin-cache"' >> ~/.terraformrc
```

### 1. Create
```bash
export AWS_PROFILE=damdi
cd infra/aws/network
terraform init -backend-config=../backend.hcl
terraform plan       # expect: 17 to add, 0 to change, 0 to destroy
terraform apply      # yes; the NAT gateway takes 1–2 minutes
terraform output
```

### 2. Look at it
In the console, *VPC* → *Your VPCs* → `damdi` → **Resource map** (the whole picture above,
drawn by AWS). Then:
- *Subnets*: 4 subnets, their zone, range and tags.
- *Route tables* → `damdi-private` → *Routes*: `10.20.0.0/16 → local`, `0.0.0.0/0 → nat-…`,
  and the S3 prefix list → `vpce-…`.
- *NAT gateways*: state *Available*, and its public IP.

From the terminal:
```bash
aws ec2 describe-subnets --filters Name=tag:Project,Values=damdi \
  --query 'Subnets[].[Tags[?Key==`Name`]|[0].Value,CidrBlock,AvailabilityZone]' --output table
aws ec2 describe-route-tables --filters Name=tag:Name,Values=damdi-private \
  --query 'RouteTables[].Routes[].[DestinationCidrBlock||DestinationPrefixListId,GatewayId||NatGatewayId]' --output table
```

### 3. End of session: destroy
```bash
terraform destroy    # 17 to destroy; yes. Takes ~2 minutes (the NAT is slow to delete)
```
Recreating it next time is `terraform apply` again. The new NAT gets a different public IP.
Nothing else depends on it yet.

## Checklist
- [ ] `terraform plan` showed 17 to add and you read the list before `yes`
- [ ] The Resource map shows 1 VPC, 4 subnets in 2 zones, 2 route tables, IGW, NAT, S3 endpoint
- [ ] The private route table sends `0.0.0.0/0` to the NAT; the public one sends it to the IGW
- [ ] You can explain why a pod in a private subnet can call the internet but can't be called
- [ ] At the end of the session: `terraform destroy` finished, and *NAT gateways* shows it
      as *Deleted*
