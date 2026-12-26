output "service_name" {
  value = aws_ecs_service.this.name
}

output "task_definition_family" {
  value = aws_ecs_task_definition.this.family
}

output "target_group_arn" {
  value = aws_lb_target_group.this.arn
}

output "log_group" {
  value = aws_cloudwatch_log_group.this.name
}
