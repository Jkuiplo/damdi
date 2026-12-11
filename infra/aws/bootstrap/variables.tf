variable "region" {
  description = "The project's Region. The new AWS sign-up experience fixes it per project."
  type        = string
  default     = "ap-southeast-2"
}

variable "budget_email" {
  description = "Where budget alerts go. Set it in terraform.tfvars (git-ignored)."
  type        = string
}

variable "budget_limit_usd" {
  description = "Monthly budget in USD, measured before credits."
  type        = number
  default     = 100
}
