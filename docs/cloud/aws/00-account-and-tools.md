# Phase 0: account safety, budget alarms, tools

Nothing in this phase costs money. Goal: a safe AWS account, an alarm before any spending, and
the command-line tools on your laptop.

This guide is written for the **"Sign up for AWS (new)"** experience (`settings.aws.com`, with
*Projects*, *Team*, *Billing*), checked against the AWS docs on 2026-12-11:
<https://docs.aws.amazon.com/accounts/latest/reference/sign-up-for-aws.md>,
<https://docs.aws.amazon.com/accounts/latest/reference/project-regions.md>,
<https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html>.

## Words you need

- **Project**: in the new experience, each project is **its own AWS account** (own 12-digit
  ID, own resources). All your projects together form an organization that AWS manages for
  you. Dämdi lives in the project `damdi`.
- **AWS Builder ID**: your personal login (the email you signed up with). It owns the projects.
  There is no root user in this experience; the Builder ID plays that role, so it gets MFA.
- **IAM** (Identity and Access Management): who may do what. An IAM *user* or *role* gets
  *policies* (JSON documents listing allowed actions). Default is "deny everything".
  In the new experience, IAM users are **for programs only** (no console sign-in, so no MFA
  page). That's why you didn't see one. Roles are for machines: later, EKS nodes, the Lambda
  and GitHub Actions each get a role.
- **Access key**: an ID + secret pair that lets a program (the `aws` CLI, Terraform) act as an
  IAM user. It is as powerful as the user, so treat it like a password.
- **Region**: a group of data centres in one city. Most services are regional: what you create
  in one Region is not visible in another. In the new experience **AWS picks one Region per
  project from your contact address, and it cannot be changed** (Kazakhstan → `ap-southeast-2`,
  Sydney). Other Regions are blocked by an organization policy (SCP). So we use the project's
  Region; only latency changes (~0.3 s from Astana), which is fine for a course project.
- **Free plan**: $100 sign-up credit (+ up to $100 more for tasks), for 6 months. The account
  is **not charged** beyond the credits: when they run out you must decide to upgrade to a paid
  plan (that can't be undone). So: **don't upgrade**. The free plan itself is our spending cap.
- **Credits** pay the bill, but the costs still exist. AWS Budgets must therefore measure cost
  **before credits**, or every alarm will show $0 until the credits are gone.

## Steps

### 1. Protect your Builder ID
<https://settings.aws.com> → bottom left, your name → *Manage profile* → *Multi-factor
authentication* → add an authenticator app (Aegis, Google Authenticator, …). AWS recommends
two devices: if all of them are lost, the account can't be recovered.
Also verify your phone number in the profile if it shows a warning.

### 2. A programmatic IAM user for the CLI and Terraform
In the project `damdi` (top right of the console shows the project name):
1. *IAM* → *IAM users* → *Create user*, policy `AdministratorAccess`.
   (User groups don't exist in this experience; attach the policy to the user directly.)
2. The user → *Security credentials* → *Create access key* → *Command Line Interface (CLI)*.
   The secret is shown **once**.
3. Note the project's **Region**: it's in the console URL (`?region=…`) and in AWS Settings →
   *Projects* → `damdi` → *Overview*. Expected: `ap-southeast-2`.

**Access-key rules:** the key is a permanent password for the whole project.
Never commit it, never paste it into a chat or a screenshot, never put it in `.env`.
It lives only in `~/.aws/credentials`. Delete it when the course is over. GitHub Actions will
**not** use it (Phase 8 uses short-lived OIDC credentials instead).

### 3. Budget alarm (before anything else costs money)
> On a brand-new account the console can refuse this ("data is not available") until Cost
> Explorer has data, ~24 h. Then skip it: Phase 1 creates the same budget with Terraform.

Console → *Budgets* → *Create budget* → *Customize (advanced)* → *Cost budget*:
1. Name `damdi-monthly`. Period *Monthly*, **Recurring budget**, *Fixed*, amount **$100**.
2. *Budget scope* → *Filter specific AWS cost dimensions* → *Dimension*: **Charge type** →
   change *Includes* to **Excludes** → values **Credit** and **Refund** → *Apply filter*.
   (This is the "cost before credits" from above.)
3. Alerts, email to you: **Actual** cost at **10 %**, **50 %**, **80 %**; **Forecasted** at
   **100 %**.
4. *Cost Explorer* → open it once. That switches it on. Data appears after ~24 h.
5. AWS Settings → *Billing*: note your credit amount and expiry date.
   (*Spend limits* exist only on the paid plan, which we don't use.)

### 4. Install the tools (Arch Linux)
```bash
sudo pacman -S --needed aws-cli-v2 terraform kubectl helm github-cli
```
| Tool | What for |
|---|---|
| `aws` | talk to AWS from the terminal |
| `terraform` | create cloud resources from `.tf` files |
| `kubectl` | talk to Kubernetes |
| `helm` | install packaged apps (our chart, the ALB controller) into Kubernetes |
| `gh` | GitHub from the terminal (secrets, workflow runs) |

### 5. Sign in from the terminal
```bash
aws configure --profile damdi
#   AWS Access Key ID:     <from step 2.2>
#   AWS Secret Access Key: <from step 2.2>
#   Default region name:   ap-southeast-2      (the project's Region from step 2.3)
#   Default output format: json
export AWS_PROFILE=damdi        # put this line in ~/.zshrc to make it permanent
aws sts get-caller-identity     # "who am I?" Must show your IAM user and the damdi account ID
```

### 6. GitHub CLI
```bash
gh auth login     # GitHub.com → SSH → browser
```

### 7. Check everything
```bash
./scripts/cloud/check-tools.sh
```
Besides tools and sign-in, it lists the EC2 server types the free plan will launch ("Free Tier
eligible") and checks the ones Kubernetes will use. (An earlier version asked with `--dry-run`,
but that only checks IAM permissions, not the plan's rule; see Phase 5.)

## Checklist
- [ ] Builder ID has MFA
- [ ] IAM user with `AdministratorAccess` exists in the `damdi` project; the access key is
      only in `~/.aws/credentials`
- [ ] Budget `damdi-monthly`: $100, recurring, charge type excludes Credit and Refund,
      3 actual alerts + 1 forecast alert
- [ ] Cost Explorer is enabled; you know your credit amount and expiry date
- [ ] `./scripts/cloud/check-tools.sh` prints only `ok` lines (send me the output)
