locals {
  env_short = var.environment == "production" ? "prod" : "stg"
  # kapda-stg-in, kapda-prod-ae: short enough for every AWS name limit used here.
  name = lower("kapda-${local.env_short}-${var.market}")

  tags = merge(
    {
      Project     = "kapda"
      Environment = var.environment
      Market      = var.market
      ManagedBy   = "terraform"
    },
    var.extra_tags,
  )
}
