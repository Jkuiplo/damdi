# Read by the EKS stack (Phase 5): where the database is and where its admin password lives.

output "endpoint" {
  description = "Host name of the server (resolves to a private 10.20.x.x address)."
  value       = aws_db_instance.main.address
}

output "port" {
  value = aws_db_instance.main.port
}

output "admin_user" {
  value = aws_db_instance.main.username
}

output "admin_secret_arn" {
  description = "Secrets Manager secret holding the admin user's password (JSON: username, password)."
  value       = aws_db_instance.main.master_user_secret[0].secret_arn
}

output "security_group_id" {
  value = aws_security_group.postgres.id
}

output "app_secret_arn" {
  description = "Secrets Manager secret with JWT_SECRET and the three *_DB_PASSWORD values."
  value       = aws_secretsmanager_secret.app.arn
}

output "identifier" {
  description = "Server name for the aws rds CLI (failover demo)."
  value       = aws_db_instance.main.identifier
}
