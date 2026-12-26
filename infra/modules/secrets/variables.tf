variable "name" {
  type = string
}

variable "partner_secret_names" {
  type = list(string)
}

variable "deletion_protection" {
  type = bool
}
