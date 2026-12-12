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

variable "min_confidence" {
  description = "How sure (0-100) Rekognition must be that a delivery label is in the photo."
  type        = number
  default     = 70
}
