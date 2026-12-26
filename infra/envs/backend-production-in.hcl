# terraform init -backend-config=../envs/backend-production-in.hcl
# The bucket and table come from infra/bootstrap, applied once per account and region.
bucket         = "kapda-terraform-state-prod-ap-south-1"
key            = "stack/production-in.tfstate"
region         = "ap-south-1"
dynamodb_table = "kapda-terraform-locks-prod"
encrypt        = true
