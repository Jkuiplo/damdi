data "aws_caller_identity" "current" {}

data "terraform_remote_state" "serverless" {
  backend = "s3"
  config = {
    bucket = "damdi-tfstate-${data.aws_caller_identity.current.account_id}"
    key    = "serverless/terraform.tfstate"
    region = var.region
  }
}

locals {
  lambda_log_group = data.terraform_remote_state.serverless.outputs.log_group
  dlq_url          = data.terraform_remote_state.serverless.outputs.results_dlq_url
  dlq_name         = element(split("/", local.dlq_url), length(split("/", local.dlq_url)) - 1)
}
