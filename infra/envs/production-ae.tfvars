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
