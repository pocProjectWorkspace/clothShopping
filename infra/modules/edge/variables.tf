variable "name" {
  type = string
}

variable "hosted_zone_id" {
  type = string
}

variable "site_domain" {
  type = string
}

variable "admin_domain" {
  type = string
}

variable "api_domain" {
  type = string
}

variable "cdn_domain" {
  type = string
}

variable "origin_domain" {
  description = "The load balancer's hostname (cluster module)."
  type        = string
}

variable "origin_verify" {
  type      = string
  sensitive = true
}

variable "media_bucket" {
  type = string
}

variable "media_bucket_arn" {
  type = string
}

variable "media_bucket_regional_domain_name" {
  type = string
}

variable "waf_rate_limit" {
  description = "Requests per five minutes from one IP before the WAF blocks it."
  type        = number
  default     = 2000
}
