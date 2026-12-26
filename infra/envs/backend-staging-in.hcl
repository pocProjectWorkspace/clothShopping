# terraform init -backend-config=../envs/backend-staging-in.hcl
# The bucket and table come from infra/bootstrap, applied once per account and region.
bucket         = "kapda-terraform-state-stg-ap-south-1"
key            = "stack/staging-in.tfstate"
region         = "ap-south-1"
dynamodb_table = "kapda-terraform-locks-stg"
encrypt        = true
