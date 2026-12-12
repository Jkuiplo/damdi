terraform {
  # 1.10+ can lock the state with a file in S3 (use_lockfile), no DynamoDB table needed.
  required_version = ">= 1.10"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0" # any 6.x; the exact build is pinned in .terraform.lock.hcl
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6" # generates the app secrets (app_secrets.tf)
    }
  }
}
