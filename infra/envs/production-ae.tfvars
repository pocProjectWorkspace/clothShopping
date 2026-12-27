environment = "production"
market      = "AE"
aws_region  = "me-central-1"
vpc_cidr    = "10.51.0.0/16"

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

create_opensearch_service_linked_role = false
create_github_oidc_provider           = false

# Domains (kapda is a placeholder brand). Put the Route53 zone id of the market's domain here.
hosted_zone_id = "REPLACE_WITH_ROUTE53_ZONE_ID"
site_domain    = "kapda.ae"
admin_domain   = "admin.kapda.ae"
api_domain     = "api.kapda.ae"
cdn_domain     = "cdn.kapda.ae"

# The UAE stack receives the catalogue and copies images from the India CDN.
catalogue_sync_role         = "target"
catalogue_sync_media_origin = "https://cdn.kapda.in"

use_fargate_spot = false
services = {
  api   = { cpu = 1024, memory = 2048, desired = 2, min = 2, max = 8 }
  web   = { cpu = 1024, memory = 2048, desired = 2, min = 2, max = 8 }
  admin = { cpu = 512, memory = 1024, desired = 1, min = 1, max = 2 }
}
log_retention_days = 90
