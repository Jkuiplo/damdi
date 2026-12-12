provider "aws" {
  region = var.region

  default_tags {
    tags = {
      Project   = "damdi"
      Env       = "aws-course"
      ManagedBy = "terraform"
      Stack     = "serverless"
    }
  }
}
