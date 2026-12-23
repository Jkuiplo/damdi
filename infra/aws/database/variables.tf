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

variable "instance_class" {
  description = "Database server size. db.t4g.micro: 2 vCPU (burstable), 1 GB RAM, the smallest."
  type        = string
  default     = "db.t4g.micro"
}

variable "storage_gb" {
  type    = number
  default = 20
}

variable "multi_az" {
  description = "Standby replica in a second availability zone with automatic failover."
  type        = bool
  default     = true
}
