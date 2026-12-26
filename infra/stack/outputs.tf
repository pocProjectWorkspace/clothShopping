output "vpc_id" {
  value = module.network.vpc_id
}

output "private_subnet_ids" {
  value = module.network.private_subnet_ids
}

output "public_subnet_ids" {
  value = module.network.public_subnet_ids
}

output "app_security_group_id" {
  value = aws_security_group.app.id
}

output "database_endpoint" {
  description = "host:port of the Postgres instance; DATABASE_URL is assembled by the service from this and the master secret."
  value       = module.database.endpoint
}

output "database_secret_arn" {
  value = module.database.secret_arn
}

output "redis_primary_endpoint" {
  value = module.cache.primary_endpoint_address
}

output "redis_secret_arn" {
  value = module.cache.secret_arn
}

output "search_endpoint" {
  value = module.search.endpoint
}

output "search_secret_arn" {
  value = module.search.secret_arn
}

output "media_bucket" {
  value = module.storage.media_bucket
}

output "private_bucket" {
  value = module.storage.private_bucket
}

output "jwt_secret_arn" {
  value = module.secrets.jwt_secret_arn
}

output "partner_secret_arns" {
  value = module.secrets.partner_secret_arns
}
