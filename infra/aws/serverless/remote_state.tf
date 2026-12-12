data "aws_caller_identity" "current" {}

data "terraform_remote_state" "storage" {
  backend = "s3"
  config = {
    bucket = "damdi-tfstate-${data.aws_caller_identity.current.account_id}"
    key    = "storage/terraform.tfstate"
    region = var.region
  }
}

locals {
  account_id       = data.aws_caller_identity.current.account_id
  bucket_raw       = data.terraform_remote_state.storage.outputs.bucket_raw
  bucket_processed = data.terraform_remote_state.storage.outputs.bucket_processed
  bucket_arns      = data.terraform_remote_state.storage.outputs.bucket_arns
}
