provider "aws" {
  region = var.region

  # Added to every resource this stack creates. Cost Explorer can group costs by these
  # tags (FinOps, Phase 10), and the console can filter by them.
  default_tags {
    tags = {
      Project   = "damdi"
      Env       = "aws-course"
      ManagedBy = "terraform"
      Stack     = "bootstrap"
    }
  }
}
