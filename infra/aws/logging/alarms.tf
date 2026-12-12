# Alerting: CloudWatch alarms -> SNS topic -> your email.
# After `terraform apply` AWS sends a confirmation email: click the link, or nothing arrives.

resource "aws_sns_topic" "alerts" {
  name = "${var.name}-alerts"
}

resource "aws_sns_topic_subscription" "email" {
  topic_arn = aws_sns_topic.alerts.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

# A metric filter turns log lines into a number: each ERROR line from a service adds 1 to the
# metric Damdi/ErrorLines. Alarms can only watch metrics, not logs directly.
resource "aws_cloudwatch_log_metric_filter" "errors" {
  name           = "error-lines"
  log_group_name = aws_cloudwatch_log_group.app.name
  pattern        = "{ $.data.log.level = \"ERROR\" }"

  metric_transformation {
    name          = "ErrorLines"
    namespace     = "Damdi"
    value         = "1"
    default_value = "0"
  }
}

resource "aws_cloudwatch_metric_alarm" "errors" {
  alarm_name          = "${var.name}-app-errors"
  alarm_description   = "More than ${var.error_threshold} ERROR log lines in 5 minutes. Logs Insights: saved query '${var.name}/1 errors by service'."
  namespace           = "Damdi"
  metric_name         = aws_cloudwatch_log_metric_filter.errors.metric_transformation[0].name
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  comparison_operator = "GreaterThanThreshold"
  threshold           = var.error_threshold
  treat_missing_data  = "notBreaching" # no logs (cluster down) is fine
  alarm_actions       = [aws_sns_topic.alerts.arn]
  ok_actions          = [aws_sns_topic.alerts.arn] # also tells you when it's over
}

# Phase 7's dead-letter queue: a photo result courier-service failed to apply 5 times.
resource "aws_cloudwatch_metric_alarm" "photo_results_dlq" {
  alarm_name          = "${var.name}-photo-results-dlq"
  alarm_description   = "Messages in ${local.dlq_name}: photo results courier-service could not apply. Look at them in the SQS console."
  namespace           = "AWS/SQS"
  metric_name         = "ApproximateNumberOfMessagesVisible"
  dimensions          = { QueueName = local.dlq_name }
  statistic           = "Maximum"
  period              = 300
  evaluation_periods  = 1
  comparison_operator = "GreaterThanThreshold"
  threshold           = 0
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alerts.arn]
}
