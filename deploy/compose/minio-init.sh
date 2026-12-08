#!/bin/sh
# One-shot job: creates the two private buckets. Safe to run many times.
# In the cloud this is replaced by Terraform-managed buckets.
set -eu

mc alias set local "$S3_ENDPOINT" "$S3_ACCESS_KEY" "$S3_SECRET_KEY"

for bucket in "$S3_BUCKET_RAW" "$S3_BUCKET_PROCESSED"; do
  mc mb --ignore-existing "local/$bucket"
  # Private: no anonymous access. Clients only use presigned URLs.
  mc anonymous set none "local/$bucket"
done

# New photos under deliveries/ in raw-uploads -> webhook -> photo-verifier.
# (In the cloud: an Object Storage trigger on the same bucket and prefix.)
# Remove the bucket's rules first so re-running does not fail on an existing rule.
# (Removing by ARN alone does not match a rule that has a prefix, so remove them all:
# this is the only rule on the bucket.)
mc event remove "local/$S3_BUCKET_RAW" --force >/dev/null
mc event add "local/$S3_BUCKET_RAW" arn:minio:sqs::PHOTOVERIFIER:webhook --event put --prefix deliveries/
mc event list "local/$S3_BUCKET_RAW"

echo "buckets and notifications ready"
