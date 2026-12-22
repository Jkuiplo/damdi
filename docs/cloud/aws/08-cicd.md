# Phase 8: CI/CD with GitHub Actions (OIDC, security gate)

From now on, **a push to `main` does what you did by hand**: test everything, build the images,
push them to ECR, check them for vulnerabilities, and deploy them to EKS when the cluster is up.

| What | Where |
|---|---|
| CI: tests and checks (pull requests, and before every deploy) | [`.github/workflows/ci.yml`](../../../.github/workflows/ci.yml) |
| CD: images → security gate → deploy | [`.github/workflows/deploy-aws.yml`](../../../.github/workflows/deploy-aws.yml) |
| AWS login for GitHub (OIDC provider + role, kept) | [`infra/aws/github/`](../../../infra/aws/github/) |
| The role's access to the cluster | `infra/aws/eks/access.tf` (`ci`) |
| Security gate | `scripts/cloud/push-images.sh` (end) + `apk upgrade` in every Dockerfile |

**Cost:** AWS: nothing new. GitHub: private repositories get **2000 free minutes a month**.
A push to `main` uses ≈ 30 minutes of jobs (they run side by side, so it takes ≈ 12 minutes to
finish), a pull request ≈ 15. That's roughly 60 deployments a month.

## Words you need

- **CI (continuous integration)**: every change is tested automatically *before* it joins `main`.
  A pull request shows ✅ or ❌ next to each check.
- **CD (continuous delivery/deployment)**: every change on `main` is packaged and deployed
  automatically. No "works on my machine": the same steps, on a clean machine, every time.
- **Workflow / job / step**: a workflow (YAML file in `.github/workflows/`) has jobs; each job runs
  on a fresh GitHub virtual machine (*runner*) and has steps. Jobs run in parallel unless one
  `needs` another.
- **Action**: a reusable step from another repository (`actions/checkout`, `aws-actions/configure-aws-credentials`).
  We **pin them to a commit id** (`@3d3c42e…`) instead of a tag (`@v7`): a tag can be moved to
  different code by whoever controls that repository (it has happened to popular actions), a
  commit id can't.
- **OIDC (OpenID Connect)**: how GitHub logs in to AWS **without a stored key**. Each run asks
  GitHub for a short-lived signed token saying *"repo Jkuiplo/damdi, branch main"*. AWS checks the
  signature with the registered identity provider and, because the role's *trust policy* accepts
  exactly that, gives 1-hour credentials. A fork or another branch gets *Not authorized*. There is
  no secret to leak or rotate: that's the point to show your teacher.
- **Security gate**: a step that blocks the release when a check fails. Here: ECR scans every
  pushed image; **any CRITICAL vulnerability fails the run** and nothing is deployed.

## The picture

```
pull request ─► CI: 3× Java tests │ photo-verifier │ frontend │ terraform fmt+validate, helm lint
                                     (✅/❌ on the pull request)

push to main ─► ci (same jobs) ─► images ───────────────────────────► deploy
                                  │ OIDC → role damdi-github-actions    │ cluster up? no → "skipped"
                                  │ push-images.sh: build, push to ECR   │ yes → deploy.sh <tag>
                                  │ wait for scan, CRITICAL → ❌ stop     │ (helm upgrade, same as you)
```

The two workflows **call the same scripts you use** (`push-images.sh`, `deploy.sh`). One way of
doing things, whether you or the pipeline runs it.

### What the pipeline's role can do (and can't)
`infra/aws/github/permissions.tf`: push to the 4 `damdi/*` ECR repositories and read their scans,
read the Terraform state (deploy.sh reads the outputs), read the app's secrets, see the cluster,
and (eks stack) administer Kubernetes inside it. It **can't** create, change or delete AWS
infrastructure: Terraform stays in your hands.

### What the pipeline doesn't deploy
- **Infrastructure** (`terraform apply`): you. Letting CI apply would need a role that can do
  everything, a good topic for "what would you do in a real company" (answer: plan in CI, apply
  after review).
- **The Lambda's code**: Terraform owns it (`infra/aws/serverless`). If CI uploaded new code, your
  next `terraform apply` would put the old zip back. After changing the function:
  `./scripts/cloud/build-function.sh` and `terraform apply` there.

## About the vulnerabilities (why the gate starts green)
The images had CRITICAL findings (zlib, openssl) and many HIGH (sqlite, busybox, curl...). None
of them were in our code or Java libraries: all were Alpine **operating system packages** in the
base images (`eclipse-temurin:21-jre-alpine`, `nginx-unprivileged:1.29-alpine`), which were
built before the fixes came out. Each Dockerfile now runs `apk upgrade` in the runtime stage,
installing those fixes while building.

CI always builds without a cache, so every build gets the newest fixes. Locally, Docker may reuse
an old `apk upgrade` layer: `docker build --no-cache` if your own builds fail the gate.
When the gate fails in the future (a new CVE), re-running the same commit doesn't help (its tag
is already in ECR, and tags are immutable): push a new commit, which gets a fresh build.

## Steps

```bash
export AWS_PROFILE=damdi
cd ~/code/java/damdi/infra/aws
```
The cluster can stay down for steps 1–4.

### 1. The GitHub login role (once, kept, free)
Check the exact immutable subject prefix before applying the GitHub stack, especially after
recreating or transferring a repository.

```bash
gh api 'repos/{owner}/{repo}/actions/oidc/customization/sub' --jq .sub_claim_prefix
```

The prefix must match `repo:` followed by the Terraform variable `github_repository`
(including both numeric IDs). Keep the exact branch condition.

```bash
cd github
terraform init -backend-config=../backend.hcl
terraform plan      # 3 to add: OIDC provider, role, role policy
terraform apply
```
Console: *IAM → Identity providers* → `token.actions.githubusercontent.com`;
*IAM → Roles* → `damdi-github-actions` → *Trust relationships*: the `sub` condition with your repo
and `main`.

### 2. Tell GitHub which role to use
The role ARN isn't a secret (useless without a valid GitHub token), so it's a *variable*:
```bash
gh variable set AWS_ROLE_ARN --body "$(terraform output -raw role_arn)"
gh variable list
```
(Or GitHub → repository → *Settings → Secrets and variables → Actions → Variables*.)

### 3. Fix the history on GitHub (once)
GitHub's `main` still has the old version of the Phase 5 commit, so a normal push is rejected:
```bash
cd ~/code/java/damdi
git status                                  # clean (your 05-eks.md note: see Phase 7 step 5)
git push --force-with-lease origin main
```
`--force-with-lease` replaces GitHub's `main` with yours, but refuses if someone else pushed in
the meantime.

### 4. Watch the first run
This push starts **Deploy to AWS**:
```bash
gh run watch          # or: GitHub → Actions
```
Expected with the cluster down: `ci` ✅ (5 test jobs + infra check), `images` ✅ (4 images, scan
table with **no CRITICAL**), `deploy` ✅ with the summary *"Deploy skipped: cluster damdi is not
running"*. Open the run in the browser: each job's log, the summary, and the graph of the jobs.

### 5. Next session: deploy by the pipeline
```bash
cd ~/code/java/damdi/infra/aws
cd network && terraform apply && cd ../database && terraform apply && cd ../eks && terraform apply
#   eks now also adds 2 resources: access entry + admin policy for damdi-github-actions
gh workflow run "Deploy to AWS"       # instead of deploy.sh
gh run watch
```
The summary shows `Deployed <tag> to https://aws.jkuiplo.xyz` and the deployments. Check:
`kubectl -n damdi get deploy -o wide` → the images end in the commit id of `main`.

### 6. The demo flow (this is what to show)
```bash
git switch -c demo/change-text
# make a small visible change, e.g. a text in the frontend
git commit -am "feat: demo change" && git push -u origin demo/change-text
gh pr create --fill
gh pr checks --watch                  # CI runs on the pull request
gh pr merge --squash --delete-branch  # merge: Deploy to AWS starts
gh run watch
```
Then reload `https://aws.jkuiplo.xyz`: the change is live, and nobody typed a deploy command.

Try a failing check once: change a test's expected value, push to the PR branch, see ❌ on the PR.
On a free plan a private repository can't *enforce* "no merge with ❌" (branch protection needs
a public repo or a paid plan): you'd mention that it's the next step in a real team.

## End of session
As before (helm uninstall → no ALB → eks → database → network). github stays.
Pushing while the cluster is down is fine: images are built and scanned, deploy is skipped.

## Checklist
- [ ] `damdi-github-actions` role exists; `AWS_ROLE_ARN` variable set
- [ ] First run: ci, images ✅ (no CRITICAL), deploy skipped with a summary
- [ ] With the cluster up: the pipeline deployed, the pods run the commit's tag
- [ ] Pull request shows the checks; merging deploys
- [ ] There is **no AWS key** in GitHub (Settings → Secrets: nothing AWS)
- [ ] You can explain: CI vs CD, OIDC and the trust policy's `sub`, why actions are pinned to
      commit ids, what the security gate checks and why the findings were in the base images,
      why CI doesn't run `terraform apply` or deploy the Lambda
