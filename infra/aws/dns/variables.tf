variable "region" {
  description = "The project's Region (fixed per project in the new AWS sign-up experience)."
  type        = string
  default     = "ap-southeast-2"
}

variable "domain" {
  description = "Your domain at the registrar (e.g. jkuiplo.xyz). Set it in terraform.tfvars."
  type        = string
}

variable "subdomain" {
  description = "The part delegated to AWS. The app is served at https://<subdomain>.<domain>."
  type        = string
  default     = "aws"
}
