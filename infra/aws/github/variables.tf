variable "region" {
  description = "The project's Region (fixed per project in the new AWS sign-up experience)."
  type        = string
  default     = "ap-southeast-2"
}

variable "name" {
  description = "Prefix for resource names."
  type        = string
  default     = "damdi"
}

variable "github_repository" {
  description = "Immutable GitHub OIDC owner@id/repository@id from the repository sub_claim_prefix."
  type        = string
  default     = "Jkuiplo@202567527/damdi@1487293920"
}

variable "deploy_branch" {
  description = "Only workflow runs on this branch may take the role."
  type        = string
  default     = "main"
}
