# What the pipeline may do: exactly what scripts/cloud/push-images.sh and deploy.sh need.
# It can't create, change or delete infrastructure: that stays with you and Terraform.

locals {
  account_id = data.aws_caller_identity.current.account_id
  arn_prefix = "arn:aws:%s:${var.region}:${local.account_id}"
}

resource "aws_iam_role_policy" "github_actions" {
  name = "push-and-deploy"
  role = aws_iam_role.github_actions.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "EcrLogin" # can't be limited to a repository
        Effect   = "Allow"
        Action   = "ecr:GetAuthorizationToken"
        Resource = "*"
      },
      {
        Sid    = "EcrPushAndScanResults"
        Effect = "Allow"
        Action = [
          "ecr:BatchCheckLayerAvailability", "ecr:InitiateLayerUpload", "ecr:UploadLayerPart",
          "ecr:CompleteLayerUpload", "ecr:PutImage", "ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer",
          "ecr:DescribeImages", "ecr:DescribeImageScanFindings", "ecr:DescribeRepositories",
        ]
        Resource = "${format(local.arn_prefix, "ecr")}:repository/${var.name}/*"
      },
      {
        Sid      = "ReadTerraformState" # deploy.sh reads stack outputs (terraform output)
        Effect   = "Allow"
        Action   = "s3:GetObject"
        Resource = "arn:aws:s3:::${var.name}-tfstate-${local.account_id}/*"
      },
      {
        Sid      = "ListTerraformState"
        Effect   = "Allow"
        Action   = "s3:ListBucket"
        Resource = "arn:aws:s3:::${var.name}-tfstate-${local.account_id}"
      },
      {
        Sid      = "FindCluster" # is the cluster up? + kubeconfig
        Effect   = "Allow"
        Action   = "eks:DescribeCluster"
        Resource = "${format(local.arn_prefix, "eks")}:cluster/${var.name}"
      },
      {
        Sid    = "ReadAppSecrets" # copied into Kubernetes Secrets by deploy.sh
        Effect = "Allow"
        Action = ["secretsmanager:GetSecretValue", "secretsmanager:DescribeSecret"]
        Resource = [
          "${format(local.arn_prefix, "secretsmanager")}:secret:${var.name}/app-*",
          "${format(local.arn_prefix, "secretsmanager")}:secret:${var.name}/gemini-*",
          "${format(local.arn_prefix, "secretsmanager")}:secret:rds!db-*", # RDS-managed admin password
        ]
      },
    ]
  })
}
