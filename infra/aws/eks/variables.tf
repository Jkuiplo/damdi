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

variable "kubernetes_version" {
  description = "EKS Kubernetes version (EKS default in December 2026)."
  type        = string
  default     = "1.37"
}

variable "node_instance_type" {
  description = <<-EOT
    Worker server size. The free plan only launches "Free Tier eligible" types
    (aws ec2 describe-instance-types --filters Name=free-tier-eligible,Values=true).
    m7i-flex.large = 2 vCPU, 8 GB, ~$0.12/h in Sydney: room for the 3 Java services (~2 GB) and
    the cluster's own pods on one server. c7i-flex.large = 2 vCPU, 4 GB, ~$0.11/h each.
  EOT
  type        = string
  default     = "m7i-flex.large"
}

variable "node_count" {
  description = "How many worker servers. 2 keeps the app up if a server dies and leaves room for autoscaled pods; 1 saves money."
  type        = number
  default     = 2
}

variable "node_capacity_type" {
  description = "ON_DEMAND, or SPOT (~60-70 % cheaper, but AWS may take a server back at 2 minutes' notice)."
  type        = string
  default     = "ON_DEMAND"
}

variable "api_allowed_cidrs" {
  description = "Who may reach the cluster's API endpoint (kubectl). Every request still needs a valid IAM identity."
  type        = list(string)
  default     = ["0.0.0.0/0"]
}

variable "namespace" {
  description = "Kubernetes namespace of the app (the Helm release lives there)."
  type        = string
  default     = "damdi"
}
