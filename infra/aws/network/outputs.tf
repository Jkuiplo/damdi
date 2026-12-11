# Later stacks read these from the state bucket (terraform_remote_state), e.g.
#   data.terraform_remote_state.network.outputs.private_subnet_ids

output "vpc_id" {
  value = aws_vpc.main.id
}

output "vpc_cidr" {
  value = aws_vpc.main.cidr_block
}

output "public_subnet_ids" {
  value = aws_subnet.public[*].id
}

output "private_subnet_ids" {
  value = aws_subnet.private[*].id
}

output "nat_public_ip" {
  description = "All outgoing traffic from the private subnets comes from this address."
  value       = aws_eip.nat.public_ip
}

output "cluster_name" {
  value = var.cluster_name
}
