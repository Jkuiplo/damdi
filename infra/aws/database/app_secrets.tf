# The app's own secrets, generated here and kept in Secrets Manager as one JSON secret "damdi/app".
# scripts/cloud/deploy.sh copies them into a Kubernetes Secret; nobody types or sees them.
# (Generated values are also in this stack's Terraform state, which is why the state bucket is
# private and encrypted.) New values every session: the database is new every session too.

resource "random_password" "jwt" {
  length  = 48 # HS256 key shared by the three services; must be at least 32 bytes
  special = false
}

resource "random_password" "db" {
  for_each = toset(["restaurant", "order", "courier"])
  length   = 32
  special  = false # safe in JDBC URLs, env files and shells
}

resource "aws_secretsmanager_secret" "app" {
  name        = "${var.name}/app"
  description = "Dämdi app secrets: JWT key and the three service database passwords"

  # Delete at once on destroy. The default keeps a deleted secret 30 days, and the next session's
  # apply would then fail because the name "damdi/app" is still taken.
  recovery_window_in_days = 0
}

resource "aws_secretsmanager_secret_version" "app" {
  secret_id = aws_secretsmanager_secret.app.id
  secret_string = jsonencode({
    JWT_SECRET             = random_password.jwt.result
    RESTAURANT_DB_PASSWORD = random_password.db["restaurant"].result
    ORDER_DB_PASSWORD      = random_password.db["order"].result
    COURIER_DB_PASSWORD    = random_password.db["courier"].result
  })
}
