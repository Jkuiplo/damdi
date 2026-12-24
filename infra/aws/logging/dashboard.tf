# The ALB is replaced with each EKS session. Discover its dimension at display
# time so the permanent logging stack works even while EKS and RDS are down.
locals {
  alb_series = {
    requests = { metric = "RequestCount", stat = "Sum", label = "Requests", color = "#008675" }
    latency  = { metric = "TargetResponseTime", stat = "Average", label = "Seconds", color = "#6470ce" }
    gateway  = { metric = "HTTPCode_ELB_5XX_Count", stat = "Sum", label = "ALB 5xx", color = "#d64a4a" }
    target   = { metric = "HTTPCode_Target_5XX_Count", stat = "Sum", label = "App 5xx", color = "#ed8b3a" }
  }
  alb = { for id, m in local.alb_series : id => [{
    expression = "SUM(SEARCH('{AWS/ApplicationELB,LoadBalancer} MetricName=\"${m.metric}\" LoadBalancer=${var.name} NOT AvailabilityZone NOT TargetGroup', '${m.stat}', 60))"
    id         = id
    label      = m.label
    color      = m.color
  }] }
  photo_function = data.terraform_remote_state.serverless.outputs.function_name
  nodes = { for key in ["cpu", "memory"] : key => [[{
    expression = "SEARCH('{ContainerInsights,ClusterName,InstanceId,NodeName} MetricName=\"node_${key}_utilization\" ClusterName=\"${var.name}\"', 'Average', 60)"
    id         = key
    label      = "$${PROP('Dim.NodeName')}"
  }]] }
  charts = [
    { title = "EKS · node CPU %", metrics = local.nodes.cpu },
    { title = "EKS · node memory %", metrics = local.nodes.memory },
    { title = "ALB · requests/sec (1 min average)", metrics = [
      [merge(local.alb.requests[0], { visible = false })],
      [{ expression = "requests / 60", id = "rps", label = "RPS" }]
    ] },
    { title = "HTTP requests / min", metrics = [local.alb.requests] },
    { title = "Target response time · seconds", metrics = [local.alb.latency] },
    { title = "HTTP errors / min", metrics = [local.alb.gateway, local.alb.target] },
    { title = "PostgreSQL · CPU %", metrics = [
      ["AWS/RDS", "CPUUtilization", "DBInstanceIdentifier", var.name, { stat = "Average", color = "#008675" }]
    ] },
    { title = "PostgreSQL · connections", metrics = [
      ["AWS/RDS", "DatabaseConnections", "DBInstanceIdentifier", var.name, { stat = "Maximum", color = "#6470ce" }]
    ] },
    { title = "Application errors / min", metrics = [
      ["Damdi", "ErrorLines", { color = "#d64a4a" }]
    ] },
    { title = "Photo verification · Lambda / min", metrics = [
      ["AWS/Lambda", "Invocations", "FunctionName", local.photo_function, { color = "#008675" }],
      ["AWS/Lambda", "Errors", "FunctionName", local.photo_function, { color = "#d64a4a" }]
    ] },
    { title = "Photo results · queued messages", metrics = [
      ["AWS/SQS", "ApproximateNumberOfMessagesVisible", "QueueName", "${var.name}-photo-results", { stat = "Maximum", label = "Waiting", color = "#6470ce" }],
      ["AWS/SQS", "ApproximateNumberOfMessagesVisible", "QueueName", local.dlq_name, { stat = "Maximum", label = "Dead letter", color = "#d64a4a" }]
    ] },
    { title = "Photo results · oldest pending message (s)", metrics = [
      ["AWS/SQS", "ApproximateAgeOfOldestMessage", "QueueName", "${var.name}-photo-results", { stat = "Maximum", color = "#ed8b3a" }]
    ] }
  ]
}

resource "aws_cloudwatch_dashboard" "operations" {
  dashboard_name = "${var.name}-operations"
  dashboard_body = jsonencode({
    start          = "-PT${var.dashboard_minutes}M"
    periodOverride = "inherit"
    widgets = concat([
      {
        type       = "text", x = 0, y = 0, width = 12, height = 3
        properties = { markdown = "# Dämdi · Operations\n${var.region} · Traffic, database and delivery verification. Empty charts may indicate inactive resources or no events." }
      },
      {
        type       = "alarm", x = 12, y = 0, width = 12, height = 3
        properties = { title = "Service alerts", alarms = [aws_cloudwatch_metric_alarm.errors.arn, aws_cloudwatch_metric_alarm.photo_results_dlq.arn] }
      }
      ], [for i, chart in local.charts : {
        type = "metric", x = (i % 3) * 8, y = 3 + floor(i / 3) * 6, width = 8, height = 6
        properties = merge(chart, {
          region = var.region, view = "timeSeries", period = 60, stat = "Sum"
          yAxis  = { left = { min = 0 } }
        })
    }])
  })
}

output "dashboard_url" {
  value = "https://${var.region}.console.aws.amazon.com/cloudwatch/home?region=${var.region}#dashboards:name=${aws_cloudwatch_dashboard.operations.dashboard_name}"
}
