# The photo-verifier as an AWS Lambda function (serverless: no server to run, it starts when a
# photo arrives and you pay per call and millisecond). Same code as the local container:
# functions/photo-verifier, here with VERIFIER_PROVIDER=rekognition and RESULT_SINK=sqs.
#
#   courier's phone --presigned PUT--> raw-uploads/deliveries/...  --S3 event--> Lambda
#   Lambda: download photo -> Rekognition DetectLabels (AI) -> JSON to processed-data
#           -> verdict into the queue (queue.tf)

locals {
  function_name = "${var.name}-photo-verifier"
  build_dir     = "${path.module}/../../../functions/photo-verifier/build/lambda"
}

# Zip of the folder scripts/cloud/build-function.sh fills. A new hash = a new upload.
data "archive_file" "function" {
  type        = "zip"
  source_dir  = local.build_dir
  output_path = "${path.module}/.build/photo-verifier.zip"
}

# Created by Terraform (not by the first call) so the retention applies: logs older than
# 7 days are deleted (FinOps: CloudWatch charges for stored logs).
resource "aws_cloudwatch_log_group" "function" {
  name              = "/aws/lambda/${local.function_name}"
  retention_in_days = 7
}

resource "aws_lambda_function" "photo_verifier" {
  function_name    = local.function_name
  description      = "Checks delivery photos with Amazon Rekognition, result -> SQS"
  role             = aws_iam_role.function.arn
  filename         = data.archive_file.function.output_path
  source_code_hash = data.archive_file.function.output_base64sha256

  runtime       = "nodejs24.x"
  handler       = "handler.handler" # file handler.js, exported function handler
  architectures = ["arm64"]         # Graviton: ~20% cheaper per GB-second than x86
  memory_size   = 256               # MB; Lambda gives CPU in proportion to memory
  timeout       = 30                # seconds

  environment {
    variables = {
      VERIFIER_PROVIDER       = "rekognition"
      DELIVERY_MIN_CONFIDENCE = tostring(var.min_confidence)
      RESULT_SINK             = "sqs"
      RESULTS_QUEUE_URL       = aws_sqs_queue.results.url
      S3_BUCKET_PROCESSED     = local.bucket_processed
      # no S3 endpoint and no keys: the AWS SDK uses S3 of this region and the function's role
    }
  }

  logging_config {
    log_format = "Text" # our code already writes one JSON object per line
    log_group  = aws_cloudwatch_log_group.function.name
  }

  depends_on = [aws_iam_role_policy.function]
}

# S3 calls the function asynchronously; on an error Lambda retries twice, then gives up
# (the photo stays PENDING: the courier can upload again).
resource "aws_lambda_function_event_invoke_config" "photo_verifier" {
  function_name                = aws_lambda_function.photo_verifier.function_name
  maximum_retry_attempts       = 2
  maximum_event_age_in_seconds = 3600
}

# --- the trigger: "a new object under deliveries/ in raw-uploads -> call the function" ---

# Allows S3 (only for this bucket, in this account) to invoke the function.
resource "aws_lambda_permission" "s3" {
  statement_id   = "AllowRawUploadsBucket"
  action         = "lambda:InvokeFunction"
  function_name  = aws_lambda_function.photo_verifier.function_name
  principal      = "s3.amazonaws.com"
  source_arn     = local.bucket_arns["raw"]
  source_account = local.account_id
}

resource "aws_s3_bucket_notification" "raw_uploads" {
  bucket = local.bucket_raw

  lambda_function {
    lambda_function_arn = aws_lambda_function.photo_verifier.arn
    events              = ["s3:ObjectCreated:*"]
    filter_prefix       = "deliveries/"
  }

  depends_on = [aws_lambda_permission.s3]
}
