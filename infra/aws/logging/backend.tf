# State in the bootstrap bucket:  terraform init -backend-config=../backend.hcl
terraform {
  backend "s3" {
    key = "logging/terraform.tfstate"
  }
}
