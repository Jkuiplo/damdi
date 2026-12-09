#!/bin/sh
# One-shot job: creates the private buckets and loads the demo pictures. Safe to run many times.
# In the cloud this is replaced by Terraform-managed buckets.
set -eu

mc alias set local "$S3_ENDPOINT" "$S3_ACCESS_KEY" "$S3_SECRET_KEY"

for bucket in "$S3_BUCKET_RAW" "$S3_BUCKET_PROCESSED" "$S3_BUCKET_IMAGES"; do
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

# Restaurant and dish pictures (restaurant-service). Uploads that were never confirmed stay
# under incoming/; storage deletes them after a day (a plain S3 lifecycle rule, works in any cloud).
# "import" replaces the bucket's whole lifecycle config, so running this again never adds a copy.
mc ilm rule import "local/$S3_BUCKET_IMAGES" <<'JSON'
{"Rules": [{"ID": "expire-unconfirmed-uploads", "Status": "Enabled",
            "Filter": {"Prefix": "incoming/"}, "Expiration": {"Days": 1}}]}
JSON
# The dev seed's demo pictures (CC0, see seed-images/CREDITS.md) under seed/, which the app never deletes.
if [ -d /seed-images ]; then
  for f in /seed-images/*.jpg; do
    mc cp --quiet --attr "Cache-Control=private, max-age=86400" "$f" "local/$S3_BUCKET_IMAGES/seed/$(basename "$f")" >/dev/null
  done
  echo "demo pictures uploaded"
fi

echo "buckets and notifications ready"
