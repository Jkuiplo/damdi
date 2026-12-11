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

variable "vpc_cidr" {
  description = "Address range of the whole VPC (65,536 addresses)."
  type        = string
  default     = "10.20.0.0/16"
}

variable "zones" {
  description = "Availability zones to use. EKS and RDS need at least two."
  type        = list(string)
  default     = ["ap-southeast-2a", "ap-southeast-2b"]
}

variable "cluster_name" {
  description = "EKS cluster name (Phase 5). Subnets are tagged with it so the cluster can use them."
  type        = string
  default     = "damdi"
}
