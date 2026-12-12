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

variable "cors_allowed_origins" {
  description = "Web origins allowed to upload/download with presigned URLs. Phase 6 narrows this to the app's domain."
  type        = list(string)
  default     = ["*"]
}

variable "images_to_keep" {
  description = "ECR keeps only the newest N images per repository (FinOps)."
  type        = number
  default     = 5
}
