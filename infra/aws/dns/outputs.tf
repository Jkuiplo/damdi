output "hostname" {
  description = "The app's address."
  value       = local.hostname
}

output "zone_id" {
  value = aws_route53_zone.app.zone_id
}

output "name_servers" {
  description = "Enter these as NS records for the subdomain at your registrar (step 2 of the guide)."
  value       = aws_route53_zone.app.name_servers
}

output "certificate_arn" {
  description = "The issued certificate (the load balancer uses it for HTTPS)."
  value       = aws_acm_certificate_validation.app.certificate_arn
}
