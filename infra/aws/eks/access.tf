# Kubernetes access for IAM identities. You (the IAM user running Terraform) become cluster admin.
# The CI role (Phase 8) is at the end of this file.
resource "aws_eks_access_entry" "admin" {
  cluster_name  = aws_eks_cluster.main.name
  principal_arn = data.aws_caller_identity.current.arn
}

resource "aws_eks_access_policy_association" "admin" {
  cluster_name  = aws_eks_cluster.main.name
  principal_arn = aws_eks_access_entry.admin.principal_arn
  policy_arn    = "arn:aws:eks::aws:cluster-access-policy/AmazonEKSClusterAdminPolicy"
  access_scope {
    type = "cluster"
  }
}

# Phase 8: the GitHub Actions role (infra/aws/github) deploys with deploy.sh, which installs the
# app and the two controllers in kube-system, so it gets cluster admin too. Narrower would mean
# splitting deploy.sh into an admin part (controllers) and an app part (namespace damdi only).
# Created only once the github stack exists (its state file is in the bucket); before that,
# terraform_remote_state would fail with "Unable to find remote state".
data "aws_s3_objects" "github_state" {
  bucket = local.state_bucket
  prefix = "github/terraform.tfstate"
}

data "terraform_remote_state" "github" {
  count   = length(data.aws_s3_objects.github_state.keys) > 0 ? 1 : 0
  backend = "s3"
  config  = { bucket = local.state_bucket, key = "github/terraform.tfstate", region = var.region }
}

locals {
  ci_role_arn = try(data.terraform_remote_state.github[0].outputs.role_arn, null)
}

resource "aws_eks_access_entry" "ci" {
  count         = local.ci_role_arn == null ? 0 : 1
  cluster_name  = aws_eks_cluster.main.name
  principal_arn = local.ci_role_arn
}

resource "aws_eks_access_policy_association" "ci" {
  count         = local.ci_role_arn == null ? 0 : 1
  cluster_name  = aws_eks_cluster.main.name
  principal_arn = aws_eks_access_entry.ci[0].principal_arn
  policy_arn    = "arn:aws:eks::aws:cluster-access-policy/AmazonEKSClusterAdminPolicy"
  access_scope {
    type = "cluster"
  }
}
