terraform {
  required_providers {
    aws    = { source = "hashicorp/aws" }
    random = { source = "hashicorp/random" }
  }
}

# The API's own keys (token signing, OTP hashing, TOTP secret encryption) are generated here
# and rotated by tainting the random_password (docs/07: every 90 days).
resource "random_password" "keys" {
  for_each = toset(["JWT_SECRET", "JWT_REFRESH_SECRET", "OTP_SECRET", "TOTP_SECRET_KEY"])

  length  = 64
  special = false
}

resource "aws_secretsmanager_secret" "keys" {
  name                    = "${var.name}/app/keys"
  description             = "kapda API signing and encryption keys"
  recovery_window_in_days = var.deletion_protection ? 30 : 0
}

resource "aws_secretsmanager_secret_version" "keys" {
  secret_id     = aws_secretsmanager_secret.keys.id
  secret_string = jsonencode({ for k, p in random_password.keys : k => p.result })
}

# Partner credentials (docs/07 7.2) are created empty; operators put the values in with
# `aws secretsmanager put-secret-value`, so no live key ever passes through Terraform state.
resource "aws_secretsmanager_secret" "partner" {
  for_each = toset(var.partner_secret_names)

  name                    = "${var.name}/app/${each.key}"
  description             = "kapda ${each.key} credentials (filled by operators)"
  recovery_window_in_days = var.deletion_protection ? 30 : 0
}
