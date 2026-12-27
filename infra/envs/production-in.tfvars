environment = "production"
market      = "IN"
aws_region  = "ap-south-1"
vpc_cidr    = "10.50.0.0/16"

nat_gateway_count     = 2
db_instance_class     = "db.r6g.large"
db_multi_az           = true
db_allocated_storage  = 200
redis_node_type       = "cache.r6g.large"
redis_replicas        = 1
search_instance_type  = "r6g.large.search"
search_instance_count = 2
search_volume_size    = 100
deletion_protection   = true

# Production lives in its own AWS account (docs/07 7.1); its first stack creates the role.
create_opensearch_service_linked_role = true
create_github_oidc_provider           = true

# Domains (kapda is a placeholder brand). Put the Route53 zone id of the market's domain here.
hosted_zone_id = "REPLACE_WITH_ROUTE53_ZONE_ID"
site_domain    = "kapda.in"
admin_domain   = "admin.kapda.in"
api_domain     = "api.kapda.in"
cdn_domain     = "cdn.kapda.in"

# The India stack is the catalogue's source; it publishes to the UAE API.
catalogue_sync_role       = "source"
catalogue_sync_target_url = "https://api.kapda.ae"

use_fargate_spot = false
services = {
  api   = { cpu = 1024, memory = 2048, desired = 2, min = 2, max = 8 }
  web   = { cpu = 1024, memory = 2048, desired = 2, min = 2, max = 8 }
  admin = { cpu = 512, memory = 1024, desired = 1, min = 1, max = 2 }
}
log_retention_days = 90
