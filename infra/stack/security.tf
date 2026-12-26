# The security group the ECS tasks run in (T6.3b attaches the services). Data stores admit only
# this group, so nothing in the VPC reaches Postgres, Redis or OpenSearch unless it is the app.
resource "aws_security_group" "app" {
  name        = "${local.name}-app"
  description = "kapda application tasks"
  vpc_id      = module.network.vpc_id

  egress {
    description = "Anywhere (partners, AWS APIs through endpoints)"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = { Name = "${local.name}-app" }
}

# The load balancer reaches each service on its container port.
resource "aws_security_group_rule" "app_from_alb" {
  for_each = local.container_ports

  type                     = "ingress"
  description              = "${each.key} from the load balancer"
  from_port                = each.value
  to_port                  = each.value
  protocol                 = "tcp"
  security_group_id        = aws_security_group.app.id
  source_security_group_id = module.cluster.alb_security_group_id
}
