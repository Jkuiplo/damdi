# Phase 7: Serverless + AI (Lambda + Rekognition, SQS, Gemini)

Two AI features in the cloud:
1. **Delivery photo check**: a courier's photo is checked by **Amazon Rekognition**, an image
   recognition model, inside an **AWS Lambda** function. A photo showing the order (bag, box,
   food...) marks the order **DELIVERED**; a photo of a wall is rejected with the reason.
2. **Support chat**: customers' questions are answered by **Google Gemini**, a large language
   model (optional: needs your API key).

| What | Where |
|---|---|
| Lambda, queues, S3 trigger, IAM role (kept) | [`infra/aws/serverless/`](../../../infra/aws/serverless/) |
| The function's code (same as the local container) | [`functions/photo-verifier/`](../../../functions/photo-verifier/), AI: `src/verifier/RekognitionPhotoVerifier.ts` |
| Builds the Lambda package | [`scripts/cloud/build-function.sh`](../../../scripts/cloud/build-function.sh) |
| courier-service reads the queue | `services/courier-service/.../photoresults/PhotoResultsListener.java` |
| courier pod may read the queue | `infra/aws/eks/pod_identity.tf` (`courier_queue`) |
| Gemini key → order-service | `scripts/cloud/deploy.sh` (secret `damdi/gemini`) |

**Cost:** Rekognition ~$0.001 per photo; Lambda, SQS: free at this volume; logs: cents.
Gemini key in Secrets Manager: $0.40/month (kept); Gemini itself: Google's free tier or per token.

## Words you need

- **Serverless / AWS Lambda**: you upload code, AWS runs it **when something happens** (here: a
  new photo in S3) and bills per call and millisecond. No server, nothing running in between,
  no cost while idle. That's why the stack is **kept** between sessions.
- **Trigger / event**: S3 *bucket notification* "object created under `deliveries/`" → S3 calls
  the function with an event describing the object (bucket, key). Locally MinIO does the same
  with a webhook, in the same format.
- **Execution role**: the IAM role the function runs with. Here: read delivery photos, write
  results, call Rekognition, send to one queue, write its logs. No keys anywhere.
- **Amazon Rekognition DetectLabels**: a ready-made model. Send a picture, get back what's in it
  with a confidence: `Box 97%`, `Door 88%`, `Person 99%`. Our code decides: is a *delivery label*
  (package, bag, box, food, door...) there with ≥ 70%? No training needed.
- **SQS (Simple Queue Service)**: a mailbox between programs. The function **sends** the
  verdict; courier-service **receives** it (long polling: "wait up to 20 s for mail"), applies it,
  then **deletes** it. Not deleted (it crashed) → it reappears after 60 s (*visibility timeout*)
  and is tried again. Failed 5 times → moved to the **dead-letter queue (DLQ)** to look at.
- **Why a queue** and not an HTTP call: the function runs outside the cluster, and courier-service
  is deliberately unreachable from outside. With the queue, nothing calls *into* the cluster,
  results wait while courier-service is down, and IAM (not a shared secret) decides who may write
  and read.
- **arm64 (Graviton)**: AWS's own processors, ~20% cheaper per GB-second for Lambda. Our code is
  plain JavaScript, so it runs there without changes. A small FinOps win.

## The picture

```
courier's phone ──presigned PUT──► S3 raw-uploads/deliveries/<order>/<photo>.jpg
                                          │ S3 event (ObjectCreated, prefix deliveries/)
                                          ▼
                         Lambda damdi-photo-verifier (Node 24, arm64)
                           1. download photo         (s3:GetObject)
                           2. Rekognition DetectLabels  ← the AI
                           3. full result JSON → S3 processed-data/verifications/…
                           4. verdict → SQS damdi-photo-results ──(5 failures)──► …-dlq
                                          │
     EKS: courier-service long-polls ◄────┘  → photo VERIFIED / REJECTED → order DELIVERED
```

## Steps

```bash
export AWS_PROFILE=damdi
cd ~/code/java/damdi
```

### 0. Try Rekognition by hand (no code, 1 cent of credit at most)
```bash
aws rekognition detect-labels --image-bytes fileb://deploy/compose/seed-images/burger-lab.jpg \
  --max-labels 8 --query 'Labels[].[Name,Confidence]' --output text
```
You see what the model sees (e.g. `Burger 99.5`, `Food 99.5`). That's the whole AI part; the rest
is wiring. If this says *AccessDenied* or *not subscribed*, stop and send me the message.

### 1. Build the function package
```bash
./scripts/cloud/build-function.sh      # tests, compile, production dependencies → build/lambda
```

### 2. The serverless stack (once, kept)
Storage must exist (it does).
```bash
cd infra/aws/serverless
terraform init -backend-config=../backend.hcl
terraform plan      # 9 to add: 2 queues, log group, role, policy, function, retry config, permission, trigger
terraform apply
terraform output
```
Console: *Lambda* → `damdi-photo-verifier` → the diagram shows **S3** as the trigger;
*SQS* → the two queues.

### 3. Queue permission for courier-service (eks stack)
```bash
cd ../eks
terraform plan      # 1 to add: aws_iam_role_policy.courier_queue
terraform apply
```
From now on the eks stack reads the serverless stack's outputs, so serverless has to exist
before eks (it's kept, so that's always true).

### 4. Optional: the Gemini key for the support chat
Get a key at Google AI Studio (aistudio.google.com → *Get API key*). Store it **once** in
Secrets Manager. The key goes through a pipe, so it isn't saved in your shell history or shown
in the process list:
```bash
read -rs GEMINI_KEY      # paste the key, Enter (nothing is shown)
printf %s "$GEMINI_KEY" | aws secretsmanager create-secret --name damdi/gemini \
  --description "Gemini API key for the Damdi support chat" --secret-string file:///dev/stdin \
  --query Name --output text
unset GEMINI_KEY
```
Not in Terraform on purpose: Terraform keeps every value it manages in its state file. deploy.sh
copies it into the Kubernetes Secret `damdi-gemini` and turns on `SUPPORT_ASSISTANT=gemini`.
Without the secret, the offline demo assistant answers, as before.

### 5. New images (courier-service changed)
`push-images.sh` refuses uncommitted changes. Your tag note in `05-eks.md` counts: move it to a
file outside the repo, or discard it with `git restore docs/cloud/aws/05-eks.md`.
```bash
cd ~/code/java/damdi
git status                         # clean
./scripts/cloud/push-images.sh     # note the new tag
./scripts/cloud/deploy.sh <new tag>
```
The output now says `Support chat: Gemini` (or demo). Check the queue reader started:
```bash
kubectl -n damdi logs deploy/courier-service | grep "photo verification results"
```

### 6. Check it
Two terminals to watch:
```bash
aws logs tail /aws/lambda/damdi-photo-verifier --follow --format short     # the function
kubectl -n damdi logs deploy/courier-service -f | grep -i photo             # the receiver
```
1. On the phone (`https://aws.jkuiplo.xyz`): a customer orders; as the owner accept → cook →
   ready; as `courier@damdi.kz` accept, pick up, then **take a photo of a bag or box**.
   Within a few seconds: the Lambda log shows `Photo checked … verified: true`, courier-service
   logs `Photo verified`, the order is **DELIVERED**.
2. Do it again with a photo of a **blank wall**: rejected, and the app shows the reason
   (`No order visible in the photo (seen: Wall, …)`). The courier can try again.
3. What the AI saw (the full result JSON):
   ```bash
   B=$(terraform -chdir=infra/aws/storage output -raw bucket_processed)
   aws s3 ls "s3://$B/verifications/" --recursive | tail -3
   aws s3 cp "s3://$B/<key from the list>" - | jq '{verified, reason, labels: .details.labels}'
   ```
4. The queue: *SQS* → `damdi-photo-results` → *Monitoring*: *Number of messages sent / received
   / deleted* go up by one per photo.
5. Support chat (if Gemini is on): as a customer, open support and ask "Where is my order?".
   The answer mentions your real recent order.

### 7. Exercise: the dead-letter queue
Send a message courier-service can't understand:
```bash
Q=$(terraform -chdir=infra/aws/serverless output -raw results_queue_url)
aws sqs send-message --queue-url "$Q" --message-body 'this is not a photo result'
```
courier-service logs `Unreadable photo result left for the dead-letter queue` every ~60 s.
After 5 tries (~5 min) SQS moves it: *SQS* → `damdi-photo-results-dlq` → *Send and receive
messages* → *Poll for messages* shows it. A real system would alarm on "DLQ not empty".

## End of session
Nothing new: **serverless stays** (no cost while idle). The usual order: helm uninstall →
no ALB left → eks → database → network. A photo uploaded while the cluster is down still gets
checked; its verdict waits in the queue (4 days) for courier-service.

## Checklist
- [ ] `detect-labels` by hand returned labels
- [ ] The Lambda's trigger is S3 (console), logs appear in CloudWatch
- [ ] A bag/box photo → DELIVERED; a wall photo → rejected with the reason
- [ ] The result JSON in `processed-data/verifications/` lists Rekognition's labels
- [ ] SQS counters move; the bad test message ended in the DLQ
- [ ] (Optional) The support chat answers with Gemini
- [ ] You can explain: what "serverless" means and why the stack can stay; what the execution role
      allows; why a queue instead of an HTTP call; what visibility timeout and DLQ do
