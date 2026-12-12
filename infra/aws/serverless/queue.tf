# The function's results travel to courier-service through a queue (Amazon SQS):
#   Lambda --SendMessage--> damdi-photo-results --ReceiveMessage/DeleteMessage--> courier-service
# Nothing has to call into the cluster, and a result waits here while courier-service is down
# (e.g. between sessions: kept for 4 days). Costs nothing while idle (first 1M requests/month free).

resource "aws_sqs_queue" "results_dlq" {
  name                      = "${var.name}-photo-results-dlq"
  message_retention_seconds = 14 * 24 * 3600 # the maximum: time to look at what went wrong
  sqs_managed_sse_enabled   = true           # encrypted at rest
}

resource "aws_sqs_queue" "results" {
  name                      = "${var.name}-photo-results"
  message_retention_seconds = 4 * 24 * 3600
  # A received message is hidden this long; if courier-service doesn't delete it in time
  # (it failed to apply it), it appears again and is retried.
  visibility_timeout_seconds = 60
  receive_wait_time_seconds  = 20 # long polling: fewer empty receives
  sqs_managed_sse_enabled    = true

  # A message received 5 times without success is a "poison" message: move it aside to the
  # dead-letter queue instead of retrying forever.
  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.results_dlq.arn
    maxReceiveCount     = 5
  })
}
