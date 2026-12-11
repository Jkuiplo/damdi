# Phase 1: Terraform bootstrap (state bucket + budget)

Code: [`infra/aws/bootstrap/`](../../../infra/aws/bootstrap/). Cost: a few cents a month; the
first two budgets are free. **This stack is never destroyed**: it stays for the whole course,
also between sessions when everything else is torn down.

## Words you need

- **Terraform** reads `.tf` files that *describe* what should exist ("a bucket named X with
  versioning on") and makes the cloud match. You don't write the steps, only the end result.
- **Provider**: the plugin that knows one platform's API (`hashicorp/aws` here; Yandex has its
  own). `terraform init` downloads it into `.terraform/` (large, git-ignored).
- **Resource**: one thing Terraform manages (`aws_s3_bucket.state`). **Data source**: something
  it only reads (`data.aws_caller_identity.current` = "which account am I in?").
- **State**: Terraform's memory, a JSON file that maps each resource in the code to the real
  object in AWS (its ID, its settings). With it, Terraform knows what to change or delete.
  It can contain secrets (database passwords later), so it is **never committed to git**.
- **Backend**: where the state is stored. Default: a local file `terraform.tfstate`.
  If that file is lost, Terraform forgets everything it built. Ours goes to an S3 bucket:
  versioned (old states recoverable), encrypted, private.
- **Locking**: while one `apply` runs, a lock file sits next to the state in S3
  (`use_lockfile = true`). A second `apply` (yours in another terminal, or CI in Phase 8)
  waits instead of damaging the state.
- **plan / apply / destroy**: `plan` shows what *would* change (`+` create, `~` change,
  `-` delete) and changes nothing. `apply` shows the plan again and asks for `yes`.
  `destroy` deletes everything in the stack.
- **The chicken-and-egg**: the bucket that will hold the state has to be created first. So
  the first `apply` uses a local state file, and then Terraform **moves** that state into the
  bucket it just created (`-migrate-state`). After that, the local file is no longer used.

## What gets created

| File | What |
|---|---|
| `versions.tf` | Terraform ≥ 1.10 and AWS provider 6.x. The exact build is pinned in `.terraform.lock.hcl` (committed) |
| `providers.tf` | Region `ap-southeast-2`; **default tags** `Project=damdi`, `Env=aws-course`, `ManagedBy=terraform`, `Stack=bootstrap` on everything |
| `state_bucket.tf` | Bucket `damdi-tfstate-<account-id>`: versioning, encryption, public access blocked, ACLs off, HTTPS-only policy, old versions deleted after 90 days, `prevent_destroy` |
| `budget.tf` | Budget `damdi-monthly`: $100/month, credits and refunds excluded, email at 10/50/80 % actual and 100 % forecast |
| `outputs.tf` | `state_bucket` and `backend_hcl` (backend settings shared by every later stack) |
| `backend.tf` | This stack's own state goes to `bootstrap/terraform.tfstate` in the bucket |

## Steps

Always from the stack folder, with your profile set (`export AWS_PROFILE=damdi`):
```bash
cd infra/aws/bootstrap
```

### 1. Your values
```bash
cp terraform.tfvars.example terraform.tfvars
nano terraform.tfvars          # put your email in budget_email
```
`terraform.tfvars` is git-ignored: your email does not end up on GitHub.

### 2. First run: local state (the bucket does not exist yet)
```bash
mv backend.tf backend.tf.off   # switch the S3 backend off for this one run
terraform init                 # downloads the AWS provider (~800 MB, once)
terraform plan                 # read it: 8 resources to add (+), nothing to change or destroy
terraform apply                # shows the plan again; type yes
```
Read the plan before typing `yes`. That habit is the main safety net of Terraform.
You now have a local `terraform.tfstate` file. Look inside: it's plain JSON.

### 3. Shared backend settings
```bash
terraform output -raw backend_hcl > ../backend.hcl
cat ../backend.hcl             # bucket, region, encrypt, use_lockfile
```
Every stack (network, data, EKS, …) will start with
`terraform init -backend-config=../backend.hcl`. The file is git-ignored because it contains
the account id. If it's ever lost, rerun this step.

### 4. Move the state into the bucket
```bash
mv backend.tf.off backend.tf
terraform init -backend-config=../backend.hcl -migrate-state
#   "Do you want to copy existing state to the new backend?"  → yes
rm terraform.tfstate terraform.tfstate.backup   # the copy in S3 is the real one now
terraform plan                 # "No changes." Terraform reads its state from S3 now
```

### 5. Look at it
```bash
aws s3 ls s3://$(terraform output -raw state_bucket)/ --recursive   # bootstrap/terraform.tfstate
aws budgets describe-budgets --account-id $(aws sts get-caller-identity --query Account --output text) \
  --query 'Budgets[].[BudgetName,BudgetLimit.Amount,CostTypes.IncludeCredit]' --output table
```
In the console: *S3* → the bucket → *Properties* (versioning, encryption) and *Permissions*
(public access blocked, the policy). *Budgets* → `damdi-monthly`.

### Try it (optional, safe)
- Change `budget_limit_usd = 90` in `terraform.tfvars` → `terraform plan` shows `~` one
  in-place change → `apply` → set it back.
- Run `terraform destroy` and watch it **refuse** because of `prevent_destroy`. Answer `no`
  if it gets that far.

## Checklist
- [ ] `terraform plan` in `infra/aws/bootstrap` says **No changes**
- [ ] No `terraform.tfstate` file left in the folder; the state is in S3 under `bootstrap/`
- [ ] `infra/aws/backend.hcl` exists (and `git status` doesn't show it)
- [ ] The bucket shows versioning on, encryption on, all public access blocked
- [ ] Budget `damdi-monthly` exists with `IncludeCredit = False`
- [ ] `git status` shows no `.tfstate`, `.tfvars` or `.terraform/` files
