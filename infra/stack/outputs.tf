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

output "keys_secret_arn" {
  value = module.secrets.keys_secret_arn
}

output "partner_secret_arns" {
  value = module.secrets.partner_secret_arns
}

output "cluster_name" {
  value = module.cluster.cluster_name
}

output "repository_urls" {
  description = "ECR repositories the deploy pipeline pushes to."
  value       = module.cluster.repository_urls
}

output "service_names" {
  value = {
    api   = module.api.service_name
    web   = module.web.service_name
    admin = module.admin.service_name
  }
}

output "app_distribution_id" {
  description = "CloudFront distribution for the site, console and API (invalidate after a web deploy)."
  value       = module.edge.app_distribution_id
}

output "media_distribution_id" {
  value = module.edge.media_distribution_id
}

output "alarm_topic_arn" {
  value = aws_sns_topic.alarms.arn
}

output "deploy_role_arn" {
  description = "Put this in the GitHub environment's AWS_DEPLOY_ROLE_ARN secret."
  value       = module.deploy_role.role_arn
}

output "dashboard_name" {
  value = aws_cloudwatch_dashboard.this.dashboard_name
}
