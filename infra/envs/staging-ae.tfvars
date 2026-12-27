environment = "staging"
market      = "AE"
aws_region  = "me-central-1"
vpc_cidr    = "10.41.0.0/16"

nat_gateway_count     = 1
db_instance_class     = "db.t4g.medium"
db_multi_az           = false
db_allocated_storage  = 50
redis_node_type       = "cache.t4g.small"
redis_replicas        = 0
search_instance_type  = "t3.small.search"
search_instance_count = 1
search_volume_size    = 20
deletion_protection   = false

create_opensearch_service_linked_role = false
create_github_oidc_provider           = false

# Domains (kapda is a placeholder brand). Put the Route53 zone id of the market's domain here.
hosted_zone_id = "REPLACE_WITH_ROUTE53_ZONE_ID"
site_domain    = "staging.kapda.ae"
admin_domain   = "admin.staging.kapda.ae"
api_domain     = "api.staging.kapda.ae"
cdn_domain     = "cdn.staging.kapda.ae"

# The UAE stack receives the catalogue and copies images from the India CDN.
catalogue_sync_role         = "target"
catalogue_sync_media_origin = "https://cdn.staging.kapda.in"

use_fargate_spot = true
services = {
  api   = { cpu = 512, memory = 1024, desired = 1, min = 1, max = 2 }
  web   = { cpu = 512, memory = 1024, desired = 1, min = 1, max = 2 }
  admin = { cpu = 256, memory = 512, desired = 1, min = 1, max = 1 }
}
log_retention_days = 30
