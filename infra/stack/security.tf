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
