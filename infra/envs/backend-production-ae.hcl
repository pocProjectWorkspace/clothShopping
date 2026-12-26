# terraform init -backend-config=../envs/backend-production-ae.hcl
# The bucket and table come from infra/bootstrap, applied once per account and region.
bucket         = "kapda-terraform-state-prod-me-central-1"
key            = "stack/production-ae.tfstate"
region         = "me-central-1"
dynamodb_table = "kapda-terraform-locks-prod"
encrypt        = true
