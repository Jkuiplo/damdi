# EKS add-ons: cluster components that AWS installs and keeps compatible with the version.
#   vpc-cni                 every pod gets a real VPC address
#   kube-proxy              makes Kubernetes Service addresses work on each node
#   eks-pod-identity-agent  hands pods the credentials of their IAM role (pod_identity.tf)
#   coredns                 cluster DNS: "order-service" resolves to the Service
#   metrics-server          CPU/memory per pod and node (kubectl top)

locals {
  addons_before_nodes = ["vpc-cni", "kube-proxy", "eks-pod-identity-agent"] # DaemonSets
  addons_after_nodes  = ["coredns", "metrics-server"]                       # need a node to run on
}

data "aws_eks_addon_version" "this" {
  for_each           = toset(concat(local.addons_before_nodes, local.addons_after_nodes))
  addon_name         = each.value
  kubernetes_version = aws_eks_cluster.main.version
  most_recent        = true
}

resource "aws_eks_addon" "before_nodes" {
  for_each                    = toset(local.addons_before_nodes)
  cluster_name                = aws_eks_cluster.main.name
  addon_name                  = each.value
  addon_version               = data.aws_eks_addon_version.this[each.value].version
  resolve_conflicts_on_create = "OVERWRITE"
  resolve_conflicts_on_update = "OVERWRITE"
}

resource "aws_eks_addon" "after_nodes" {
  for_each                    = toset(local.addons_after_nodes)
  cluster_name                = aws_eks_cluster.main.name
  addon_name                  = each.value
  addon_version               = data.aws_eks_addon_version.this[each.value].version
  resolve_conflicts_on_create = "OVERWRITE"
  resolve_conflicts_on_update = "OVERWRITE"

  depends_on = [aws_eks_node_group.main]
}
