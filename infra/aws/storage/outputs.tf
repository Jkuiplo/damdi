# Read by later stacks (EKS pods' permissions and env vars, Lambda, CI).

output "bucket_raw" {
  value = aws_s3_bucket.app["raw"].bucket
}

output "bucket_processed" {
  value = aws_s3_bucket.app["processed"].bucket
}

output "bucket_images" {
  value = aws_s3_bucket.app["images"].bucket
}

output "bucket_arns" {
  value = { for k, b in aws_s3_bucket.app : k => b.arn }
}

output "registry" {
  description = "Registry host for docker login / push."
  value       = split("/", aws_ecr_repository.app["frontend"].repository_url)[0]
}

output "repository_urls" {
  value = { for k, r in aws_ecr_repository.app : k => r.repository_url }
}
