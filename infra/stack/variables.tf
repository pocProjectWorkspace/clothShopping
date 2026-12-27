variable "environment" {
  description = "staging or production"
  type        = string
  validation {
    condition     = contains(["staging", "production"], var.environment)
    error_message = "environment must be staging or production."
  }
}

variable "market" {
  description = "Market served by this stack: IN or AE. One stack per market, in that market's region."
  type        = string
  validation {
    condition     = contains(["IN", "AE"], var.market)
    error_message = "market must be IN or AE."
  }
}

variable "aws_region" {
  description = "ap-south-1 for IN, me-central-1 for AE (docs/01: personal data stays in its market's region)."
  type        = string
}

variable "vpc_cidr" {
  type    = string
  default = "10.40.0.0/16"
}

variable "az_count" {
  description = "Availability zones to spread subnets over."
  type        = number
  default     = 2
}

variable "nat_gateway_count" {
  description = "1 shares a NAT gateway across zones (staging); az_count gives each zone its own (production)."
  type        = number
  default     = 1
}

variable "db_instance_class" {
  type    = string
  default = "db.t4g.medium"
}

variable "db_multi_az" {
  type    = bool
  default = false
}

variable "db_allocated_storage" {
  description = "Initial storage in GiB; storage autoscaling grows it to four times this."
  type        = number
  default     = 50
}

variable "redis_node_type" {
  type    = string
  default = "cache.t4g.small"
}

variable "redis_replicas" {
  description = "Read replicas. 0 is a single node (staging); 1 or more enables automatic failover across zones."
  type        = number
  default     = 0
}

variable "search_instance_type" {
  type    = string
  default = "t3.small.search"
}

variable "search_instance_count" {
  description = "1 for staging; 2 or more spreads the domain over zones."
  type        = number
  default     = 1
}

variable "search_volume_size" {
  description = "EBS volume per search node in GiB."
  type        = number
  default     = 20
}

variable "deletion_protection" {
  description = "Protects the database and keeps final snapshots and secret recovery windows (production)."
  type        = bool
  default     = false
}

variable "create_opensearch_service_linked_role" {
  description = "OpenSearch needs one service-linked role per AWS account for VPC domains. Set true on the first stack applied in an account, false on the others."
  type        = bool
  default     = false
}

variable "partner_secret_names" {
  description = "Partner credentials the API reads (docs/07 7.2). Created empty here; operators fill them with the AWS CLI, never through Terraform."
  type        = list(string)
  default = [
    "payment",       # RAZORPAY_* (IN) or UAE_GATEWAY_* (AE)
    "courier",       # SHIPROCKET_* (IN) or UAE_COURIER_* (AE)
    "sms",           # MSG91_AUTH_KEY (IN) or UAE_SMS_* (AE)
    "whatsapp",      # MSG91_WHATSAPP_* (IN) or UAE_WHATSAPP_* (AE)
    "email",         # EMAIL_API_URL, EMAIL_API_KEY, EMAIL_FROM
    "push",          # FCM_*, APNS_*
    "observability", # SENTRY_DSN, OTEL_EXPORTER_OTLP_ENDPOINT
    "sync"           # CATALOGUE_SYNC_SECRET, the same value on both stacks
  ]
}

variable "extra_tags" {
  type    = map(string)
  default = {}
}

variable "hosted_zone_id" {
  description = "Route53 hosted zone of the market's domain; holds every record the stack creates."
  type        = string
}

variable "site_domain" {
  description = "Shopper site, e.g. kapda.in or staging.kapda.in."
  type        = string
}

variable "admin_domain" {
  description = "Staff console, e.g. admin.kapda.in."
  type        = string
}

variable "api_domain" {
  description = "API, e.g. api.kapda.in."
  type        = string
}

variable "cdn_domain" {
  description = "Product images, e.g. cdn.kapda.in."
  type        = string
}

variable "image_tag" {
  description = "Image tag the services start from; the deploy pipeline (T6.5) registers later task definitions."
  type        = string
  default     = "bootstrap"
}

variable "use_fargate_spot" {
  description = "Run tasks on Fargate Spot (staging). Production stays on on-demand Fargate."
  type        = bool
  default     = false
}

variable "services" {
  description = "Size and count of each service."
  type = map(object({
    cpu     = number
    memory  = number
    desired = number
    min     = number
    max     = number
  }))
  default = {
    api   = { cpu = 512, memory = 1024, desired = 1, min = 1, max = 4 }
    web   = { cpu = 512, memory = 1024, desired = 1, min = 1, max = 4 }
    admin = { cpu = 256, memory = 512, desired = 1, min = 1, max = 2 }
  }
}

variable "waf_rate_limit" {
  description = "Requests per five minutes from one IP before the WAF blocks it."
  type        = number
  default     = 2000
}

variable "log_retention_days" {
  type    = number
  default = 30
}

variable "alarm_email" {
  description = "Address subscribed to the alarm topic, or null to wire alerting later (T6.6)."
  type        = string
  default     = null
}

variable "catalogue_sync_role" {
  description = "off, source (the India stack publishes catalogue changes) or target (the UAE stack receives them)."
  type        = string
  default     = "off"
  validation {
    condition     = contains(["off", "source", "target"], var.catalogue_sync_role)
    error_message = "catalogue_sync_role must be off, source or target."
  }
}

variable "catalogue_sync_target_url" {
  description = "The target stack's API URL, required when catalogue_sync_role is source."
  type        = string
  default     = null
}

variable "github_repository" {
  description = "owner/repo whose GitHub Actions deploy this stack (OIDC, no long-lived keys)."
  type        = string
  default     = "pocProjectWorkspace/clothShopping"
}

variable "create_github_oidc_provider" {
  description = "Create the GitHub OIDC provider in this AWS account. True on the first stack applied in an account, false on the others."
  type        = bool
  default     = false
}

variable "catalogue_sync_media_origin" {
  description = "The source stack's CDN origin, required when catalogue_sync_role is target."
  type        = string
  default     = null
}

variable "sentry_enabled" {
  description = "Read SENTRY_DSN from the observability secret (fill it first; ECS refuses a task whose secret key is missing)."
  type        = bool
  default     = false
}

variable "uptime_product_path" {
  description = "A product page the uptime check loads, e.g. /p/<slug> of a product that is live in this market."
  type        = string
  default     = "/p/mustard-embroidered-cotton-kurta-set"
}

variable "queue_backlog_threshold" {
  description = "Jobs waiting in one queue before the backlog alarm raises."
  type        = number
  default     = 100
}
