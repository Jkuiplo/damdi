# Evening "anything left running?" check. EventBridge Scheduler calls a small Lambda every day
# at 23:00 Astana time; it lists clusters, databases, NAT gateways and load balancers and emails
# you through the alert topic if any exist. Reacts the same evening, where budgets need a day.
# Only notifies, never deletes. Cost: ~$0 (inside the Lambda and Scheduler free tiers).

locals {
  leftovers_name = "${var.name}-leftovers-check"
}

data "archive_file" "leftovers" {
  type        = "zip"
  source_file = "${path.module}/leftovers/check.py"
  output_path = "${path.module}/.build/leftovers.zip"
}

resource "aws_cloudwatch_log_group" "leftovers" {
  name              = "/aws/lambda/${local.leftovers_name}"
  retention_in_days = 7
}

resource "aws_iam_role" "leftovers" {
  name = local.leftovers_name
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Principal = { Service = "lambda.amazonaws.com" }, Action = "sts:AssumeRole" }]
  })
}

resource "aws_iam_role_policy" "leftovers" {
  name = "read-and-notify"
  role = aws_iam_role.leftovers.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "LookOnly" # list/describe calls can't be limited to resources
        Effect = "Allow"
        Action = ["eks:ListClusters", "rds:DescribeDBInstances", "ec2:DescribeNatGateways",
        "elasticloadbalancing:DescribeLoadBalancers"]
        Resource = "*"
      },
      {
        Sid      = "Notify"
        Effect   = "Allow"
        Action   = "sns:Publish"
        Resource = local.alerts_topic_arn
      },
      {
        Sid      = "OwnLogs"
        Effect   = "Allow"
        Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = "${aws_cloudwatch_log_group.leftovers.arn}:*"
      },
    ]
  })
}

resource "aws_lambda_function" "leftovers" {
  function_name    = local.leftovers_name
  description      = "Emails if EKS/RDS/NAT/ALB are still running in the evening"
  role             = aws_iam_role.leftovers.arn
  filename         = data.archive_file.leftovers.output_path
  source_code_hash = data.archive_file.leftovers.output_base64sha256
  runtime          = "python3.13" # boto3 (AWS SDK for Python) is built into the runtime
  handler          = "check.handler"
  architectures    = ["arm64"]
  memory_size      = 128
  timeout          = 30

  environment {
    variables = { TOPIC_ARN = local.alerts_topic_arn }
  }

  logging_config {
    log_format = "Text"
    log_group  = aws_cloudwatch_log_group.leftovers.name
  }

  depends_on = [aws_iam_role_policy.leftovers]
}

# --- the schedule ---

resource "aws_iam_role" "scheduler" {
  name = "${local.leftovers_name}-scheduler"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "scheduler.amazonaws.com" }
      Action    = "sts:AssumeRole"
      Condition = { StringEquals = { "aws:SourceAccount" = data.aws_caller_identity.current.account_id } }
    }]
  })
}

resource "aws_iam_role_policy" "scheduler" {
  name = "invoke-leftovers-check"
  role = aws_iam_role.scheduler.id
  policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = "lambda:InvokeFunction", Resource = aws_lambda_function.leftovers.arn }]
  })
}

resource "aws_scheduler_schedule" "leftovers" {
  name                         = local.leftovers_name
  description                  = "Every evening: is anything expensive still running?"
  schedule_expression          = var.leftovers_check_time
  schedule_expression_timezone = var.leftovers_timezone

  flexible_time_window {
    mode = "OFF"
  }

  target {
    arn      = aws_lambda_function.leftovers.arn
    role_arn = aws_iam_role.scheduler.arn
    retry_policy {
      maximum_retry_attempts = 2
    }
  }
}
