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

variable "node_type" {
  type = string
}

variable "replicas" {
  description = "Read replicas; 0 means one node and no automatic failover."
  type        = number
}

variable "engine_version" {
  type    = string
  default = "7.1"
}

variable "deletion_protection" {
  type = bool
}
