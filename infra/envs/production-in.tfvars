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
