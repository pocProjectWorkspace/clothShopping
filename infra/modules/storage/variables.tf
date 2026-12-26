variable "name" {
  type = string
}

variable "deletion_protection" {
  description = "Keep buckets with objects from being destroyed (production)."
  type        = bool
}
