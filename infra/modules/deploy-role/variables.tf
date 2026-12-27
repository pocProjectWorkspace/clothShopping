variable "name" {
  type = string
}

variable "github_repository" {
  description = "owner/repo whose workflows may assume the role."
  type        = string
}

variable "github_environment" {
  description = "GitHub environment name the deploy job runs in (the token's subject)."
  type        = string
}

variable "create_oidc_provider" {
  description = "Create the account-wide GitHub OIDC provider (once per AWS account)."
  type        = bool
  default     = false
}

variable "repository_arns" {
  type = list(string)
}

variable "cluster_arn" {
  type = string
}

variable "passable_role_arns" {
  description = "Task and execution roles the deploy may hand to ECS."
  type        = list(string)
}
