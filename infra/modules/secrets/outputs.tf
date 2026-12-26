output "jwt_secret_arn" {
  value = aws_secretsmanager_secret.jwt.arn
}

output "partner_secret_arns" {
  value = { for k, s in aws_secretsmanager_secret.partner : k => s.arn }
}
