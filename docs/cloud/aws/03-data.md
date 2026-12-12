# Phase 3: storage, container registry, database

Two stacks, because they live differently:

| Stack | What | Lifetime | Cost |
|---|---|---|---|
| [`infra/aws/storage/`](../../../infra/aws/storage/) | 3 S3 buckets, 4 ECR repositories | **kept** for the whole course | cents per month |
| [`infra/aws/database/`](../../../infra/aws/database/) | RDS PostgreSQL + its firewall | **destroyed** after every session | ≈ $0.03/h + ≈ $0.02/day (password secret) |

`database` needs `network` (it sits in the private subnets), so the order is:
**up**: network → database; **down**: database → network.

## Words you need

- **Object storage (S3)**: files ("objects") in "buckets", addressed by key
  (`seed/tandyr.jpg`), accessed over HTTPS. No folders, just key prefixes.
- **Presigned URL**: a link that the service signs with its credentials; it allows exactly one
  action (e.g. PUT this key, this content type, this size) for a short time. That's how the
  browser uploads photos without ever getting bucket access. The buckets stay private.
- **CORS**: a browser rule. A page from `damdi.xyz` may only send a PUT to another domain
  (the bucket) if that domain says it allows it. S3 says so through its CORS configuration.
- **Lifecycle rule**: S3 deletes objects by itself after a time (unconfirmed pictures after a
  day; interrupted uploads).
- **Container registry (ECR)**: a private Docker Hub. One *repository* per image; each pushed
  version has a *tag* (we'll use the git commit). Kubernetes pulls images from here.
- **Image scanning**: ECR checks every pushed image for known vulnerabilities (CVEs).
- **Managed database (RDS)**: AWS runs PostgreSQL for you: installing, patching, disk, backups,
  monitoring. You get a host name and a user; you never log in to the server itself.
- **Security group**: a firewall attached to a resource. Default: nothing in. It's *stateful*:
  answers to an allowed connection go back automatically.
- **Secrets Manager**: AWS's password safe. RDS creates the admin password itself and stores it
  there; it never appears in code, in the terminal, or in the Terraform state.

## What gets created

**storage** (40 resources):
| | |
|---|---|
| Buckets | `damdi-raw-uploads-<account>`, `damdi-processed-data-<account>`, `damdi-catalog-images-<account>`: encrypted, public access blocked, ACLs off, HTTPS only |
| CORS | on `raw-uploads` and `catalog-images` (the browser uploads there): PUT/GET/HEAD, header `Content-Type`; any origin for now, narrowed to the domain in Phase 6 |
| Lifecycle | `catalog-images`: `incoming/` deleted after 1 day (same as `minio-init.sh`); all: interrupted uploads cleaned up |
| Seed pictures | the 12 demo photos from `deploy/compose/seed-images/` → `catalog-images/seed/` |
| ECR | `damdi/restaurant-service`, `damdi/order-service`, `damdi/courier-service`, `damdi/frontend`: immutable tags, scan on push, keep the newest 5 images |

**database** (4 resources):
| | |
|---|---|
| DB subnet group | the two private subnets (read from the network stack's state) |
| Security group `damdi-postgres` | in: TCP 5432 from `10.20.0.0/16` only |
| RDS instance `damdi` | PostgreSQL 17, `db.t4g.micro`, 20 GB gp3, encrypted, not public, single zone, 1 day of backups, admin `damdi_admin` with the password in Secrets Manager. Creating it takes ~5–10 minutes |

Not yet: the three app databases and users (`damdi_restaurant`, `damdi_order`,
`damdi_courier`). They need a machine *inside* the VPC; Phase 5 runs the existing
`deploy/compose/postgres-init.sh` as a one-off Kubernetes job. No S3 access keys either: in
Phase 5 the pods get IAM roles instead.

## Steps

```bash
export AWS_PROFILE=damdi
```

### 1. Storage (kept)
```bash
cd infra/aws/storage
terraform init -backend-config=../backend.hcl
terraform plan       # expect: 40 to add
terraform apply
terraform output
```

### 2. Database (network must be up)
```bash
cd ../database
terraform init -backend-config=../backend.hcl
terraform plan       # expect: 4 to add
terraform apply      # ~5–10 minutes
terraform output
```

### 3. Look at it
- *S3* → the three buckets → *Permissions* (all public access blocked, policy, CORS),
  *Management* (lifecycle rule on `catalog-images`). In `catalog-images`, the folder `seed/`.
- *ECR* → *Repositories*: four empty repositories (images come in Phase 4).
- *RDS* → *Databases* → `damdi`: *Connectivity & security* (private subnets, *Publicly
  accessible: No*, the security group), *Maintenance & backups*, *Configuration* (encryption).
- *Secrets Manager*: a secret named `rds!db-…`. You don't need to open it.

### 4. Prove the database is private
```bash
DB=$(terraform output -raw endpoint)
getent hosts "$DB"           # a 10.20.x.x address: a private address, meaningless outside the VPC
timeout 10 bash -c "</dev/tcp/$DB/5432" && echo open || echo "not reachable (good)"
```
Both a missing route (private address) and the firewall (only the VPC may connect) keep you
out. In Phase 5, the pods inside the VPC will connect.

### 5. End of session
```bash
cd infra/aws/database && terraform destroy     # ~5 minutes
cd ../network         && terraform destroy     # after the database, never before
```
`storage` stays. Next session: `network` apply, then `database` apply.

## Checklist
- [ ] storage: 3 buckets, all private, CORS on two of them, lifecycle on `catalog-images`, 12 pictures under `seed/`
- [ ] 4 ECR repositories with *Scan on push* and *Immutable* tags
- [ ] RDS `damdi` is *Available*, *Publicly accessible: No*, encrypted
- [ ] `getent hosts` gives a 10.20.x.x address, and the connection test says "not reachable"
- [ ] You can explain why the browser uploads straight to S3 and still can't read the bucket
- [ ] End of session: database destroyed, then network
