# GitHub Actions logs in to AWS without any stored key (OpenID Connect, "OIDC"):
#  1. every workflow run can ask GitHub for a short-lived token signed by GitHub, which says
#     "I am repo Jkuiplo/damdi, branch main" (the token's "sub" claim);
#  2. AWS checks the signature against this registered identity provider;
#  3. if the role's trust policy below accepts that sub, AWS hands out credentials for 1 hour.
# A fork, another branch, or another repository gets "not authorized". Nothing to leak or rotate.

data "aws_caller_identity" "current" {}

resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"] # the token's audience, set by configure-aws-credentials
  # No thumbprint: AWS verifies GitHub's certificate itself.
}

resource "aws_iam_role" "github_actions" {
  name                 = "${var.name}-github-actions"
  description          = "Assumed by GitHub Actions (${var.github_repository}, ${var.deploy_branch}) to push images and deploy"
  max_session_duration = 3600
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Federated = aws_iam_openid_connect_provider.github.arn }
      Action    = "sts:AssumeRoleWithWebIdentity"
      Condition = {
        StringEquals = {
          "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
          "token.actions.githubusercontent.com:sub" = "repo:${var.github_repository}:ref:refs/heads/${var.deploy_branch}"
        }
      }
    }]
  })
}
