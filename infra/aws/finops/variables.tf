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
  description = "Where budget and anomaly emails go. Set it in terraform.tfvars (git-ignored)."
  type        = string
}

variable "daily_budget_usd" {
  description = "A normal session costs ~$1-3; a forgotten stack ~$8.70/day."
  type        = number
  default     = 5
}

variable "anomaly_threshold_usd" {
  description = "Email about a cost anomaly once its impact reaches this many dollars."
  type        = number
  default     = 2
}

variable "leftovers_check_time" {
  description = "When the evening check runs (cron: minute hour day month weekday year), in leftovers_timezone."
  type        = string
  default     = "cron(0 23 * * ? *)"
}

variable "leftovers_timezone" {
  type    = string
  default = "Asia/Almaty"
}
