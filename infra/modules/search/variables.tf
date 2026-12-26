variable "name" {
  type = string
}

variable "vpc_id" {
  type = string
}

variable "subnet_ids" {
  type = list(string)
}

variable "client_security_group_ids" {
  type = list(string)
}

variable "instance_type" {
  type = string
}

variable "instance_count" {
  type = number
}

variable "volume_size" {
  type = number
}

variable "engine_version" {
  type    = string
  default = "OpenSearch_2.17"
}

variable "deletion_protection" {
  type = bool
}

variable "create_service_linked_role" {
  description = "Create the account-wide service-linked role OpenSearch needs for VPC domains (once per account)."
  type        = bool
  default     = false
}
