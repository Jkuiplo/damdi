variable "enable_container_insights" {
  description = "Enable billed CloudWatch node metrics for the operations dashboard."
  type        = bool
  default     = false
}

data "aws_eks_addon_version" "observability" {
  count              = var.enable_container_insights ? 1 : 0
  addon_name         = "amazon-cloudwatch-observability"
  kubernetes_version = aws_eks_cluster.main.version
  most_recent        = true
}

resource "aws_iam_role" "cloudwatch_agent" {
  count = var.enable_container_insights ? 1 : 0
  name  = "${var.name}-cloudwatch-agent"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "pods.eks.amazonaws.com" }
      Action    = ["sts:AssumeRole", "sts:TagSession"]
    }]
  })
}

resource "aws_iam_role_policy_attachment" "cloudwatch_agent" {
  count      = var.enable_container_insights ? 1 : 0
  role       = aws_iam_role.cloudwatch_agent[0].name
  policy_arn = "arn:aws:iam::aws:policy/CloudWatchAgentServerPolicy"
}

resource "aws_eks_addon" "observability" {
  count         = var.enable_container_insights ? 1 : 0
  cluster_name  = aws_eks_cluster.main.name
  addon_name    = data.aws_eks_addon_version.observability[0].addon_name
  addon_version = data.aws_eks_addon_version.observability[0].version

  pod_identity_association {
    service_account = "cloudwatch-agent"
    role_arn        = aws_iam_role.cloudwatch_agent[0].arn
  }

  configuration_values = jsonencode({
    containerLogs = { enabled = false } # deploy.sh already installs Fluent Bit
    agent         = { config = { logs = { metrics_collected = { kubernetes = { enhanced_container_insights = true } } } } }
  })

  depends_on = [aws_eks_node_group.main, aws_iam_role_policy_attachment.cloudwatch_agent]
}
