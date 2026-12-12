output "function_name" {
  value = aws_lambda_function.photo_verifier.function_name
}

output "results_queue_url" {
  description = "courier-service reads verdicts from here (deploy.sh passes it)."
  value       = aws_sqs_queue.results.url
}

output "results_queue_arn" {
  value = aws_sqs_queue.results.arn
}

output "results_dlq_url" {
  value = aws_sqs_queue.results_dlq.url
}

output "log_group" {
  value = aws_cloudwatch_log_group.function.name
}
