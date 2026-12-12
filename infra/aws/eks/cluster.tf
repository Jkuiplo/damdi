# The EKS control plane: the Kubernetes API, scheduler and database (etcd), run by AWS in
# its own account. We only see its API endpoint. Paid per hour ($0.10) while it exists.

# The cluster's own IAM role: lets EKS create network interfaces in our subnets, etc.
resource "aws_iam_role" "cluster" {
  name = "${var.name}-eks-cluster"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "eks.amazonaws.com" } # only the EKS service may use this role
      Action    = ["sts:AssumeRole", "sts:TagSession"]
    }]
  })
}

resource "aws_iam_role_policy_attachment" "cluster" {
  role       = aws_iam_role.cluster.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonEKSClusterPolicy"
}

resource "aws_eks_cluster" "main" {
  name     = local.cluster_name
  version  = var.kubernetes_version
  role_arn = aws_iam_role.cluster.arn

  vpc_config {
    subnet_ids              = local.private_subnet_ids # the control plane's network interfaces
    endpoint_private_access = true                     # nodes talk to the API inside the VPC
    endpoint_public_access  = true                     # kubectl from your laptop
    public_access_cidrs     = var.api_allowed_cidrs
  }

  # Who may use the cluster is managed with "access entries" (access.tf), i.e. AWS IAM
  # identities mapped to Kubernetes permissions. Nobody gets in implicitly, not even the creator.
  access_config {
    authentication_mode                         = "API"
    bootstrap_cluster_creator_admin_permissions = false
  }

  # FinOps: STANDARD support only. When a version leaves standard support, EKS would otherwise
  # move the cluster to extended support at 6x the hourly price ($0.60/h).
  upgrade_policy {
    support_type = "STANDARD"
  }

  depends_on = [aws_iam_role_policy_attachment.cluster]
}
