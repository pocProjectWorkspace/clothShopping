module "network" {
  source = "../modules/network"

  name              = local.name
  cidr              = var.vpc_cidr
  az_count          = var.az_count
  nat_gateway_count = var.nat_gateway_count
}

module "database" {
  source = "../modules/database"

  name                      = local.name
  subnet_ids                = module.network.private_subnet_ids
  vpc_id                    = module.network.vpc_id
  client_security_group_ids = [aws_security_group.app.id]
  instance_class            = var.db_instance_class
  multi_az                  = var.db_multi_az
  allocated_storage         = var.db_allocated_storage
  deletion_protection       = var.deletion_protection
}

module "cache" {
  source = "../modules/cache"

  name                      = local.name
  subnet_ids                = module.network.private_subnet_ids
  vpc_id                    = module.network.vpc_id
  client_security_group_ids = [aws_security_group.app.id]
  node_type                 = var.redis_node_type
  replicas                  = var.redis_replicas
  deletion_protection       = var.deletion_protection
}

module "search" {
  source = "../modules/search"

  name                       = local.name
  subnet_ids                 = module.network.private_subnet_ids
  vpc_id                     = module.network.vpc_id
  client_security_group_ids  = [aws_security_group.app.id]
  instance_type              = var.search_instance_type
  instance_count             = var.search_instance_count
  volume_size                = var.search_volume_size
  deletion_protection        = var.deletion_protection
  create_service_linked_role = var.create_opensearch_service_linked_role
}

module "storage" {
  source = "../modules/storage"

  name                = local.name
  deletion_protection = var.deletion_protection
}

module "secrets" {
  source = "../modules/secrets"

  name                 = local.name
  partner_secret_names = var.partner_secret_names
  deletion_protection  = var.deletion_protection
}
