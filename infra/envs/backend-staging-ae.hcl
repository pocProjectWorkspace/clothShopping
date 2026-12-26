# terraform init -backend-config=../envs/backend-staging-ae.hcl
# The bucket and table come from infra/bootstrap, applied once per account and region.
bucket         = "kapda-terraform-state-stg-me-central-1"
key            = "stack/staging-ae.tfstate"
region         = "me-central-1"
dynamodb_table = "kapda-terraform-locks-stg"
encrypt        = true
