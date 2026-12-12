output "role_arn" {
  description = "Put this into the GitHub repository variable AWS_ROLE_ARN (Settings -> Secrets and variables -> Actions -> Variables)."
  value       = aws_iam_role.github_actions.arn
}
