# kapda infrastructure

Terraform for the AWS stacks described in `docs/02-implementation-plan.md` and
`docs/07-production-readiness.md`. One stack serves one market in one environment, in that
market's region, so personal data never leaves it:

| Stack | Region | Variables | State |
| --- | --- | --- | --- |
| staging IN | ap-south-1 | `envs/staging-in.tfvars` | `envs/backend-staging-in.hcl` |
| staging AE | me-central-1 | `envs/staging-ae.tfvars` | `envs/backend-staging-ae.hcl` |
| production IN | ap-south-1 | `envs/production-in.tfvars` | `envs/backend-production-in.hcl` |
| production AE | me-central-1 | `envs/production-ae.tfvars` | `envs/backend-production-ae.hcl` |

Staging and production are meant to live in separate AWS accounts; the `tfvars` files size
them (single NAT gateway, single-AZ database and one search node for staging; two NAT gateways,
multi-AZ database, Redis failover and two search nodes with deletion protection for production).

## Layout

| Path | What it builds |
| --- | --- |
| `bootstrap/` | The state bucket and lock table, once per account and region, with local state |
| `stack/` | The root module: composes the modules below for one market and environment |
| `modules/network` | VPC, public and private subnets over two zones, NAT, S3 gateway endpoint and interface endpoints for ECR, CloudWatch Logs and Secrets Manager |
| `modules/database` | RDS Postgres 16 (gp3, encrypted, forced TLS, 14-day backups, point-in-time recovery, Performance Insights) and its master credentials in Secrets Manager |
| `modules/cache` | ElastiCache Redis 7 replication group (TLS in transit and at rest, auth token in Secrets Manager) for OTP, rate limits, caches and the BullMQ queues |
| `modules/search` | OpenSearch 2 domain inside the VPC with fine-grained access control and its master user in Secrets Manager |
| `modules/storage` | The media bucket (served through CloudFront) and the private bucket (invoices, labels, return photos), public access blocked, private bucket versioned |
| `modules/secrets` | Generated API keys (JWT, OTP, TOTP) and empty partner secrets (payment, courier, SMS, WhatsApp, email, push, observability) for operators to fill |
| `modules/cluster` | ECR repositories (immutable tags, scan on push), the ECS cluster (Fargate and Fargate Spot), the load balancer with a certificate for its origin hostname, reachable only from CloudFront's address ranges |
| `modules/service` | One Fargate service: task definition (arm64), execution and task roles, target group and listener rule (host plus the `X-Origin-Verify` header), CPU autoscaling, CloudWatch logs, 5xx-rate and p95 alarms |
| `stack/observability.tf` | Metric filters that turn the API's `metric` log lines into CloudWatch metrics; alarms for payment failure rate, orders below the learned weekly pattern, queue backlog, RDS CPU and storage, Redis CPU and memory; a dashboard per stack; Route53 uptime checks (home, product, checkout, `/v1/health`) with alarms in us-east-1. The service module adds the ADOT collector sidecar (traces to X-Ray) and a CPU alarm per service |
| `modules/edge` | The CloudFront distribution for the site, console and API (one origin, host routing), the media distribution over the S3 bucket with origin access control, the WAF web ACL (AWS managed groups plus a per-IP rate limit), the us-east-1 certificate and the Route53 records |

The root wires three services (`api`, `web`, `admin`) and the edge in `stack/compute.tf`. The deploy
pipeline (T6.5) builds the images and registers new task definitions; Terraform ignores
`task_definition` and `desired_count` changes on the services for that reason.

## First time in an account

```bash
cd infra/bootstrap
terraform init
terraform apply -var environment=staging -var aws_region=ap-south-1
terraform apply -var environment=staging -var aws_region=me-central-1   # second region
```

Keep the bootstrap state file somewhere safe (it only describes the bucket and table).

## A stack

```bash
cd infra/stack
terraform init -backend-config=../envs/backend-staging-in.hcl
terraform plan  -var-file=../envs/staging-in.tfvars
terraform apply -var-file=../envs/staging-in.tfvars
```

Switching stacks means `terraform init -reconfigure -backend-config=...` with the other backend
file. Never point two stacks at one state key.

After the first apply, fill the partner secrets (values come from the partner dashboards and
never go through Terraform):

```bash
aws secretsmanager put-secret-value --secret-id kapda-stg-in/app/payment \
  --secret-string '{"RAZORPAY_KEY_ID":"...","RAZORPAY_KEY_SECRET":"...","RAZORPAY_WEBHOOK_SECRET":"..."}'
```

The API task reads `DATABASE_URL`, `REDIS_URL` and `OPENSEARCH_URL` from the `url` fields of the
`postgres/master`, `redis/auth` and `opensearch/master` secrets, its own keys from `app/keys`,
and the partner variables named in `stack/compute.tf` from the `app/<partner>` secrets. ECS
refuses to start a task whose secret key is missing, so fill `payment`, `courier`, `sms`,
`whatsapp`, `email` and `sync` before the first deploy (sandbox values on staging; `sync` holds
`CATALOGUE_SYNC_SECRET`, the same value in both stacks). `push` and `observability` are read
later (T6.6, T7.6).

The Next.js services receive only `API_URL` (server-side fetches) at run time. `NEXT_PUBLIC_API_URL`,
`NEXT_PUBLIC_MARKET`, `NEXT_PUBLIC_CDN_HOST`, `NEXT_PUBLIC_WEB_URL` and the `NEXT_PUBLIC_SITE_URL_*`
values are compiled into the image, so the pipeline builds one web and one admin image per stack.

Before the first apply of a stack: create the Route53 hosted zone for the market's domain and
put its id in the `tfvars` file. The first apply creates the ECR repositories; the services start
once the pipeline has pushed images tagged `image_tag` (default `bootstrap`) and the ECS
deployment circuit breaker keeps a failing roll-out from replacing a healthy one.

## Deploys

Each stack creates an IAM role (`deploy_role_arn` output) that GitHub Actions assumes through
OIDC from the matching GitHub environment (`staging-in`, `production-ae`, ...). Put the output in
that environment's `AWS_DEPLOY_ROLE_ARN` secret and give the production environments a required
reviewer. The GitHub OIDC provider exists once per AWS account: the first stack applied in an
account sets `create_github_oidc_provider = true`. `docs/08-runbook.md` describes the deploy and
rollback flow.

## Checks

CI runs `terraform fmt -check -recursive` on `infra/` and `terraform init -backend=false &&
terraform validate` on `stack/` and `bootstrap/`. Locally, without Terraform installed:

```bash
MSYS_NO_PATHCONV=1 docker run --rm -v "$PWD/infra:/infra" -w /infra hashicorp/terraform:1.9 fmt -check -recursive
MSYS_NO_PATHCONV=1 docker run --rm -v "$PWD/infra:/infra" -w /infra/stack hashicorp/terraform:1.9 init -backend=false
MSYS_NO_PATHCONV=1 docker run --rm -v "$PWD/infra:/infra" -w /infra/stack hashicorp/terraform:1.9 validate
```

## Notes

- OpenSearch needs one service-linked role per AWS account for VPC domains. The first stack
  applied in an account sets `create_opensearch_service_linked_role = true`; the others false.
- The database master password, the Redis auth token and the search master password are
  generated by Terraform and therefore present in state. The state bucket is private, versioned
  and encrypted; treat access to it as access to production.
- Rotate the JWT secrets by tainting `module.secrets.random_password.jwt` and applying; sessions
  signed with the old secret end at their next refresh.
