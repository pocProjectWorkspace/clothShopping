#!/usr/bin/env bash
# Points every service of a stack at the task definition revision before the one it runs now
# (the previous deploy's images) and waits. Migrations are not reversed: the schema is kept
# backwards compatible for one release (docs/08-runbook.md).
#
#   STACK=kapda-prod-in REGION=ap-south-1 scripts/deploy/ecs-rollback.sh
set -euo pipefail

: "${STACK:?STACK is required}"
: "${REGION:?REGION is required}"
SERVICES=(api web admin)
CLUSTER="$STACK"

aws() { command aws --region "$REGION" --output json "$@"; }

for service in "${SERVICES[@]}"; do
  current=$(aws ecs describe-services --cluster "$CLUSTER" --services "$service" \
    --query 'services[0].taskDefinition' --output text)
  family=${current%:*}
  revision=${current##*:}
  if (( revision <= 1 )); then
    echo "$service is on its first revision; nothing to roll back to" >&2
    exit 1
  fi
  previous="$family:$((revision - 1))"
  aws ecs update-service --cluster "$CLUSTER" --service "$service" --task-definition "$previous" \
    --query 'service.serviceName' --output text
  echo "$service -> $previous"
done

aws ecs wait services-stable --cluster "$CLUSTER" --services "${SERVICES[@]}"
echo "rolled $STACK back"
