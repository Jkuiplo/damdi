output "leftovers_function" {
  description = "Run it by hand: aws lambda invoke --function-name <this> /dev/stdout"
  value       = aws_lambda_function.leftovers.function_name
}
