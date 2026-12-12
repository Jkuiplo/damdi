# Worker servers (EC2) that run the pods. A "managed node group": AWS creates them from the EKS
# image, joins them to the cluster, and replaces them on updates. They live in the private
# subnets: no public IP, reachable only from inside the VPC.

resource "aws_iam_role" "node" {
  name = "${var.name}-eks-node"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "ec2.amazonaws.com" } # the servers themselves use this role
      Action    = "sts:AssumeRole"
    }]
  })
}

# What a node may do, and nothing more:
resource "aws_iam_role_policy_attachment" "node" {
  for_each = toset([
    "arn:aws:iam::aws:policy/AmazonEKSWorkerNodePolicy",          # join the cluster
    "arn:aws:iam::aws:policy/AmazonEKS_CNI_Policy",               # give pods VPC addresses (vpc-cni)
    "arn:aws:iam::aws:policy/AmazonEC2ContainerRegistryPullOnly", # pull images from ECR (no push)
  ])
  role       = aws_iam_role.node.name
  policy_arn = each.value
}

# Launch template (Phase 10, FinOps): EKS creates the EC2 server, its disk and network cards
# itself, so Terraform's default_tags never reach them and they'd show up untagged ("who owns
# this cost?"). The template tags them like everything else. Disk settings move here too
# (a node group with a launch template can't set disk_size).
data "aws_default_tags" "current" {}

resource "aws_launch_template" "node" {
  name_prefix = "${var.name}-node-"
  description = "EKS node: 20 GB encrypted gp3 disk, tags on the server, disk and network cards"

  block_device_mappings {
    device_name = "/dev/xvda" # the root disk of the AL2023 EKS image
    ebs {
      volume_size           = 20
      volume_type           = "gp3"
      encrypted             = true
      delete_on_termination = true
    }
  }

  dynamic "tag_specifications" {
    for_each = ["instance", "volume", "network-interface"]
    content {
      resource_type = tag_specifications.value
      tags          = merge(data.aws_default_tags.current.tags, { Name = "${var.name}-node" })
    }
  }
}

resource "aws_eks_node_group" "main" {
  cluster_name    = aws_eks_cluster.main.name
  node_group_name = "default"
  node_role_arn   = aws_iam_role.node.arn
  subnet_ids      = local.private_subnet_ids

  ami_type       = "AL2023_x86_64_STANDARD" # Amazon Linux 2023, amd64: matches our images
  instance_types = [var.node_instance_type]
  capacity_type  = var.node_capacity_type

  launch_template {
    id      = aws_launch_template.node.id
    version = aws_launch_template.node.latest_version
  }

  scaling_config {
    desired_size = var.node_count
    min_size     = 1
    max_size     = var.node_count + 1
  }

  update_config {
    max_unavailable = 1 # replace servers one at a time
  }

  # Pod networking must exist before nodes can become Ready.
  depends_on = [
    aws_iam_role_policy_attachment.node,
    aws_eks_addon.before_nodes,
  ]
}
