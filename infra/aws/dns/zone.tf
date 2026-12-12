# DNS for aws.<domain>, hosted in Route 53. Your registrar keeps the domain itself and
# *delegates* this one subdomain to AWS with four NS records (see the guide). Later,
# yandex.<domain> can be delegated to Yandex Cloud DNS the same way.
# Kept between sessions: $0.50 a month. external-dns (Phase 6) writes the app's record here.

locals {
  hostname = "${var.subdomain}.${var.domain}"
}

resource "aws_route53_zone" "app" {
  name    = local.hostname
  comment = "Dämdi on AWS (delegated from the registrar)"

  # Course project: `terraform destroy` at the end of the course may delete the zone even if
  # external-dns left records in it.
  force_destroy = true
}
