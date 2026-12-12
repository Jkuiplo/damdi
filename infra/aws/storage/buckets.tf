# The app's three private buckets (the local MinIO buckets, see deploy/compose/minio-init.sh).
# Browsers never get bucket access: the services hand out presigned URLs (signed, short-lived).

data "aws_caller_identity" "current" {}

locals {
  account = data.aws_caller_identity.current.account_id

  # key = role in the app (same names as the env vars), value = settings
  buckets = {
    raw = { # courier delivery photos (presigned PUT from the browser) -> photo-verifier
      name    = "${var.name}-raw-uploads-${local.account}"
      browser = true
    }
    processed = { # photo-verifier's results (JSON), kept for audit; only the function writes
      name    = "${var.name}-processed-data-${local.account}"
      browser = false
    }
    images = { # restaurant and dish pictures (presigned PUT into incoming/, then copied)
      name    = "${var.name}-catalog-images-${local.account}"
      browser = true
    }
  }
  browser_buckets = { for k, b in local.buckets : k => b if b.browser }
}

resource "aws_s3_bucket" "app" {
  for_each = local.buckets
  bucket   = each.value.name

  # Course project: lets `terraform destroy` empty and delete the buckets at the end of the
  # course. (The state bucket in bootstrap is protected; these hold only demo data.)
  force_destroy = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "app" {
  for_each = aws_s3_bucket.app
  bucket   = each.value.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_public_access_block" "app" {
  for_each                = aws_s3_bucket.app
  bucket                  = each.value.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "app" {
  for_each = aws_s3_bucket.app
  bucket   = each.value.id
  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

# HTTPS only.
resource "aws_s3_bucket_policy" "app" {
  for_each = aws_s3_bucket.app
  bucket   = each.value.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "DenyInsecureTransport"
      Effect    = "Deny"
      Principal = "*"
      Action    = "s3:*"
      Resource  = [each.value.arn, "${each.value.arn}/*"]
      Condition = { Bool = { "aws:SecureTransport" = "false" } }
    }]
  })
  depends_on = [aws_s3_bucket_public_access_block.app]
}

# CORS: without it the browser refuses to PUT a file to another domain (the bucket) from the
# app's page. Locally this wasn't needed because the gateway proxied storage (same origin).
resource "aws_s3_bucket_cors_configuration" "browser" {
  for_each = local.browser_buckets
  bucket   = aws_s3_bucket.app[each.key].id
  cors_rule {
    allowed_methods = ["PUT", "GET", "HEAD"]
    allowed_origins = var.cors_allowed_origins
    allowed_headers = ["Content-Type", "Content-Length"]
    expose_headers  = ["ETag"]
    max_age_seconds = 3600
  }
}

# Pictures uploaded but never confirmed stay under incoming/: delete them after a day
# (same rule as minio-init.sh). Interrupted multipart uploads are cleaned up in every bucket.
resource "aws_s3_bucket_lifecycle_configuration" "images" {
  bucket = aws_s3_bucket.app["images"].id
  rule {
    id     = "expire-unconfirmed-uploads"
    status = "Enabled"
    filter {
      prefix = "incoming/"
    }
    expiration {
      days = 1
    }
  }
  rule {
    id     = "abort-incomplete-uploads"
    status = "Enabled"
    filter {}
    abort_incomplete_multipart_upload {
      days_after_initiation = 1
    }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "others" {
  for_each = { for k, b in aws_s3_bucket.app : k => b if k != "images" }
  bucket   = each.value.id
  rule {
    id     = "abort-incomplete-uploads"
    status = "Enabled"
    filter {}
    abort_incomplete_multipart_upload {
      days_after_initiation = 1
    }
  }
}

# The dev seed's demo pictures (CC0, see deploy/compose/seed-images/CREDITS.md), as minio-init does.
# etag = the file's MD5: when a picture changes on disk, the next plan re-uploads it.
resource "aws_s3_object" "seed" {
  for_each      = fileset("${path.module}/../../../deploy/compose/seed-images", "*.jpg")
  bucket        = aws_s3_bucket.app["images"].id
  key           = "seed/${each.value}"
  source        = "${path.module}/../../../deploy/compose/seed-images/${each.value}"
  etag          = filemd5("${path.module}/../../../deploy/compose/seed-images/${each.value}")
  content_type  = "image/jpeg"
  cache_control = "private, max-age=86400"
}
