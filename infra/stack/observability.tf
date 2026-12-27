# Business metrics come out of the API as log lines ({ "metric": "order_placed", "value": 1, ... });
# metric filters turn them into CloudWatch metrics (T6.6b, docs/07 7.5).
locals {
  metrics_namespace = "kapda/${local.name}"
  queue_names       = ["payments", "orders", "refunds", "notifications", "inventory", "catalogue-sync"]
  counters = {
    OrdersPlaced     = "order_placed"
    OrdersCancelled  = "order_cancelled"
    PaymentsCaptured = "payment_captured"
    PaymentsFailed   = "payment_failed"
  }
}

resource "aws_cloudwatch_log_metric_filter" "counter" {
  for_each = local.counters

  name           = "${local.name}-${each.key}"
  log_group_name = module.api.log_group
  pattern        = "{ $.metric = \"${each.value}\" }"

  metric_transformation {
    name          = each.key
    namespace     = local.metrics_namespace
    value         = "$.value"
    default_value = 0
    unit          = "Count"
  }
}

resource "aws_cloudwatch_log_metric_filter" "queue_backlog" {
  name           = "${local.name}-QueueBacklog"
  log_group_name = module.api.log_group
  pattern        = "{ $.metric = \"queue_backlog\" }"

  metric_transformation {
    name      = "QueueBacklog"
    namespace = local.metrics_namespace
    value     = "$.value"
    unit      = "Count"
    dimensions = {
      queue = "$.queue"
    }
  }
}

# Payment failure rate above 10% over 15 minutes, once at least five payments were attempted.
resource "aws_cloudwatch_metric_alarm" "payment_failure_rate" {
  alarm_name          = "${local.name}-payment-failure-rate"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  threshold           = 10
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  ok_actions          = [aws_sns_topic.alarms.arn]

  metric_query {
    id          = "rate"
    expression  = "IF((captured + failed) >= 5, 100 * failed / (captured + failed), 0)"
    label       = "Payment failure percent"
    return_data = true
  }

  metric_query {
    id = "captured"
    metric {
      namespace   = local.metrics_namespace
      metric_name = "PaymentsCaptured"
      period      = 900
      stat        = "Sum"
    }
  }

  metric_query {
    id = "failed"
    metric {
      namespace   = local.metrics_namespace
      metric_name = "PaymentsFailed"
      period      = 900
      stat        = "Sum"
    }
  }
}

# Orders per hour below the band CloudWatch learns from the previous weeks (docs/07 asks for
# "50% below the same hour last week"; the anomaly model carries that weekly pattern).
resource "aws_cloudwatch_metric_alarm" "orders_drop" {
  alarm_name          = "${local.name}-orders-drop"
  comparison_operator = "LessThanLowerThreshold"
  evaluation_periods  = 2
  threshold_metric_id = "band"
  treat_missing_data  = "breaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  ok_actions          = [aws_sns_topic.alarms.arn]

  metric_query {
    id          = "band"
    expression  = "ANOMALY_DETECTION_BAND(orders, 2)"
    label       = "Expected orders per hour"
    return_data = true
  }

  metric_query {
    id          = "orders"
    return_data = true
    metric {
      namespace   = local.metrics_namespace
      metric_name = "OrdersPlaced"
      period      = 3600
      stat        = "Sum"
    }
  }
}

resource "aws_cloudwatch_metric_alarm" "queue_backlog" {
  for_each = toset(local.queue_names)

  alarm_name          = "${local.name}-queue-${each.key}-backlog"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  threshold           = var.queue_backlog_threshold
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  ok_actions          = [aws_sns_topic.alarms.arn]

  namespace   = local.metrics_namespace
  metric_name = "QueueBacklog"
  period      = 300
  statistic   = "Maximum"
  dimensions = {
    queue = each.key
  }
}

# Data stores.
resource "aws_cloudwatch_metric_alarm" "rds_cpu" {
  alarm_name          = "${local.name}-rds-cpu"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 3
  threshold           = 80
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  ok_actions          = [aws_sns_topic.alarms.arn]

  namespace   = "AWS/RDS"
  metric_name = "CPUUtilization"
  period      = 300
  statistic   = "Average"
  dimensions = {
    DBInstanceIdentifier = "${local.name}-postgres"
  }
}

resource "aws_cloudwatch_metric_alarm" "rds_storage" {
  alarm_name          = "${local.name}-rds-free-storage"
  comparison_operator = "LessThanThreshold"
  evaluation_periods  = 1
  # 15% of the initial allocation; storage autoscaling should have grown it before this fires.
  threshold          = var.db_allocated_storage * 1024 * 1024 * 1024 * 0.15
  treat_missing_data = "notBreaching"
  alarm_actions      = [aws_sns_topic.alarms.arn]
  ok_actions         = [aws_sns_topic.alarms.arn]

  namespace   = "AWS/RDS"
  metric_name = "FreeStorageSpace"
  period      = 300
  statistic   = "Minimum"
  dimensions = {
    DBInstanceIdentifier = "${local.name}-postgres"
  }
}

resource "aws_cloudwatch_metric_alarm" "redis_memory" {
  alarm_name          = "${local.name}-redis-memory"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 3
  threshold           = 80
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  ok_actions          = [aws_sns_topic.alarms.arn]

  namespace   = "AWS/ElastiCache"
  metric_name = "DatabaseMemoryUsagePercentage"
  period      = 300
  statistic   = "Average"
  dimensions = {
    CacheClusterId = "${local.name}-redis-001"
  }
}

resource "aws_cloudwatch_metric_alarm" "redis_cpu" {
  alarm_name          = "${local.name}-redis-cpu"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 3
  threshold           = 80
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alarms.arn]
  ok_actions          = [aws_sns_topic.alarms.arn]

  namespace   = "AWS/ElastiCache"
  metric_name = "EngineCPUUtilization"
  period      = 300
  statistic   = "Average"
  dimensions = {
    CacheClusterId = "${local.name}-redis-001"
  }
}

# One dashboard per stack: traffic and errors, business figures, queues, compute and data stores.
locals {
  dashboard_region = var.aws_region
  tg_dimension = {
    api   = module.api.target_group_arn_suffix
    web   = module.web.target_group_arn_suffix
    admin = module.admin.target_group_arn_suffix
  }
  dashboard_widgets = [
    {
      type = "metric", x = 0, y = 0, width = 12, height = 6
      properties = {
        title = "Requests and 5xx (load balancer)", region = local.dashboard_region, stat = "Sum", period = 300
        metrics = [
          ["AWS/ApplicationELB", "RequestCount", "LoadBalancer", module.cluster.alb_arn_suffix],
          [".", "HTTPCode_Target_5XX_Count", ".", "."],
          [".", "HTTPCode_ELB_5XX_Count", ".", "."],
        ]
      }
    },
    {
      type = "metric", x = 12, y = 0, width = 12, height = 6
      properties = {
        title = "p95 latency per service (s)", region = local.dashboard_region, stat = "p95", period = 300
        metrics = [
          for svc, tg in local.tg_dimension :
          ["AWS/ApplicationELB", "TargetResponseTime", "LoadBalancer", module.cluster.alb_arn_suffix, "TargetGroup", tg, { label = svc }]
        ]
      }
    },
    {
      type = "metric", x = 0, y = 6, width = 12, height = 6
      properties = {
        title = "Orders placed and cancelled", region = local.dashboard_region, stat = "Sum", period = 300
        metrics = [
          [local.metrics_namespace, "OrdersPlaced"],
          [".", "OrdersCancelled"],
        ]
      }
    },
    {
      type = "metric", x = 12, y = 6, width = 12, height = 6
      properties = {
        title = "Payments captured and failed", region = local.dashboard_region, stat = "Sum", period = 300
        metrics = [
          [local.metrics_namespace, "PaymentsCaptured"],
          [".", "PaymentsFailed"],
        ]
      }
    },
    {
      type = "metric", x = 0, y = 12, width = 12, height = 6
      properties = {
        title   = "Queue backlog", region = local.dashboard_region, stat = "Maximum", period = 300
        metrics = [for q in local.queue_names : [local.metrics_namespace, "QueueBacklog", "queue", q]]
      }
    },
    {
      type = "metric", x = 12, y = 12, width = 12, height = 6
      properties = {
        title = "ECS CPU and memory (%)", region = local.dashboard_region, stat = "Average", period = 300
        metrics = concat(
          [for svc in keys(local.tg_dimension) : ["AWS/ECS", "CPUUtilization", "ClusterName", module.cluster.cluster_name, "ServiceName", svc, { label = "${svc} cpu" }]],
          [for svc in keys(local.tg_dimension) : ["AWS/ECS", "MemoryUtilization", "ClusterName", module.cluster.cluster_name, "ServiceName", svc, { label = "${svc} memory" }]],
        )
      }
    },
    {
      type = "metric", x = 0, y = 18, width = 12, height = 6
      properties = {
        title = "Postgres", region = local.dashboard_region, stat = "Average", period = 300
        metrics = [
          ["AWS/RDS", "CPUUtilization", "DBInstanceIdentifier", "${local.name}-postgres"],
          [".", "DatabaseConnections", ".", ".", { yAxis = "right" }],
          [".", "FreeStorageSpace", ".", ".", { yAxis = "right" }],
        ]
      }
    },
    {
      type = "metric", x = 12, y = 18, width = 12, height = 6
      properties = {
        title = "Redis", region = local.dashboard_region, stat = "Average", period = 300
        metrics = [
          ["AWS/ElastiCache", "EngineCPUUtilization", "CacheClusterId", "${local.name}-redis-001"],
          [".", "DatabaseMemoryUsagePercentage", ".", "."],
          [".", "CurrConnections", ".", ".", { yAxis = "right" }],
        ]
      }
    },
  ]
}

resource "aws_cloudwatch_dashboard" "this" {
  dashboard_name = local.name
  dashboard_body = jsonencode({ widgets = local.dashboard_widgets })
}

# Uptime checks from several Route53 checker regions (docs/07 7.5). Their metrics live in
# us-east-1, so the alarms and the topic they notify do too.
locals {
  uptime_checks = {
    home     = { host = var.site_domain, path = "/" }
    product  = { host = var.site_domain, path = var.uptime_product_path }
    checkout = { host = var.site_domain, path = "/checkout" }
    api      = { host = var.api_domain, path = "/v1/health" }
  }
}

resource "aws_route53_health_check" "uptime" {
  for_each = local.uptime_checks

  type                            = "HTTPS"
  fqdn                            = each.value.host
  port                            = 443
  resource_path                   = each.value.path
  request_interval                = 30
  failure_threshold               = 3
  measure_latency                 = true
  enable_sni                      = true
  regions                         = ["ap-southeast-1", "ap-northeast-1", "eu-west-1"]
  insufficient_data_health_status = "LastKnownStatus"

  tags = { Name = "${local.name}-${each.key}" }
}

resource "aws_sns_topic" "alarms_global" {
  provider = aws.us_east_1

  name = "${local.name}-alarms-global"
}

resource "aws_sns_topic_subscription" "alarm_email_global" {
  count    = var.alarm_email == null ? 0 : 1
  provider = aws.us_east_1

  topic_arn = aws_sns_topic.alarms_global.arn
  protocol  = "email"
  endpoint  = var.alarm_email
}

resource "aws_cloudwatch_metric_alarm" "uptime" {
  for_each = aws_route53_health_check.uptime
  provider = aws.us_east_1

  alarm_name          = "${local.name}-uptime-${each.key}"
  comparison_operator = "LessThanThreshold"
  evaluation_periods  = 2
  threshold           = 1
  treat_missing_data  = "breaching"
  alarm_actions       = [aws_sns_topic.alarms_global.arn]
  ok_actions          = [aws_sns_topic.alarms_global.arn]

  namespace   = "AWS/Route53"
  metric_name = "HealthCheckStatus"
  period      = 60
  statistic   = "Minimum"
  dimensions = {
    HealthCheckId = each.value.id
  }
}
