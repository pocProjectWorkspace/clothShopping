locals {
  container_ports = { api = 4000, web = 3000, admin = 3100 }
  origin_domain   = "origin.${var.site_domain}"

  # Settings the API reads (docs/07 7.2). Partner modes are live in every deployed environment;
  # staging holds sandbox keys in the same secrets.
  api_environment = {
    NODE_ENV          = "production"
    PORT              = "4000"
    LOG_LEVEL         = "info"
    MARKET_DEFAULT    = var.market
    MARKET_HOSTS      = "${var.api_domain}=${var.market}"
    TRUST_PROXY       = "2" # CloudFront, then the load balancer
    CORS_ORIGINS      = "https://${var.site_domain},https://${var.admin_domain}"
    PUBLIC_API_URL    = "https://${var.api_domain}"
    WEB_URL           = "https://${var.site_domain}"
    ADMIN_URL         = "https://${var.admin_domain}"
    MEDIA_STORAGE     = "s3"
    S3_BUCKET_MEDIA   = module.storage.media_bucket
    S3_BUCKET_PRIVATE = module.storage.private_bucket
    CDN_URL           = "https://${var.cdn_domain}"
    AWS_REGION        = var.aws_region
    QUEUE_PREFIX      = "bull"
    PAYMENT_MODE      = "live"
    COURIER_MODE      = "live"
    SMS_MODE          = "live"
    WHATSAPP_MODE     = "live"
    EMAIL_MODE        = "live"
    PUSH_MODE         = "off"
    # The collector sidecar (modules/service) receives the API's traces here.
    OTEL_EXPORTER_OTLP_ENDPOINT = "http://localhost:4318"
  }
  sync_environment = merge(
    { CATALOGUE_SYNC_ROLE = var.catalogue_sync_role },
    var.catalogue_sync_target_url == null ? {} : { CATALOGUE_SYNC_TARGET_URL = var.catalogue_sync_target_url },
    var.catalogue_sync_media_origin == null ? {} : { CATALOGUE_SYNC_MEDIA_ORIGIN = var.catalogue_sync_media_origin },
  )

  # Which partner secret holds each variable, per market (the names are the API's).
  partner_env = {
    IN = {
      RAZORPAY_KEY_ID            = "payment"
      RAZORPAY_KEY_SECRET        = "payment"
      RAZORPAY_WEBHOOK_SECRET    = "payment"
      SHIPROCKET_EMAIL           = "courier"
      SHIPROCKET_PASSWORD        = "courier"
      SHIPROCKET_PICKUP_POSTCODE = "courier"
      SHIPROCKET_PICKUP_LOCATION = "courier"
      SHIPROCKET_WEBHOOK_TOKEN   = "courier"
      MSG91_AUTH_KEY             = "sms"
      MSG91_TEMPLATE_ID          = "sms"
      MSG91_SENDER_ID            = "sms"
      MSG91_WHATSAPP_NUMBER      = "whatsapp"
      MSG91_WHATSAPP_TEMPLATE    = "whatsapp"
    }
    AE = {
      UAE_GATEWAY_URL            = "payment"
      UAE_GATEWAY_API_KEY        = "payment"
      UAE_GATEWAY_WEBHOOK_SECRET = "payment"
      UAE_COURIER_URL            = "courier"
      UAE_COURIER_API_KEY        = "courier"
      UAE_COURIER_WEBHOOK_SECRET = "courier"
      UAE_SMS_URL                = "sms"
      UAE_SMS_API_KEY            = "sms"
      UAE_SMS_SENDER_ID          = "sms"
      UAE_WHATSAPP_URL           = "whatsapp"
      UAE_WHATSAPP_API_KEY       = "whatsapp"
    }
  }
  common_partner_env = merge(
    {
      EMAIL_API_URL = "email"
      EMAIL_API_KEY = "email"
      EMAIL_FROM    = "email"
    },
    var.catalogue_sync_role == "off" ? {} : { CATALOGUE_SYNC_SECRET = "sync" },
    var.sentry_enabled ? { SENTRY_DSN = "observability" } : {},
  )

  # ECS reads one JSON key per variable: "<secret arn>:<key>::".
  api_secrets = merge(
    {
      DATABASE_URL       = "${module.database.secret_arn}:url::"
      REDIS_URL          = "${module.cache.secret_arn}:url::"
      OPENSEARCH_URL     = "${module.search.secret_arn}:url::"
      JWT_SECRET         = "${module.secrets.keys_secret_arn}:JWT_SECRET::"
      JWT_REFRESH_SECRET = "${module.secrets.keys_secret_arn}:JWT_REFRESH_SECRET::"
      OTP_SECRET         = "${module.secrets.keys_secret_arn}:OTP_SECRET::"
      TOTP_SECRET_KEY    = "${module.secrets.keys_secret_arn}:TOTP_SECRET_KEY::"
    },
    {
      for k, secret in merge(local.partner_env[var.market], local.common_partner_env) :
      k => "${module.secrets.partner_secret_arns[secret]}:${k}::"
    },
  )
  api_secret_arns = concat(
    [module.database.secret_arn, module.cache.secret_arn, module.search.secret_arn, module.secrets.keys_secret_arn],
    values(module.secrets.partner_secret_arns),
  )
}

resource "random_password" "origin_verify" {
  length  = 40
  special = false
}

resource "aws_sns_topic" "alarms" {
  name = "${local.name}-alarms"
}

resource "aws_sns_topic_subscription" "alarm_email" {
  count = var.alarm_email == null ? 0 : 1

  topic_arn = aws_sns_topic.alarms.arn
  protocol  = "email"
  endpoint  = var.alarm_email
}

module "cluster" {
  source = "../modules/cluster"

  name              = local.name
  vpc_id            = module.network.vpc_id
  public_subnet_ids = module.network.public_subnet_ids
  hosted_zone_id    = var.hosted_zone_id
  origin_domain     = local.origin_domain
  origin_verify     = random_password.origin_verify.result
  services          = keys(local.container_ports)
  use_fargate_spot  = var.use_fargate_spot
}

# The API reads and writes product images, invoices, labels and return photos.
data "aws_iam_policy_document" "api_task" {
  statement {
    actions   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
    resources = ["${module.storage.media_bucket_arn}/*", "${module.storage.private_bucket_arn}/*"]
  }

  statement {
    actions   = ["s3:ListBucket"]
    resources = [module.storage.media_bucket_arn, module.storage.private_bucket_arn]
  }
}

module "api" {
  source = "../modules/service"

  name               = local.name
  service            = "api"
  cluster_arn        = module.cluster.cluster_arn
  cluster_name       = module.cluster.cluster_name
  capacity_provider  = module.cluster.capacity_provider
  image              = "${module.cluster.repository_urls["api"]}:${var.image_tag}"
  container_port     = local.container_ports.api
  cpu                = var.services["api"].cpu
  memory             = var.services["api"].memory
  desired_count      = var.services["api"].desired
  min_count          = var.services["api"].min
  max_count          = var.services["api"].max
  subnet_ids         = module.network.private_subnet_ids
  security_group_ids = [aws_security_group.app.id]
  vpc_id             = module.network.vpc_id
  listener_arn       = module.cluster.https_listener_arn
  listener_priority  = 10
  host               = var.api_domain
  origin_verify      = random_password.origin_verify.result
  health_check_path  = "/v1/health"
  environment        = merge(local.api_environment, local.sync_environment)
  secrets            = local.api_secrets
  secret_arns        = local.api_secret_arns
  task_policy_json   = data.aws_iam_policy_document.api_task.json
  otel_collector     = true
  alb_arn_suffix     = module.cluster.alb_arn_suffix
  alarm_topic_arn    = aws_sns_topic.alarms.arn
  log_retention_days = var.log_retention_days
}

# NEXT_PUBLIC_* values are baked into the images per market by the deploy pipeline (T6.5).
module "web" {
  source = "../modules/service"

  name               = local.name
  service            = "web"
  cluster_arn        = module.cluster.cluster_arn
  cluster_name       = module.cluster.cluster_name
  capacity_provider  = module.cluster.capacity_provider
  image              = "${module.cluster.repository_urls["web"]}:${var.image_tag}"
  container_port     = local.container_ports.web
  cpu                = var.services["web"].cpu
  memory             = var.services["web"].memory
  desired_count      = var.services["web"].desired
  min_count          = var.services["web"].min
  max_count          = var.services["web"].max
  subnet_ids         = module.network.private_subnet_ids
  security_group_ids = [aws_security_group.app.id]
  vpc_id             = module.network.vpc_id
  listener_arn       = module.cluster.https_listener_arn
  listener_priority  = 20
  host               = var.site_domain
  origin_verify      = random_password.origin_verify.result
  health_check_path  = "/"
  environment = {
    NODE_ENV = "production"
    HOSTNAME = "0.0.0.0"
    PORT     = tostring(local.container_ports.web)
    API_URL  = "https://${var.api_domain}"
  }
  alb_arn_suffix                = module.cluster.alb_arn_suffix
  alarm_topic_arn               = aws_sns_topic.alarms.arn
  p95_latency_threshold_seconds = 1
  log_retention_days            = var.log_retention_days
}

module "admin" {
  source = "../modules/service"

  name               = local.name
  service            = "admin"
  cluster_arn        = module.cluster.cluster_arn
  cluster_name       = module.cluster.cluster_name
  capacity_provider  = module.cluster.capacity_provider
  image              = "${module.cluster.repository_urls["admin"]}:${var.image_tag}"
  container_port     = local.container_ports.admin
  cpu                = var.services["admin"].cpu
  memory             = var.services["admin"].memory
  desired_count      = var.services["admin"].desired
  min_count          = var.services["admin"].min
  max_count          = var.services["admin"].max
  subnet_ids         = module.network.private_subnet_ids
  security_group_ids = [aws_security_group.app.id]
  vpc_id             = module.network.vpc_id
  listener_arn       = module.cluster.https_listener_arn
  listener_priority  = 30
  host               = var.admin_domain
  origin_verify      = random_password.origin_verify.result
  health_check_path  = "/login"
  environment = {
    NODE_ENV = "production"
    HOSTNAME = "0.0.0.0"
    PORT     = tostring(local.container_ports.admin)
    API_URL  = "https://${var.api_domain}"
  }
  alb_arn_suffix                = module.cluster.alb_arn_suffix
  alarm_topic_arn               = aws_sns_topic.alarms.arn
  p95_latency_threshold_seconds = 1
  log_retention_days            = var.log_retention_days
}

module "edge" {
  source = "../modules/edge"

  providers = {
    aws           = aws
    aws.us_east_1 = aws.us_east_1
  }

  name                              = local.name
  hosted_zone_id                    = var.hosted_zone_id
  site_domain                       = var.site_domain
  admin_domain                      = var.admin_domain
  api_domain                        = var.api_domain
  cdn_domain                        = var.cdn_domain
  origin_domain                     = local.origin_domain
  origin_verify                     = random_password.origin_verify.result
  media_bucket                      = module.storage.media_bucket
  media_bucket_arn                  = module.storage.media_bucket_arn
  media_bucket_regional_domain_name = module.storage.media_bucket_regional_domain_name
  waf_rate_limit                    = var.waf_rate_limit

  depends_on = [module.cluster]
}

# GitHub Actions assumes this role from the stack's environment (staging-in, production-ae, ...)
# to push images and roll the services forward (.github/workflows/deploy.yml).
module "deploy_role" {
  source = "../modules/deploy-role"

  name                 = local.name
  github_repository    = var.github_repository
  github_environment   = "${var.environment}-${lower(var.market)}"
  create_oidc_provider = var.create_github_oidc_provider
  repository_arns      = module.cluster.repository_arns
  cluster_arn          = module.cluster.cluster_arn
  passable_role_arns = [
    module.api.execution_role_arn,
    module.api.task_role_arn,
    module.web.execution_role_arn,
    module.web.task_role_arn,
    module.admin.execution_role_arn,
    module.admin.task_role_arn,
  ]
}
