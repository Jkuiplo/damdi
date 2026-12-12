data "aws_caller_identity" "current" {}

# The alert topic from infra/aws/logging (email already confirmed there).
data "terraform_remote_state" "logging" {
  backend = "s3"
  config = {
    bucket = "damdi-tfstate-${data.aws_caller_identity.current.account_id}"
    key    = "logging/terraform.tfstate"
    region = var.region
  }
}

locals {
  alerts_topic_arn = data.terraform_remote_state.logging.outputs.alerts_topic_arn
}
