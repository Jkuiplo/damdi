# Phase 4: Docker images → ECR

Nothing new in Terraform: the four repositories exist since Phase 3 (`storage` stack). This
phase fills them. Network and database are **not** needed: destroy them if they're still up.
Cost: ~1–1.5 GB in ECR ≈ $0.10–0.15 a month; uploading is free.

## Words you need

- **Image**: a packaged app (OS files + runtime + your code + start command), built from a
  `Dockerfile`. The same image runs on your laptop, in CI, in Kubernetes.
- **Layer**: each Dockerfile step adds a layer (a set of file changes). Layers are shared and
  cached: a push only uploads layers the registry doesn't have yet, so a second push of a
  service where only your code changed sends a few MB, not the whole JDK.
- **Registry / repository / tag**: the registry is the server
  (`<account>.dkr.ecr.ap-southeast-2.amazonaws.com`), a repository holds the versions of one
  image (`damdi/frontend`), a tag names one version (`:3c9fcda1b2e4`).
- **Our tag = the git commit** (12 characters of `git rev-parse HEAD`). "Which code runs in the
  cluster?" then has an exact answer: `git show <tag>`. The repositories are *immutable*: a tag
  can never point at another image later. That's why the script refuses uncommitted changes.
- **Digest** (`sha256:…`): the fingerprint of the image's content. Same digest = byte-for-byte the
  same image. A tag is a human name; the digest is the truth.
- **Platform**: images are built for one processor type. The Phase 5 servers (t3) are
  `linux/amd64`, like your laptop.
- **Registry login**: ECR doesn't have its own passwords. `aws ecr get-login-password` turns your
  AWS identity into a 12-hour registry password, which `docker login` stores in
  `~/.docker/config.json`. In Kubernetes, the nodes' IAM role does the same automatically.

## The code change in this phase

restaurant-service and courier-service used to *require* `S3_ACCESS_KEY`/`S3_SECRET_KEY`.
Now (class `S3Credentials` in both): key set → that key (local MinIO, Yandex, unchanged);
key empty → the AWS SDK's default credential chain, which in Phase 5 finds the **pod's IAM
role** (EKS Pod Identity). The services on AWS then hold no S3 password at all. Unit tests in
both services; all tests pass (restaurant 74, courier 68).

## Steps

```bash
export AWS_PROFILE=damdi
cd ~/code/java/damdi        # repository root
git status                  # must be clean: the tag is the commit
```

### 1. One image by hand: the frontend (small, quick)
```bash
REGION=ap-southeast-2
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
REGISTRY=$ACCOUNT.dkr.ecr.$REGION.amazonaws.com
TAG=$(git rev-parse --short=12 HEAD)
echo "$REGISTRY  $TAG"

# log docker in to your registry (12 h)
aws ecr get-login-password | docker login --username AWS --password-stdin "$REGISTRY"

# build, with a local name first
docker build --platform linux/amd64 -t damdi/frontend:"$TAG" frontend
docker image ls damdi/frontend           # size
docker history damdi/frontend:"$TAG"     # the layers, one per Dockerfile step

# give the same image its registry name, and push
docker tag damdi/frontend:"$TAG" "$REGISTRY/damdi/frontend:$TAG"
docker push "$REGISTRY/damdi/frontend:$TAG"   # watch the layers upload; note the digest at the end
```

### 2. The rest with the script
```bash
./scripts/cloud/push-images.sh    # builds + pushes the 3 services; skips frontend (already there)
```
The first build of each Java service downloads Maven dependencies inside Docker (a few minutes).
The upload to Sydney depends on your connection: about 200 MB per service the first time.
At the end it prints the newest images and **the tag to deploy in Phase 5**.

### 3. Look at it
In the console, *ECR* → *Private repositories* → `damdi/order-service`: the tag, size, digest,
pushed at, and **Scan status** → *Vulnerabilities* (CVEs found in the OS and libraries, by
severity). From the terminal:
```bash
aws ecr describe-images --repository-name damdi/order-service \
  --query 'imageDetails[].[imageTags[0],imageDigest,imageSizeInBytes]' --output table
./scripts/cloud/check-images.sh "$TAG" order-service
```
BuildKit can publish an OCI index under the tag, even for one platform. The scan belongs
to the Linux/amd64 image inside that index. The script resolves its digest and also
handles direct image tags. Omit the service name to check all four images.
The size in ECR is the *compressed* size, smaller than `docker image ls` shows.

### 4. The round trip: delete locally, pull back
```bash
docker rmi "$REGISTRY/damdi/frontend:$TAG" damdi/frontend:"$TAG"
docker pull "$REGISTRY/damdi/frontend:$TAG"   # same digest as at push time
```
That pull is exactly what a Kubernetes node will do in Phase 5.

### 5. Disk
Builds leave cache behind. Now and then: `docker builder prune` (build cache) and
`docker image prune` (images without a name).

## Checklist
- [ ] All four repositories contain an image with the same tag (= your current commit)
- [ ] You saw the layers upload, and know why the second push of a service is faster
- [ ] You looked at one image's vulnerability scan
- [ ] `docker pull` from ECR worked after deleting the local copy
- [ ] You can explain tag vs digest, and why the tags are immutable
