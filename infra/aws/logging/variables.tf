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

variable "alert_email" {
  description = "Where alarms are emailed. Set it in terraform.tfvars (git-ignored)."
  type        = string
}

variable "retention_days" {
  description = "Logs older than this are deleted (CloudWatch charges for stored logs)."
  type        = number
  default     = 7
}

variable "error_threshold" {
  description = "Alarm when more ERROR lines than this arrive within 5 minutes."
  type        = number
  default     = 5
}

variable "dashboard_minutes" {
  description = "Default CloudWatch time range in minutes. Use 15 for a live demo."
  type        = number
  default     = 180
  validation {
    condition     = contains([15, 30, 60, 180], var.dashboard_minutes)
    error_message = "Choose 15, 30, 60 or 180 minutes."
  }
}
