# IAM roles for the two cluster controllers deploy.sh installs (Phase 6), via Pod Identity,
# like the app's pod roles. Both run in kube-system.
#
#   aws-load-balancer-controller  watches Kubernetes Ingress objects and creates/updates an
#                                 Application Load Balancer for them (listeners, certificate,
#                                 target group with the pods' IPs, security groups).
#   external-dns                  watches the same Ingress and writes "aws.<domain> -> ALB"
#                                 into the Route 53 zone.

locals {
  controllers = {
    "aws-load-balancer-controller" = file("${path.module}/aws-load-balancer-controller-policy.json")
    "external-dns" = jsonencode({
      Version = "2012-10-17"
      Statement = [
        {
          Sid      = "ChangeOnlyOurZone"
          Effect   = "Allow"
          Action   = ["route53:ChangeResourceRecordSets", "route53:ListResourceRecordSets", "route53:ListTagsForResources"]
          Resource = "arn:aws:route53:::hostedzone/${local.dns_zone_id}"
        },
        {
          Sid      = "FindZones" # Route 53 can't limit listing to one zone
          Effect   = "Allow"
          Action   = ["route53:ListHostedZones", "route53:GetChange"]
          Resource = "*"
        },
      ]
    })
  }
}

resource "aws_iam_role" "controller" {
  for_each = local.controllers
  name     = "${var.name}-${each.key}"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "pods.eks.amazonaws.com" }
      Action    = ["sts:AssumeRole", "sts:TagSession"]
    }]
  })
}

# The load balancer controller's policy is the official one, unchanged
# (aws-load-balancer-controller-policy.json, from the project's v3.7.1 release).
resource "aws_iam_role_policy" "controller" {
  for_each = local.controllers
  name     = each.key
  role     = aws_iam_role.controller[each.key].id
  policy   = each.value
}

resource "aws_eks_pod_identity_association" "controller" {
  for_each        = local.controllers
  cluster_name    = aws_eks_cluster.main.name
  namespace       = "kube-system"
  service_account = each.key
  role_arn        = aws_iam_role.controller[each.key].arn
}
