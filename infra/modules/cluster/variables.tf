variable "name" {
  type = string
}

variable "vpc_id" {
  type = string
}

variable "public_subnet_ids" {
  type = list(string)
}

variable "hosted_zone_id" {
  description = "Route53 zone that holds the origin record and the certificate validation records."
  type        = string
}

variable "origin_domain" {
  description = "Hostname CloudFront uses to reach the load balancer, e.g. origin.kapda.in."
  type        = string
}

variable "origin_verify" {
  description = "Value of the X-Origin-Verify header CloudFront adds; the listener refuses requests without it."
  type        = string
  sensitive   = true
}

variable "services" {
  type = list(string)
}

variable "use_fargate_spot" {
  type = bool
}
