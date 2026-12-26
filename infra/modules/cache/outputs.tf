output "primary_endpoint_address" {
  value = aws_elasticache_replication_group.this.primary_endpoint_address
}

output "secret_arn" {
  value = aws_secretsmanager_secret.auth.arn
}

output "security_group_id" {
  value = aws_security_group.this.id
}
