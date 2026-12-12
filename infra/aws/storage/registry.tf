# Container registry: one repository per image we build. (The gateway is the public nginx image
# plus a config file, so it needs no repository; photo-verifier is decided in Phase 7.)
locals {
  repositories = ["restaurant-service", "order-service", "courier-service", "frontend"]
}

resource "aws_ecr_repository" "app" {
  for_each = toset(local.repositories)
  name     = "${var.name}/${each.value}"

  # A tag can never be pushed twice: tag = git commit, so a tag always means the same image.
  image_tag_mutability = "IMMUTABLE"

  # Free basic vulnerability scan of every pushed image (results in the console).
  image_scanning_configuration {
    scan_on_push = true
  }

  encryption_configuration {
    encryption_type = "AES256"
  }

  force_delete = true # course project: `terraform destroy` may delete repositories with images
}

# FinOps: storage is paid per GB, so old images are deleted automatically.
resource "aws_ecr_lifecycle_policy" "app" {
  for_each   = aws_ecr_repository.app
  repository = each.value.name
  policy = jsonencode({
    rules = [
      {
        rulePriority = 1
        description  = "Delete untagged images (failed or replaced pushes) after 1 day"
        selection    = { tagStatus = "untagged", countType = "sinceImagePushed", countUnit = "days", countNumber = 1 }
        action       = { type = "expire" }
      },
      {
        rulePriority = 2
        description  = "Keep only the newest ${var.images_to_keep} images"
        selection    = { tagStatus = "any", countType = "imageCountMoreThan", countNumber = var.images_to_keep }
        action       = { type = "expire" }
      },
    ]
  })
}
