output "state_bucket" {
  description = "Bucket holding the Terraform state of all Dämdi stacks."
  value       = aws_s3_bucket.state.bucket
}

# Shared backend settings for every stack:  terraform output -raw backend_hcl > ../backend.hcl
# Each stack then runs:  terraform init -backend-config=../backend.hcl
output "backend_hcl" {
  description = "Contents of infra/aws/backend.hcl (git-ignored: it contains the account id)."
  value       = <<-EOT
    bucket       = "${aws_s3_bucket.state.bucket}"
    region       = "${var.region}"
    encrypt      = true
    use_lockfile = true
  EOT
}
