# Monthly cost alarm (FinOps). Measured BEFORE credits: otherwise the credits hide the
# spending and every alert would show $0 until the credits are gone.
resource "aws_budgets_budget" "monthly" {
  name         = "damdi-monthly"
  budget_type  = "COST"
  time_unit    = "MONTHLY"
  limit_amount = tostring(var.budget_limit_usd)
  limit_unit   = "USD"

  cost_types {
    include_credit = false
    include_refund = false
  }

  # Actual spending passed 10 %, 50 %, 80 % of the budget.
  dynamic "notification" {
    for_each = [10, 50, 80]
    content {
      comparison_operator        = "GREATER_THAN"
      threshold                  = notification.value
      threshold_type             = "PERCENTAGE"
      notification_type          = "ACTUAL"
      subscriber_email_addresses = [var.budget_email]
    }
  }

  # AWS predicts the month will end above the budget.
  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = [var.budget_email]
  }
}
