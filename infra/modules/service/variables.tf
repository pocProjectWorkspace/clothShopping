variable "name" {
  description = "Stack name, e.g. kapda-stg-in."
  type        = string
}

variable "service" {
  description = "api, web or admin."
  type        = string
}

variable "cluster_arn" {
  type = string
}

variable "cluster_name" {
  type = string
}

variable "capacity_provider" {
  type = string
}

variable "image" {
  type = string
}

variable "container_port" {
  type = number
}

variable "cpu" {
  type = number
}

variable "memory" {
  type = number
}

variable "desired_count" {
  type = number
}

variable "min_count" {
  type = number
}

variable "max_count" {
  type = number
}

variable "subnet_ids" {
  type = list(string)
}

variable "security_group_ids" {
  type = list(string)
}

variable "vpc_id" {
  type = string
}

variable "listener_arn" {
  type = string
}

variable "listener_priority" {
  type = number
}

variable "host" {
  description = "Public hostname this service answers, matched on the forwarded Host header."
  type        = string
}

variable "origin_verify" {
  type      = string
  sensitive = true
}

variable "health_check_path" {
  type = string
}

variable "environment" {
  type    = map(string)
  default = {}
}

variable "secrets" {
  description = "Environment variable name to Secrets Manager valueFrom (arn:json-key::)."
  type        = map(string)
  default     = {}
}

variable "secret_arns" {
  description = "Secrets the execution role may read."
  type        = list(string)
  default     = []
}

variable "task_policy_json" {
  description = "IAM policy for the running container (S3 for the api), or null."
  type        = string
  default     = null
}

variable "alb_arn_suffix" {
  type = string
}

variable "alarm_topic_arn" {
  type = string
}

variable "p95_latency_threshold_seconds" {
  type    = number
  default = 0.3
}

variable "log_retention_days" {
  type    = number
  default = 30
}

variable "otel_collector" {
  description = "Run the AWS Distro for OpenTelemetry collector beside the container and forward its traces to X-Ray."
  type        = bool
  default     = false
}

variable "otel_collector_image" {
  type    = string
  default = "public.ecr.aws/aws-observability/aws-otel-collector:v0.43.1"
}

variable "cpu_alarm_threshold" {
  description = "Average CPU percent over 15 minutes that raises the service's CPU alarm."
  type        = number
  default     = 80
}
