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
  description = "owner/name of the GitHub repository allowed to deploy."
  type        = string
  default     = "Jkuiplo/damdi"
}

variable "deploy_branch" {
  description = "Only workflow runs on this branch may take the role."
  type        = string
  default     = "main"
}
