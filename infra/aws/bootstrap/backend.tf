# Where this stack keeps its own state: in the bucket it creates (see the guide, step 4).
# The bucket name etc. come from ../backend.hcl:  terraform init -backend-config=../backend.hcl
# First run only: this file must be switched off, because the bucket does not exist yet.
terraform {
  backend "s3" {
    key = "bootstrap/terraform.tfstate"
  }
}
