# Free TLS certificate from AWS Certificate Manager for the app's hostname. ACM proves you own
# the name by asking for a special DNS record; Terraform writes it into the zone, and ACM keeps
# it to renew the certificate automatically every year.

resource "aws_acm_certificate" "app" {
  domain_name       = local.hostname
  validation_method = "DNS"

  lifecycle {
    create_before_destroy = true # a replacement certificate exists before the old one goes
  }
}

resource "aws_route53_record" "validation" {
  for_each = {
    for o in aws_acm_certificate.app.domain_validation_options : o.domain_name => o
  }
  zone_id         = aws_route53_zone.app.zone_id
  name            = each.value.resource_record_name
  type            = each.value.resource_record_type
  records         = [each.value.resource_record_value]
  ttl             = 300
  allow_overwrite = true
}

# Waits until ACM has seen the record and issued the certificate. That only works once the
# registrar delegates the subdomain to this zone (guide, step 2): otherwise it waits up to 75 min.
resource "aws_acm_certificate_validation" "app" {
  certificate_arn         = aws_acm_certificate.app.arn
  validation_record_fqdns = [for r in aws_route53_record.validation : r.fqdn]
}
