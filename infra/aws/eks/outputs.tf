output "cluster_name" {
  value = aws_eks_cluster.main.name
}

output "cluster_endpoint" {
  value = aws_eks_cluster.main.endpoint
}

output "region" {
  value = var.region
}

output "namespace" {
  value = var.namespace
}

output "kubeconfig_command" {
  description = "Connects kubectl to this cluster."
  value       = "aws eks update-kubeconfig --region ${var.region} --name ${aws_eks_cluster.main.name} --alias ${aws_eks_cluster.main.name}"
}

output "pod_role_arns" {
  value = { for k, r in aws_iam_role.pod : k => r.arn }
}
