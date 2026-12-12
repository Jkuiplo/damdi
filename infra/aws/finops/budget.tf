# The monthly $100 budget (infra/aws/bootstrap) notices a forgotten stack only after days.
# This one looks at each day: a normal session stays under $5, a stack left running all day
# costs ~$8.70. Credits are excluded, so it shows the real cost. Budget data lags 8-24 hours.
resource "aws_budgets_budget" "daily" {
  name         = "${var.name}-daily"
  budget_type  = "COST"
  limit_amount = tostring(var.daily_budget_usd)
  limit_unit   = "USD"
  time_unit    = "DAILY"

  cost_types {
    include_credit = false
    include_refund = false
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL" # daily budgets can't use FORECASTED
    subscriber_email_addresses = [var.alert_email]
  }
}
