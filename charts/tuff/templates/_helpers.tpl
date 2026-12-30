{{- define "tuff.name" -}}
{{- if contains "tuff" .Release.Name }}{{ .Release.Name | trunc 50 | trimSuffix "-" }}{{ else }}{{ printf "%s-tuff" .Release.Name | trunc 50 | trimSuffix "-" }}{{ end }}
{{- end }}

{{- define "tuff.selector" -}}
app.kubernetes.io/name: tuff
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}

{{- define "tuff.labels" -}}
{{ include "tuff.selector" . }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version | quote }}
{{- end }}

{{- define "tuff.secret" -}}
{{- .Values.existingSecret | default (include "tuff.name" .) }}
{{- end }}

{{- define "tuff.host" -}}
{{- (urlParse .Values.appUrl).hostname }}
{{- end }}

{{- /* A role's connection, its password put in by Kubernetes from the variable named before it. */ -}}
{{- define "tuff.databaseUrl" -}}
{{- $v := .root.Values -}}
{{- $host := ternary (printf "%s-postgres" (include "tuff.name" .root)) $v.externalDatabase.host $v.postgres.enabled -}}
{{- $port := ternary 5432 ($v.externalDatabase.port | int) $v.postgres.enabled -}}
{{- $name := ternary "tracker" $v.externalDatabase.name $v.postgres.enabled -}}
{{- $params := ternary "" $v.externalDatabase.params $v.postgres.enabled -}}
postgres://{{ .user }}:$({{ .password }})@{{ $host }}:{{ $port }}/{{ $name }}{{ with $params }}?{{ . }}{{ end }}
{{- end }}

{{- define "tuff.env" -}}
{{- $secret := include "tuff.secret" . -}}
{{- $owner := ternary "tracker" .Values.externalDatabase.user .Values.postgres.enabled -}}
{{- range $key := list "POSTGRES_PASSWORD" "APP_DB_PASSWORD" "WORKER_DB_PASSWORD" "JWT_SECRET" "ENCRYPTION_KEY" }}
- name: {{ $key }}
  valueFrom: { secretKeyRef: { name: {{ $secret }}, key: {{ $key }} } }
{{- end }}
- name: SETUP_TOKEN
  valueFrom: { secretKeyRef: { name: {{ $secret }}, key: SETUP_TOKEN, optional: true } }
- name: DATABASE_URL
  value: {{ include "tuff.databaseUrl" (dict "root" . "user" $owner "password" "POSTGRES_PASSWORD") | quote }}
- name: DATABASE_URL_APP
  value: {{ include "tuff.databaseUrl" (dict "root" . "user" "tracker_app" "password" "APP_DB_PASSWORD") | quote }}
- name: DATABASE_URL_WORKER
  value: {{ include "tuff.databaseUrl" (dict "root" . "user" "tracker_worker" "password" "WORKER_DB_PASSWORD") | quote }}
- name: APP_URL
  value: {{ required "appUrl is required: the address people open, like https://tuff.example.com" .Values.appUrl | quote }}
- name: OWNER_EMAIL
  value: {{ .Values.ownerEmail | quote }}
- { name: NODE_ENV, value: production }
- { name: PORT, value: "8787" }
- { name: STORAGE_DIR, value: /data/storage }
- { name: WEB_DIR, value: /app/web/dist }
{{- $ours := list "POSTGRES_PASSWORD" "APP_DB_PASSWORD" "WORKER_DB_PASSWORD" "JWT_SECRET" "ENCRYPTION_KEY" "SETUP_TOKEN" "DATABASE_URL" "DATABASE_URL_APP" "DATABASE_URL_WORKER" "APP_URL" "OWNER_EMAIL" "NODE_ENV" "PORT" "STORAGE_DIR" "WEB_DIR" "MIGRATE_ON_START" "BACKUP_DIR" }}
{{- range $k, $v := .Values.env }}
{{- if has $k $ours }}{{ fail (printf "env.%s is set by the chart; see values.yaml for where it comes from" $k) }}{{ end }}
- name: {{ $k }}
  value: {{ $v | toString | quote }}
{{- end }}
{{- end }}

{{- define "tuff.container" -}}
image: {{ printf "%s:%s" .Values.image.repository (.Values.image.tag | default .Chart.AppVersion) | quote }}
imagePullPolicy: {{ .Values.image.pullPolicy }}
securityContext:
  allowPrivilegeEscalation: false
  readOnlyRootFilesystem: true
  capabilities: { drop: [ALL] }
{{- with .Values.envSecret }}
envFrom:
  - secretRef: { name: {{ . }} }
{{- end }}
{{- end }}
