# 8. Runbook: deploys, rollback and incidents

How code reaches staging and production, how to undo a deploy, and what to do when something breaks. The stacks themselves are described in `infra/README.md`.

## 8.1 How a deploy works

Every merge to `main` runs CI (`.github/workflows/ci.yml`). When CI passes, `deploy-staging.yml` deploys that commit to both staging stacks through the reusable `deploy.yml` workflow:

1. Builds the `api`, `web` and `admin` images from the Dockerfiles in `apps/*` (arm64, for the Graviton task definitions) and pushes them to the stack's ECR repositories tagged with the commit SHA. `NEXT_PUBLIC_*` values are compiled into the web and admin images, so each stack gets its own.
2. `scripts/deploy/ecs-deploy.sh` registers a new task definition per service with the new image, runs the database migrations as a one-off ECS task from the new API image (`node dist/db/migrate.js`), and only then updates the three services and waits for them to settle. A failed migration leaves the services untouched.

Production deploys the same way from `deploy-production.yml` when a tag `v*` is pushed. The `production-in` and `production-ae` GitHub environments require a reviewer, so the jobs wait for approval. Tag the release from `main` once staging has been checked:

```bash
git tag -a v1.4.0 -m "Release 1.4.0" && git push origin v1.4.0
```

Each GitHub environment (`staging-in`, `staging-ae`, `production-in`, `production-ae`) holds one secret, `AWS_DEPLOY_ROLE_ARN`, the `deploy_role_arn` output of its Terraform stack. The role trusts only jobs of this repository running in that environment (GitHub OIDC), so there are no long-lived AWS keys.

ECS rolls services with a circuit breaker: tasks that fail their health check never replace the healthy ones, and the deployment rolls back on its own.

## 8.2 Rollback

Code rollback is a redeploy of the previous images. Pick either:

- **Previous revision.** Points every service at the task definition revision before the current one and waits:

  ```bash
  STACK=kapda-prod-in REGION=ap-south-1 scripts/deploy/ecs-rollback.sh
  ```

- **A specific commit.** Re-runs the deploy with an older tag and no migrations:

  ```bash
  STACK=kapda-prod-in REGION=ap-south-1 REGISTRY=<account>.dkr.ecr.ap-south-1.amazonaws.com \
    TAG=<previous sha> SKIP_MIGRATIONS=1 scripts/deploy/ecs-deploy.sh
  ```

Both need AWS credentials with the deploy role's permissions. Roll both markets back if both were deployed.

Migrations are not reversed. Every migration must keep the previous release working (add columns as nullable or with defaults, drop columns only one release after the code stopped reading them), so the previous images run against the new schema. If a migration itself must be undone, restore from the point-in-time backup (RDS keeps 14 days) into a new instance and switch `DATABASE_URL` in the `postgres/master` secret.

## 8.3 Rotating secrets

Secrets live in Secrets Manager (`<stack>/app/keys` and `<stack>/app/<partner>`); the tasks read them at start, so every rotation ends with a deploy (`SKIP_MIGRATIONS=1 scripts/deploy/ecs-deploy.sh` with the running tag, or the deploy workflow).

- **`JWT_SECRET`, `JWT_REFRESH_SECRET`, `TOTP_SECRET_KEY`** (every 90 days). Set the value to `<new>,<old>` and deploy: new tokens, hashes and TOTP seals use the new key while the old ones are still accepted. After the longest lifetime of what the old key protects has passed (access tokens 15 minutes, refresh tokens 30 days, TOTP seals until each staff member next signs in with a code), set the value to `<new>` alone and deploy again. Staff whose TOTP seal was never re-sealed under the new key within that window will be asked to enrol again.
- **`OTP_SECRET`**. Codes live ten minutes; rotate at a quiet hour and deploy once. Codes requested in the minute before the deploy fail and the shopper asks for a new one.
- **`CATALOGUE_SYNC_SECRET`**. Change it on both stacks in one sitting and deploy both; the source retries anything the target refused meanwhile.
- **Database, Redis, OpenSearch passwords**. Change the password on the service, update the secret, deploy. Tasks that start before the deploy keep their existing connections, so run the two steps back to back.
- **Partner keys** (gateway, courier, SMS, WhatsApp, email, push). Create the new key in the partner's dashboard, update the secret, deploy, then revoke the old key once the new tasks are healthy.

## 8.4 Incidents

- **Where to look.** The CloudWatch dashboard named after the stack (requests, 5xx, p95, orders, payments, queues, compute, data stores); log groups `/kapda/<stack>/<service>`; X-Ray for traces; Sentry for stack traces of unhandled errors. Alarms (`<stack>-*`) post to the stack's SNS topic, uptime alarms to `<stack>-alarms-global` in us-east-1; the ECS console shows deployment state and stopped-task reasons.
- **Health.** `GET https://api.<domain>/v1/health` reports the database, Redis and search. `degraded` means search is down but orders still work.
- **Payments or courier down.** The queues retry with backoff (`payments`, `refunds`, `notifications`, `catalogue-sync`); nothing is lost while a partner is unavailable. Check the partner status page before touching anything.
- **Bad deploy.** Roll back (8.2) first, investigate after.
- **Secrets.** Rotate a partner key with `aws secretsmanager put-secret-value`, then force a new deployment of the API service so tasks read the new value: `aws ecs update-service --cluster <stack> --service api --force-new-deployment`.
