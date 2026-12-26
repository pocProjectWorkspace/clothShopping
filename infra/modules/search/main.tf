terraform {
  required_providers {
    aws    = { source = "hashicorp/aws" }
    random = { source = "hashicorp/random" }
  }
}

data "aws_region" "current" {}
data "aws_caller_identity" "current" {}

resource "aws_iam_service_linked_role" "opensearch" {
  count = var.create_service_linked_role ? 1 : 0

  aws_service_name = "opensearchservice.amazonaws.com"
}

# Fine-grained access control wants upper and lower case, a digit and a symbol.
resource "random_password" "master" {
  length           = 32
  special          = true
  override_special = "!#%^*-_=+"
  min_upper        = 1
  min_lower        = 1
  min_numeric      = 1
  min_special      = 1
}

resource "aws_secretsmanager_secret" "master" {
  name                    = "${var.name}/opensearch/master"
  description             = "kapda OpenSearch master user and URL"
  recovery_window_in_days = var.deletion_protection ? 30 : 0
}

resource "aws_secretsmanager_secret_version" "master" {
  secret_id = aws_secretsmanager_secret.master.id
  secret_string = jsonencode({
    username = "kapda"
    password = random_password.master.result
    url      = "https://kapda:${random_password.master.result}@${aws_opensearch_domain.this.endpoint}"
  })
}

resource "aws_security_group" "this" {
  name        = "${var.name}-search"
  description = "OpenSearch from the application"
  vpc_id      = var.vpc_id

  ingress {
    description     = "HTTPS from the app"
    from_port       = 443
    to_port         = 443
    protocol        = "tcp"
    security_groups = var.client_security_group_ids
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = { Name = "${var.name}-search" }
}

data "aws_iam_policy_document" "access" {
  statement {
    effect    = "Allow"
    actions   = ["es:*"]
    resources = ["arn:aws:es:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:domain/${var.name}-search/*"]

    principals {
      type        = "AWS"
      identifiers = ["*"]
    }
  }
}

# The product indexes per market (docs/05). Reachable only inside the VPC, over TLS, with the
# master user from Secrets Manager.
resource "aws_opensearch_domain" "this" {
  domain_name    = "${var.name}-search"
  engine_version = var.engine_version

  cluster_config {
    instance_type          = var.instance_type
    instance_count         = var.instance_count
    zone_awareness_enabled = var.instance_count > 1

    dynamic "zone_awareness_config" {
      for_each = var.instance_count > 1 ? [1] : []
      content {
        availability_zone_count = 2
      }
    }
  }

  ebs_options {
    ebs_enabled = true
    volume_type = "gp3"
    volume_size = var.volume_size
  }

  vpc_options {
    subnet_ids         = var.instance_count > 1 ? slice(var.subnet_ids, 0, 2) : [var.subnet_ids[0]]
    security_group_ids = [aws_security_group.this.id]
  }

  encrypt_at_rest {
    enabled = true
  }

  node_to_node_encryption {
    enabled = true
  }

  domain_endpoint_options {
    enforce_https       = true
    tls_security_policy = "Policy-Min-TLS-1-2-2019-07"
  }

  advanced_security_options {
    enabled                        = true
    internal_user_database_enabled = true

    master_user_options {
      master_user_name     = "kapda"
      master_user_password = random_password.master.result
    }
  }

  software_update_options {
    auto_software_update_enabled = true
  }

  access_policies = data.aws_iam_policy_document.access.json

  tags = { Name = "${var.name}-search" }

  depends_on = [aws_iam_service_linked_role.opensearch]
}
