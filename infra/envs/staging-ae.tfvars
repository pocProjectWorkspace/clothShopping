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
