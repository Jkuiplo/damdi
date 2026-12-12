# Central logs. Fluent Bit (a pod on every node, installed by deploy.sh) reads the containers'
# output in namespace damdi and sends it here, one log stream per pod and container
# ("order-service-6d9f…-x7k2.app"). Kept between sessions: logs outlive pods and clusters.
# The name is also in infra/aws/eks/controllers.tf (Fluent Bit's permission).
resource "aws_cloudwatch_log_group" "app" {
  name              = "/${var.name}/eks/app"
  retention_in_days = var.retention_days
}
