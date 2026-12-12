# IAM roles for pods (EKS Pod Identity). A pod running with the Kubernetes service account
# "<namespace>/<name>" receives temporary credentials of the matching role; the services find
# them through the AWS SDK's default chain (S3Credentials.java). No S3 key is stored anywhere.
#
# Least privilege: each service may touch exactly one bucket, and only what its code does.
# order-service gets no AWS role at all.

locals {
  pod_roles = {
    "restaurant-service" = {
      bucket = "images"
      # head/read (GetObject), presigned upload + copy incoming/ -> images/ (PutObject), delete
      object_actions = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
    }
    "courier-service" = {
      bucket = "raw"
      # presigned upload (PutObject) and presigned download (GetObject) of delivery photos
      object_actions = ["s3:GetObject", "s3:PutObject"]
    }
  }
}

resource "aws_iam_role" "pod" {
  for_each = local.pod_roles
  name     = "${var.name}-${each.key}"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "pods.eks.amazonaws.com" } # the Pod Identity service
      Action    = ["sts:AssumeRole", "sts:TagSession"]
    }]
  })
}

resource "aws_iam_role_policy" "pod_s3" {
  for_each = local.pod_roles
  name     = "s3-${each.value.bucket}"
  role     = aws_iam_role.pod[each.key].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "Objects"
        Effect   = "Allow"
        Action   = each.value.object_actions
        Resource = "${local.bucket_arns[each.value.bucket]}/*"
      },
      {
        # Without it, S3 answers 403 instead of 404 for a missing object.
        Sid      = "List"
        Effect   = "Allow"
        Action   = "s3:ListBucket"
        Resource = local.bucket_arns[each.value.bucket]
      },
    ]
  })
}

# "Pods with service account damdi/<service> get this role." The Helm chart creates the
# service accounts with exactly these names.
resource "aws_eks_pod_identity_association" "pod" {
  for_each        = local.pod_roles
  cluster_name    = aws_eks_cluster.main.name
  namespace       = var.namespace
  service_account = each.key
  role_arn        = aws_iam_role.pod[each.key].arn
}

# Phase 7: courier-service reads the photo-verifier's verdicts from the queue and deletes each
# one after applying it. Only this queue, only reading.
resource "aws_iam_role_policy" "courier_queue" {
  name = "sqs-photo-results"
  role = aws_iam_role.pod["courier-service"].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = ["sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:ChangeMessageVisibility", "sqs:GetQueueAttributes"]
      Resource = local.photo_results_queue_arn
    }]
  })
}
