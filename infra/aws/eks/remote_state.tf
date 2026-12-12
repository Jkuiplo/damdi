# Outputs of the other stacks, read from their state in the bucket (read-only).
data "aws_caller_identity" "current" {}

locals {
  state_bucket = "damdi-tfstate-${data.aws_caller_identity.current.account_id}"
}

data "terraform_remote_state" "network" {
  backend = "s3"
  config  = { bucket = local.state_bucket, key = "network/terraform.tfstate", region = var.region }
}

data "terraform_remote_state" "storage" {
  backend = "s3"
  config  = { bucket = local.state_bucket, key = "storage/terraform.tfstate", region = var.region }
}

data "terraform_remote_state" "dns" {
  backend = "s3"
  config  = { bucket = local.state_bucket, key = "dns/terraform.tfstate", region = var.region }
}

data "terraform_remote_state" "serverless" {
  backend = "s3"
  config  = { bucket = local.state_bucket, key = "serverless/terraform.tfstate", region = var.region }
}

locals {
  photo_results_queue_arn = data.terraform_remote_state.serverless.outputs.results_queue_arn
  dns_zone_id             = data.terraform_remote_state.dns.outputs.zone_id
  cluster_name            = data.terraform_remote_state.network.outputs.cluster_name # the subnets are tagged with it
  private_subnet_ids      = data.terraform_remote_state.network.outputs.private_subnet_ids
  bucket_arns             = data.terraform_remote_state.storage.outputs.bucket_arns
}
