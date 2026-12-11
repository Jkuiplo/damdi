# The VPC's door to the internet (both ways, for things with a public IP).
resource "aws_internet_gateway" "main" {
  vpc_id = aws_vpc.main.id
  tags   = { Name = var.name }
}

# NAT = "way out only". Private machines (nodes, pods) can call the internet (map router,
# Gemini, Docker Hub), but nobody on the internet can open a connection to them.
# It lives in a public subnet and needs a fixed public IP (Elastic IP).
# One NAT for both zones saves money; a production setup would put one in each zone.
# COSTS MONEY while it exists (~$0.06/h + $0.005/h for the IP): destroy after the session.
resource "aws_eip" "nat" {
  domain = "vpc"
  tags   = { Name = "${var.name}-nat" }
}

resource "aws_nat_gateway" "main" {
  allocation_id = aws_eip.nat.id
  subnet_id     = aws_subnet.public[0].id
  tags          = { Name = var.name }

  depends_on = [aws_internet_gateway.main] # the NAT itself goes out through the IGW
}

# Private path from the VPC to S3, free. Without it, S3 traffic from private subnets would
# go through the NAT and be charged per GB (delivery photos, menu pictures).
resource "aws_vpc_endpoint" "s3" {
  vpc_id            = aws_vpc.main.id
  service_name      = "com.amazonaws.${var.region}.s3"
  vpc_endpoint_type = "Gateway"
  route_table_ids   = [aws_route_table.private.id]
  tags              = { Name = "${var.name}-s3" }
}
