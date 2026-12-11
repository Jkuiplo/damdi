# The private network. Nothing gets in or out unless a gateway and a route allow it.
resource "aws_vpc" "main" {
  cidr_block           = var.vpc_cidr
  enable_dns_support   = true # instances can resolve names (needed by EKS and RDS)
  enable_dns_hostnames = true # instances get DNS names; RDS endpoints resolve inside the VPC

  tags = { Name = var.name }
}

locals {
  # Address plan (cidrsubnet(range, extra bits, number)):
  #   public  /24 (256 addresses):   10.20.0.0/24,  10.20.1.0/24   for load balancers and the NAT
  #   private /20 (4,096 addresses): 10.20.16.0/20, 10.20.32.0/20  for nodes, pods, the database
  # Private is large because on AWS every Kubernetes pod gets its own VPC address.
  public_cidrs  = [for i, _ in var.zones : cidrsubnet(var.vpc_cidr, 8, i)]
  private_cidrs = [for i, _ in var.zones : cidrsubnet(var.vpc_cidr, 4, i + 1)]
}

# Public subnets: their route table sends 0.0.0.0/0 to the Internet Gateway.
resource "aws_subnet" "public" {
  count                   = length(var.zones)
  vpc_id                  = aws_vpc.main.id
  availability_zone       = var.zones[count.index]
  cidr_block              = local.public_cidrs[count.index]
  map_public_ip_on_launch = false # nothing here gets a public IP unless it asks (ALB, NAT do)

  tags = {
    Name                                        = "${var.name}-public-${var.zones[count.index]}"
    Tier                                        = "public"
    "kubernetes.io/role/elb"                    = "1" # internet-facing load balancers go here
    "kubernetes.io/cluster/${var.cluster_name}" = "shared"
  }
}

# Private subnets: no route from the internet; outgoing traffic leaves through the NAT.
resource "aws_subnet" "private" {
  count             = length(var.zones)
  vpc_id            = aws_vpc.main.id
  availability_zone = var.zones[count.index]
  cidr_block        = local.private_cidrs[count.index]

  tags = {
    Name                                        = "${var.name}-private-${var.zones[count.index]}"
    Tier                                        = "private"
    "kubernetes.io/role/internal-elb"           = "1" # internal load balancers go here
    "kubernetes.io/cluster/${var.cluster_name}" = "shared"
  }
}
