#!/usr/bin/env bash
# Rolls one stack forward to the images tagged $TAG: registers a task definition per service,
# runs the database migrations as a one-off task from the new API image, then updates the
# services and waits for them to settle. Re-running with an older TAG (and SKIP_MIGRATIONS=1)
# is the rollback (docs/08-runbook.md).
#
#   STACK=kapda-stg-in REGION=ap-south-1 REGISTRY=123.dkr.ecr.ap-south-1.amazonaws.com TAG=<sha> \
#     scripts/deploy/ecs-deploy.sh
set -euo pipefail

: "${STACK:?STACK is required (e.g. kapda-stg-in)}"
: "${REGION:?REGION is required}"
: "${REGISTRY:?REGISTRY is required (the ECR registry host)}"
: "${TAG:?TAG is required (the image tag to deploy)}"
SERVICES=(api web admin)
CLUSTER="$STACK"

aws() { command aws --region "$REGION" --output json "$@"; }

# Copies the service's current task definition with the new image and registers it.
register() {
  local service=$1 image="$REGISTRY/$STACK/$1:$TAG"
  local current next
  current=$(aws ecs describe-task-definition --task-definition "$STACK-$service" --query taskDefinition)
  next=$(jq --arg image "$image" '
    .containerDefinitions[0].image = $image
    | del(.taskDefinitionArn, .revision, .status, .requiresAttributes, .compatibilities,
          .registeredAt, .registeredBy, .deregisteredAt)' <<<"$current")
  aws ecs register-task-definition --cli-input-json "$next" \
    --query 'taskDefinition.taskDefinitionArn' --output text
}

declare -A TASK_DEFS
for service in "${SERVICES[@]}"; do
  TASK_DEFS[$service]=$(register "$service")
  echo "registered ${TASK_DEFS[$service]}"
done

if [[ "${SKIP_MIGRATIONS:-0}" != "1" ]]; then
  echo "running migrations"
  network=$(aws ecs describe-services --cluster "$CLUSTER" --services api \
    --query 'services[0].networkConfiguration')
  task=$(aws ecs run-task --cluster "$CLUSTER" --task-definition "${TASK_DEFS[api]}" \
    --launch-type FARGATE --network-configuration "$network" \
    --overrides '{"containerOverrides":[{"name":"api","command":["node","dist/db/migrate.js"]}]}' \
    --query 'tasks[0].taskArn' --output text)
  aws ecs wait tasks-stopped --cluster "$CLUSTER" --tasks "$task"
  exit_code=$(aws ecs describe-tasks --cluster "$CLUSTER" --tasks "$task" \
    --query 'tasks[0].containers[0].exitCode' --output text)
  if [[ "$exit_code" != "0" ]]; then
    echo "migration task $task exited with $exit_code; services left untouched" >&2
    exit 1
  fi
  echo "migrations applied"
fi

for service in "${SERVICES[@]}"; do
  aws ecs update-service --cluster "$CLUSTER" --service "$service" \
    --task-definition "${TASK_DEFS[$service]}" --query 'service.serviceName' --output text
done

echo "waiting for ${SERVICES[*]} to settle"
aws ecs wait services-stable --cluster "$CLUSTER" --services "${SERVICES[@]}"
echo "deployed $TAG to $STACK"
