{{/* Labels every object gets. "name" identifies the component, "part-of" the whole app. */}}
{{- define "damdi.labels" -}}
app.kubernetes.io/name: {{ .name }}
app.kubernetes.io/part-of: damdi
app.kubernetes.io/managed-by: {{ .root.Release.Service }}
helm.sh/chart: {{ .root.Chart.Name }}-{{ .root.Chart.Version }}
{{- end }}

{{/* Full image reference: <registry>/<repository>:<tag> */}}
{{- define "damdi.image" -}}
{{- with .root.Values.image.registry }}{{ . }}/{{ end }}{{ .repository }}:{{ required "image.tag is required: the git commit of the images" .root.Values.image.tag }}
{{- end }}

{{/* Hardened container defaults: no root, no privilege escalation, no extra Linux capabilities. */}}
{{- define "damdi.containerSecurity" -}}
allowPrivilegeEscalation: false
capabilities:
  drop: ["ALL"]
{{- end }}

{{/*
One Spring Boot service: ServiceAccount (its identity; the pod IAM role attaches to it),
Deployment (what runs, how many, how to check it), Service (stable internal name).
Called as: include "damdi.springService" (dict "root" $ "name" "order-service" "env" (dict ...))
*/}}
{{- define "damdi.springService" -}}
{{- $root := .root -}}
{{- $s := index $root.Values.services .name -}}
apiVersion: v1
kind: ServiceAccount
metadata:
  name: {{ .name }}
  labels:
    {{- include "damdi.labels" . | nindent 4 }}
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: {{ .name }}
  labels:
    {{- include "damdi.labels" . | nindent 4 }}
spec:
  {{- if not $root.Values.autoscaling.enabled }}
  replicas: {{ $s.replicas }}
  {{- end }}
  selector:
    matchLabels:
      app.kubernetes.io/name: {{ .name }}
  template:
    metadata:
      labels:
        {{- include "damdi.labels" . | nindent 8 }}
    spec:
      serviceAccountName: {{ .name }}
      # Prefer different servers for the copies of one service.
      topologySpreadConstraints:
        - maxSkew: 1
          topologyKey: kubernetes.io/hostname
          whenUnsatisfiable: ScheduleAnyway
          labelSelector:
            matchLabels:
              app.kubernetes.io/name: {{ .name }}
      terminationGracePeriodSeconds: 40   # graceful shutdown finishes running requests
      securityContext:
        runAsNonRoot: true
        runAsUser: 10001    # the image's "damdi" user (services/*/Dockerfile)
        runAsGroup: 10001
        seccompProfile: { type: RuntimeDefault }
      containers:
        - name: app
          image: {{ include "damdi.image" (dict "root" $root "repository" $s.repository) }}
          imagePullPolicy: {{ $root.Values.image.pullPolicy }}
          ports:
            - { name: http, containerPort: 8080 }
            - { name: management, containerPort: 8081 }
          env:
            - { name: SPRING_PROFILES_ACTIVE, value: {{ $root.Values.profile | quote }} }
            - name: DB_URL
              value: "jdbc:postgresql://{{ required "database.host is required" $root.Values.database.host }}:{{ $root.Values.database.port }}/{{ $s.database }}?sslmode={{ $root.Values.database.sslmode }}"
            - { name: DB_USER, value: {{ $s.dbUser | quote }} }
            - name: DB_PASSWORD
              valueFrom: { secretKeyRef: { name: {{ $root.Values.secrets.app }}, key: {{ $s.dbPasswordKey }} } }
            - name: JWT_SECRET
              valueFrom: { secretKeyRef: { name: {{ $root.Values.secrets.app }}, key: JWT_SECRET } }
            - { name: PLATFORM_TIMEZONE, value: {{ $root.Values.common.timezone | quote }} }
            - { name: DB_POOL_SIZE, value: {{ $root.Values.common.dbPoolSize | quote }} }
            {{- range $k, $v := .env }}
            - { name: {{ $k }}, value: {{ $v | quote }} }
            {{- end }}
            {{- range $k, $v := $s.env }}
            - { name: {{ $k }}, value: {{ $v | quote }} }
            {{- end }}
            {{- /* optional secrets, ENV_NAME: secret-name (the key in the Secret = ENV_NAME) */}}
            {{- range $k, $v := $s.secretEnv }}
            - name: {{ $k }}
              valueFrom: { secretKeyRef: { name: {{ $v }}, key: {{ $k }} } }
            {{- end }}
            {{- if and .storage $root.Values.storage.credentialsSecret }}
            - name: S3_ACCESS_KEY
              valueFrom: { secretKeyRef: { name: {{ $root.Values.storage.credentialsSecret }}, key: S3_ACCESS_KEY } }
            - name: S3_SECRET_KEY
              valueFrom: { secretKeyRef: { name: {{ $root.Values.storage.credentialsSecret }}, key: S3_SECRET_KEY } }
            {{- end }}
          resources:
            {{- toYaml $root.Values.spring.resources | nindent 12 }}
          # Started yet? (allows slow Java start-up; liveness/readiness wait for it)
          startupProbe:
            httpGet: { path: /actuator/health/liveness, port: management }
            periodSeconds: 5
            failureThreshold: {{ $root.Values.spring.startupFailureThreshold }}
          # Still alive? If not 3 times in a row, Kubernetes restarts the container.
          livenessProbe:
            httpGet: { path: /actuator/health/liveness, port: management }
            periodSeconds: 10
            failureThreshold: 3
          # Ready for traffic? (database reachable etc.) If not, the Service stops sending requests.
          readinessProbe:
            httpGet: { path: /actuator/health/readiness, port: management }
            periodSeconds: 5
            failureThreshold: 3
          securityContext:
            {{- include "damdi.containerSecurity" . | nindent 12 }}
---
apiVersion: v1
kind: Service
metadata:
  name: {{ .name }}
  labels:
    {{- include "damdi.labels" . | nindent 4 }}
spec:
  selector:
    app.kubernetes.io/name: {{ .name }}
  ports:
    - { name: http, port: 8080, targetPort: http }
{{- end }}

{{/* S3 settings for the services that use storage. */}}
{{- define "damdi.storageEnv" -}}
S3_ENDPOINT: {{ required "storage.endpoint is required" .Values.storage.endpoint }}
S3_PUBLIC_ENDPOINT: {{ .Values.storage.publicEndpoint }}
S3_REGION: {{ .Values.storage.region }}
S3_PATH_STYLE: {{ .Values.storage.pathStyle | quote }}
{{- end }}
