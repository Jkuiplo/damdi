# Saved CloudWatch Logs Insights queries: CloudWatch -> Logs Insights -> "Saved queries".
#
# Fluent Bit unpacks each JSON log line into "data.*" and adds "kubernetes.*" (pod, namespace...).
# The Java services write ECS JSON: data.message, data.log.level, data.requestId, data.service.name.
# The gateway writes its own JSON: data.service = "gateway", data.uri, data.status, data.durationMs,
# data.requestId (the same id it forwards as X-Request-Id).

resource "aws_cloudwatch_query_definition" "errors" {
  name            = "${var.name}/1 errors by service"
  log_group_names = [aws_cloudwatch_log_group.app.name]
  query_string    = <<-EOT
    fields @timestamp, kubernetes.pod_name, data.message
    | filter data.log.level = "ERROR" or data.status >= 500
    | sort @timestamp desc
    | limit 100
  EOT
}

resource "aws_cloudwatch_query_definition" "request" {
  name            = "${var.name}/2 follow one request (replace the id)"
  log_group_names = [aws_cloudwatch_log_group.app.name]
  query_string    = <<-EOT
    fields @timestamp, coalesce(data.service.name, data.service) as service, data.message, data.method, data.uri, data.status
    | filter data.requestId = "PUT-THE-X-REQUEST-ID-HERE"
    | sort @timestamp asc
  EOT
}

# Note: the gateway's "durationMs" is nginx's $request_time, which is in SECONDS (0.123 = 123 ms).
resource "aws_cloudwatch_query_definition" "slow" {
  name            = "${var.name}/3 slow requests (gateway, over 1 s)"
  log_group_names = [aws_cloudwatch_log_group.app.name]
  query_string    = <<-EOT
    fields @timestamp, data.method, data.uri, data.status, data.durationMs, data.requestId
    | filter data.service = "gateway" and data.durationMs > 1
    | sort data.durationMs desc
    | limit 50
  EOT
}

resource "aws_cloudwatch_query_definition" "traffic" {
  name            = "${var.name}/4 requests per minute by status"
  log_group_names = [aws_cloudwatch_log_group.app.name]
  query_string    = <<-EOT
    filter data.service = "gateway"
    | stats count(*) as requests by bin(1m), data.status
  EOT
}

resource "aws_cloudwatch_query_definition" "photos" {
  name            = "${var.name}/5 photo checks (Lambda)"
  log_group_names = [local.lambda_log_group]
  query_string    = <<-EOT
    fields @timestamp, key, verified, confidence, ms
    | filter message = "Photo checked"
    | sort @timestamp desc
  EOT
}
