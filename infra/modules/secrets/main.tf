terraform {
  required_providers {
    aws    = { source = "hashicorp/aws" }
    random = { source = "hashicorp/random" }
  }
}

# Signing keys are generated here and rotated by tainting (docs/07: every 90 days).
resource "random_password" "jwt" {
  length  = 64
  special = false
}

resource "random_password" "jwt_refresh" {
  length  = 64
  special = false
}

resource "aws_secretsmanager_secret" "jwt" {
  name                    = "${var.name}/app/jwt"
  description             = "kapda access and refresh token signing secrets"
  recovery_window_in_days = var.deletion_protection ? 30 : 0
}

resource "aws_secretsmanager_secret_version" "jwt" {
  secret_id = aws_secretsmanager_secret.jwt.id
  secret_string = jsonencode({
    JWT_SECRET         = random_password.jwt.result
    JWT_REFRESH_SECRET = random_password.jwt_refresh.result
  })
}

# Partner credentials (docs/07 7.2) are created empty; operators put the values in with
# `aws secretsmanager put-secret-value`, so no live key ever passes through Terraform state.
resource "aws_secretsmanager_secret" "partner" {
  for_each = toset(var.partner_secret_names)

  name                    = "${var.name}/app/${each.key}"
  description             = "kapda ${each.key} credentials (filled by operators)"
  recovery_window_in_days = var.deletion_protection ? 30 : 0
}
