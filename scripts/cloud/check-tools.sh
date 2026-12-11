#!/usr/bin/env bash
# Phase 0 check: are the cloud tools installed, and is the AWS CLI signed in to the right region?
# Usage: ./scripts/cloud/check-tools.sh        (exit code 1 if something is missing)
set -uo pipefail

# The new AWS sign-up experience fixes one Region per project (Kazakhstan -> Sydney).
EXPECTED_REGION="${EXPECTED_REGION:-ap-southeast-2}"
failed=0

ok()   { printf '  ok    %s\n' "$*"; }
fail() { printf '  FAIL  %s\n' "$*"; failed=1; }

echo "Tools:"
check() {   # check <command> <version command...>
  local name="$1"; shift
  if command -v "$name" >/dev/null 2>&1; then
    ok "$name: $("$@" 2>/dev/null | head -n1)"
  else
    fail "$name not installed (sudo pacman -S --needed aws-cli-v2 terraform kubectl helm github-cli)"
  fi
}
check aws       aws --version
check terraform terraform version
check kubectl   kubectl version --client
check helm      helm version --short
check gh        gh --version
check docker    docker --version

echo "AWS sign-in:"
if command -v aws >/dev/null 2>&1; then
  echo "  profile: ${AWS_PROFILE:-<none set: export AWS_PROFILE=damdi>}"
  if identity=$(aws sts get-caller-identity --query '[Account, Arn]' --output text 2>&1); then
    ok "signed in: $identity"
    [[ "$identity" == *":root" ]] && fail "you are the root user: use the IAM user al instead"
  else
    fail "not signed in (aws configure --profile damdi; export AWS_PROFILE=damdi): ${identity##*$'\n'}"
  fi
  region=$(aws configure get region 2>/dev/null)
  if [[ "$region" == "$EXPECTED_REGION" ]]; then
    ok "region $region"
  else
    fail "region is '${region:-unset}', expected $EXPECTED_REGION"
  fi

  # May this project launch the server sizes Kubernetes needs? --dry-run only asks the
  # permission question: nothing is created, nothing is paid.
  echo "Allowed EC2 instance types (dry run, creates nothing):"
  ami=$(aws ssm get-parameter --query Parameter.Value --output text \
        --name /aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64 2>/dev/null)
  if [[ -z "$ami" ]]; then
    fail "could not look up an Amazon Linux image (not signed in?)"
  else
    for type in t3.small t3.medium t3.large; do
      out=$(aws ec2 run-instances --dry-run --image-id "$ami" --instance-type "$type" --count 1 2>&1)
      case "$out" in
        *DryRunOperation*)       ok "$type allowed" ;;
        *UnauthorizedOperation*) printf '  NO    %s denied by the account plan\n' "$type" ;;
        *)                       printf '  ?     %s: %s\n' "$type" "$(tail -n1 <<<"$out")" ;;
      esac
    done
  fi
fi

echo "GitHub:"
if command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1; then
  ok "gh signed in"
else
  fail "gh not signed in (gh auth login)"
fi

exit "$failed"
