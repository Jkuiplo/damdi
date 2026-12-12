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

  # The free plan only launches "Free Tier eligible" server types. (A --dry-run launch only checks
  # IAM permissions, not this plan rule: it said yes to t3.medium, which then failed in Phase 5.)
  echo "Free Tier eligible EC2 types (the only ones the free plan launches):"
  eligible=$(aws ec2 describe-instance-types --filters Name=free-tier-eligible,Values=true \
               --query 'InstanceTypes[].InstanceType' --output text 2>/dev/null | tr -s '\t\n' '  ')
  echo "        $eligible"
  for type in m7i-flex.large c7i-flex.large; do
    if [[ " $eligible " == *" $type "* ]]; then ok "$type eligible"; else printf '  NO    %s not eligible\n' "$type"; fi
  done
fi

echo "GitHub:"
if command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1; then
  ok "gh signed in"
else
  fail "gh not signed in (gh auth login)"
fi

exit "$failed"
