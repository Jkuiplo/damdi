# Cost Anomaly Detection: AWS learns each service's normal spending and reports unusual jumps
# ("EC2 costs 300% more than expected"). Free. It needs ~10 days of history to learn from.
resource "aws_ce_anomaly_monitor" "services" {
  name              = "${var.name}-services"
  monitor_type      = "DIMENSIONAL"
  monitor_dimension = "SERVICE"
}

resource "aws_ce_anomaly_subscription" "email" {
  name             = "${var.name}-anomalies"
  monitor_arn_list = [aws_ce_anomaly_monitor.services.arn]
  frequency        = "DAILY" # email summary once a day (instant alerts need an SNS topic)

  subscriber {
    type    = "EMAIL"
    address = var.alert_email
  }

  threshold_expression {
    dimension {
      key           = "ANOMALY_TOTAL_IMPACT_ABSOLUTE"
      match_options = ["GREATER_THAN_OR_EQUAL"]
      values        = [tostring(var.anomaly_threshold_usd)]
    }
  }
}
