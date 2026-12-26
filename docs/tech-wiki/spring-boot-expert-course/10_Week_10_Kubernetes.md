---
mdx:
  format: md
---

# Week 10 - Kubernetes

> **Goal of this week:** run the bookstore on Kubernetes. Learn the handful of objects that matter (Pods, Deployments, Services, ConfigMaps, Secrets, Ingress), connect them to what Spring Boot already offers (health probes, graceful shutdown, environment configuration), and see which week 7-8 pieces Kubernetes replaces.
>
> **Prerequisites:** [Week 9](09_Week_9_Docker.md) (images built). A local cluster: minikube, kind, k3d or Docker Desktop's Kubernetes, and `kubectl`.
>
> Previous: [Week 9 - Docker](09_Week_9_Docker.md) · Next: [Week 11 - Reactive Spring](11_Week_11_Reactive_Spring_WebFlux_and_R2DBC.md)

> **How this week was checked.** No Kubernetes cluster was available while writing this course, so **nothing was deployed** here. What *was* run: the new `kubernetes` Spring profile in all three services, together on one machine with the addresses pointed at `localhost`, including an order through the gateway, the ConfigMap-style settings file, and the probe endpoints (section 4); `kubectl kustomize` rendering all 13 objects; a script cross-checking them (selectors against labels, Service ports against container ports, probe ports, the Ingress backend, the autoscaler target, pinned image tags, memory limits); and the full test suite. The `kubectl` outputs in section 10 are what to expect, not captured output.

## Table of Contents
1. [What Kubernetes Does](#1-what-kubernetes-does)
2. [The Objects You Need](#2-the-objects-you-need)
3. [What Kubernetes Replaces](#3-what-kubernetes-replaces)
4. [A Kubernetes Profile for the Services](#4-a-kubernetes-profile-for-the-services)
5. [Deployment and Service](#5-deployment-and-service)
6. [Probes - Liveness, Readiness, Startup](#6-probes---liveness-readiness-startup)
7. [Resources, JVM Memory and Autoscaling](#7-resources-jvm-memory-and-autoscaling)
8. [Configuration and Secrets](#8-configuration-and-secrets)
9. [Ingress, the Database and Network Policy](#9-ingress-the-database-and-network-policy)
10. [Deploying It](#10-deploying-it)
11. [Rolling Updates and Zero-Downtime Shutdown](#11-rolling-updates-and-zero-downtime-shutdown)
12. [Debugging Pods](#12-debugging-pods)
13. [Beyond the Basics](#13-beyond-the-basics)
14. [Common Mistakes](#14-common-mistakes)
15. [Terms Explained](#15-terms-explained)
16. [Weekly Build - Bookstore on a Cluster](#16-weekly-build---bookstore-on-a-cluster)
17. [Interview Questions](#17-interview-questions)
18. [Cheat Sheet](#18-cheat-sheet)

---

## 1. What Kubernetes Does

Compose (week 9) runs containers on **one** machine. Kubernetes runs them on a **cluster** of machines (nodes) and keeps them running:

- **Desired state.** You declare "2 copies of catalog-service, image 1.0.0, 512 MB each". Kubernetes makes it so, and keeps it so: a crashed container is restarted, a lost node's pods are recreated elsewhere.
- **Scheduling.** It places pods on nodes with enough free CPU and memory.
- **Service discovery and load balancing.** Stable names and addresses for groups of pods.
- **Rolling updates and rollbacks.** New versions replace old ones gradually.
- **Configuration and secrets.** Injected at runtime.

You describe objects in YAML and send them to the cluster's API with `kubectl apply`. Controllers inside the cluster keep comparing the actual state with yours and correcting differences.

## 2. The Objects You Need

| Object | What it is |
|---|---|
| **Pod** | One or more containers that run together, sharing a network address. The smallest unit; normally you don't create pods yourself |
| **Deployment** | "Keep N identical pods of this template running", with rolling updates |
| **StatefulSet** | Like a Deployment, but each pod has a stable name and its own disk (databases) |
| **Service** | A stable name and virtual IP in front of a set of pods, chosen by **labels** |
| **ConfigMap / Secret** | Configuration / sensitive values, as environment variables or files |
| **Ingress** | HTTP routing from outside the cluster to Services |
| **HorizontalPodAutoscaler** | Changes a Deployment's replica count based on metrics |
| **Namespace** | A named group of objects (`bookstore`) |
| **PersistentVolumeClaim** | A request for storage that outlives pods |

**Labels and selectors** connect them. The Deployment's pods carry `app: catalog-service`; the Service sends traffic to every *ready* pod with that label.

## 3. What Kubernetes Replaces

Several things weeks 7 and 8 built are provided by the platform:

| Week 7-8 piece | On Kubernetes |
|---|---|
| Eureka (discovery) | **Services** and cluster DNS: `http://catalog-service:8081` |
| Client-side health-checked lists | **Readiness probes**: unready pods are removed from the Service |
| Config server | **ConfigMaps** (and Secrets) |
| Restarting crashed processes | The kubelet restarts containers; Deployments replace pods |
| API gateway | Still useful (JWT, `X-User`, routes); an Ingress is in front of it |

You can keep Eureka and the config server on Kubernetes, and Spring Cloud Kubernetes can read ConfigMaps and discover Services. This course takes the simpler, common path: **let Kubernetes do it**.

Resilience4j stays. Kubernetes doesn't retry failed calls between services or stop calling a slow one.

## 4. A Kubernetes Profile for the Services

Instead of separate code, each service gets an `application-kubernetes.yml`, active with `SPRING_PROFILES_ACTIVE=kubernetes`.

The catalog only turns Eureka off:

```yaml
# Active when SPRING_PROFILES_ACTIVE=kubernetes (week 10).
# Kubernetes Services replace Eureka: other pods reach this one at http://catalog-service:8081.
eureka:
  client:
    enabled: false
server:
  shutdown: graceful            # finish in-flight requests when the pod is stopped (default in Boot 3.4+)
```

The order service also stops using the config server, reads its settings from a mounted file, and lists the catalog's **Service** as its only "instance":

```yaml
# Active when SPRING_PROFILES_ACTIVE=kubernetes (week 10).
# Kubernetes Services replace Eureka, and a ConfigMap replaces the config server.
eureka:
  client:
    enabled: false
spring:
  cloud:
    config:
      enabled: false            # settings come from the ConfigMap mounted at /config (see the Deployment)
    discovery:
      client:
        simple:
          instances:
            # One address: the Service. Kubernetes spreads calls over the ready pods behind it.
            catalog-service:
              - uri: ${CATALOG_URL:http://catalog-service:8081}
  config:
    import: optional:file:${CONFIG_DIR:/config}/order-service.yml
```

**`SimpleDiscoveryClient`** comes with Spring Cloud: instances listed in configuration instead of a registry. The `@LoadBalanced` `RestClient` and the gateway's `lb://` routes keep working unchanged; they now resolve to the Service name, and Kubernetes spreads calls over the pods.

The gateway, same idea. Its health-checking load balancer from week 8 is switched back to the default, because a Service already hides unready pods:

```yaml
# Active when SPRING_PROFILES_ACTIVE=kubernetes (week 10).
eureka:
  client:
    enabled: false
spring:
  cloud:
    loadbalancer:
      # Each "instance" is now a Service, which already sends traffic only to ready pods.
      # Health-checking the Service itself would only add a way to drop it for 2 s.
      configurations: default
    discovery:
      client:
        simple:
          instances:
            catalog-service:
              - uri: ${CATALOG_URL:http://catalog-service:8081}
            order-service:
              - uri: ${ORDERS_URL:http://order-service:8082}
```

**Verified locally.** All three services ran with the `kubernetes` profile on one machine, with `CATALOG_URL`/`ORDERS_URL` pointing at `localhost` and `CONFIG_DIR` at a folder holding `order-service.yml` with `max-quantity: 2`:

```text
liveness={"status":"UP"} readiness={"status":"UP"}         (all three)
GET  /api/catalog/books/1             -> 200  Malgudi Days
POST /api/orders  quantity 1          -> 201  customer asha
POST /api/orders  quantity 3          -> 400  "At most 2 copies per order"   <- the mounted file
no Eureka errors in any log
```

**A gotcha found here.** The order service still tried to reach the config server at startup (`Fetching config from server at http://localhost:8888`, then gave up because the import is `optional:`). `spring.cloud.config.enabled: false` in the profile file came **too late**: imports are processed before profile files are read. Setting it as an environment variable works: zero attempts. That's why the Deployment sets `SPRING_CLOUD_CONFIG_ENABLED=false`.

## 5. Deployment and Service

```yaml
apiVersion: v1
kind: Service
metadata:
  name: catalog-service          # other pods call http://catalog-service:8081
  namespace: bookstore
spec:
  selector:
    app: catalog-service
  ports:
    - port: 8081
      targetPort: http
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: catalog-service
  namespace: bookstore
spec:
  replicas: 2
  selector:
    matchLabels:
      app: catalog-service
  strategy:
    rollingUpdate:
      maxUnavailable: 0           # never go below 2 ready pods during an update
      maxSurge: 1
  template:
    metadata:
      labels:
        app: catalog-service
    spec:
      securityContext:
        runAsNonRoot: true        # refuse to start if the image would run as root
      terminationGracePeriodSeconds: 40
      containers:
        - name: app
          image: ghcr.io/your-name/bookstore-catalog-service:1.0.0   # a versioned tag, never :latest
          ports:
            - name: http
              containerPort: 8081
          env:
            - name: SPRING_PROFILES_ACTIVE
              value: kubernetes
            - name: SPRING_DATASOURCE_URL
              value: jdbc:mysql://mysql:3306/catalog
            - name: SPRING_DATASOURCE_USERNAME
              value: bookstore
            - name: SPRING_DATASOURCE_PASSWORD
              valueFrom:
                secretKeyRef: { name: bookstore-secrets, key: catalog-db-password }
          resources:
            requests: { cpu: 250m, memory: 512Mi }   # what the scheduler reserves
            limits: { memory: 512Mi }                # the JVM sizes its heap from this
          startupProbe:                              # give a slow start up to 30 x 2 s
            httpGet: { path: /actuator/health/liveness, port: http }
            periodSeconds: 2
            failureThreshold: 30
          livenessProbe:                             # failing -> the container is restarted
            httpGet: { path: /actuator/health/liveness, port: http }
            periodSeconds: 10
          readinessProbe:                            # failing -> removed from the Service, not restarted
            httpGet: { path: /actuator/health/readiness, port: http }
            periodSeconds: 5
          lifecycle:
            preStop:                                 # let the Service stop sending traffic before shutdown starts
              sleep: { seconds: 5 }
---
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: catalog-service
  namespace: bookstore
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: catalog-service
  minReplicas: 2
  maxReplicas: 6
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 70   # % of the CPU *request*
```

Read it top to bottom:
- **Service `catalog-service`**: other pods call `http://catalog-service:8081` (in the same namespace; the full name is `catalog-service.bookstore.svc.cluster.local`). `targetPort: http` refers to the container port by name.
- **Deployment**: 2 replicas; `selector.matchLabels` must match the template's labels.
- **`securityContext.runAsNonRoot`**: refuses to run an image whose user is root (week 9 created uid 10001).
- **Image tag** `1.0.0`. With `:latest`, you can't tell which version is running, and a rollback has nothing to roll back to.
- **Environment**: the profile, the database URL (the `mysql` Service), and the password from a Secret.
- The probes, resources and `preStop` are explained in the next sections.

## 6. Probes - Liveness, Readiness, Startup

| Probe | Question | When it fails |
|---|---|---|
| **Startup** | Has the app finished starting? | Keeps waiting (up to `failureThreshold × periodSeconds`); the other probes wait for it |
| **Liveness** | Is the app alive, or stuck beyond repair? | The container is **restarted** |
| **Readiness** | Can it take traffic right now? | Removed from the Service; **not** restarted |

Spring Boot provides both endpoints: `/actuator/health/liveness` and `/actuator/health/readiness`. They're on automatically when Boot detects Kubernetes; week 3 turned them on explicitly with probe groups.

**What belongs in which:**
- **Liveness** should check only the app itself. If it included the database, a database outage would make Kubernetes restart every pod in a loop, which fixes nothing and makes things worse.
- **Readiness** can include things the pod needs to do its job (week 3's readiness group includes `db`): while the database is unreachable, the pod stops receiving traffic and comes back by itself.
- **Startup** protects slow starts. JVM apps take several seconds; without it, a strict liveness probe can kill the app before it has started.

Boot also manages the states: `ReadinessState.REFUSING_TRAFFIC` during startup and shutdown, and you can publish it yourself (`AvailabilityChangeEvent.publish(...)`) to take a pod out of rotation, for example during a long cache warm-up.

## 7. Resources, JVM Memory and Autoscaling

```yaml
resources:
  requests: { cpu: 250m, memory: 512Mi }   # reserved for scheduling (250m = a quarter of a CPU)
  limits:   { memory: 512Mi }              # above this, the container is killed (OOMKilled)
```

- **Requests** decide where a pod fits. **Limits** are enforced.
- A **memory limit** is essential for the JVM: with week 9's `MaxRAMPercentage=75`, the heap gets ~384 MB of 512 MB.
- Setting **memory request = limit** avoids surprises: the pod never relies on memory the node might not have.
- **CPU limits** are often left out: they **throttle** the process, and JVMs (JIT compilation, garbage collection) suffer from that, especially during startup. Requests still give fair sharing.

**HorizontalPodAutoscaler** (bottom of `20-catalog.yaml`): between 2 and 6 catalog pods, aiming at 70% of the CPU **request**. It needs the metrics-server add-on (`minikube addons enable metrics-server`). CPU isn't always the right signal: request rate, queue length or Kafka consumer lag (week 5) often are, through custom metrics or KEDA.

## 8. Configuration and Secrets

The order service's settings are a ConfigMap, mounted as a file:

```yaml
# Replaces the config server: the file is mounted at /config/order-service.yml.
# Change it with "kubectl apply", then roll the pods: kubectl -n bookstore rollout restart deploy/order-service
apiVersion: v1
kind: ConfigMap
metadata:
  name: order-service-config
  namespace: bookstore
data:
  order-service.yml: |
    orders:
      max-quantity: 5
---
apiVersion: v1
kind: Service
metadata:
  name: order-service
  namespace: bookstore
spec:
  selector:
    app: order-service
  ports:
    - port: 8082
      targetPort: http
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: order-service
  namespace: bookstore
spec:
  replicas: 2
  selector:
    matchLabels:
      app: order-service
  template:
    metadata:
      labels:
        app: order-service
    spec:
      securityContext:
        runAsNonRoot: true
      terminationGracePeriodSeconds: 40
      containers:
        - name: app
          image: ghcr.io/your-name/bookstore-order-service:1.0.0
          ports:
            - name: http
              containerPort: 8082
          env:
            - name: SPRING_PROFILES_ACTIVE
              value: kubernetes
            - name: SPRING_CLOUD_CONFIG_ENABLED   # must be set here: a profile file is read too late
              value: "false"
          volumeMounts:
            - name: config
              mountPath: /config
              readOnly: true
          resources:
            requests: { cpu: 250m, memory: 512Mi }
            limits: { memory: 512Mi }
          startupProbe:
            httpGet: { path: /actuator/health/liveness, port: http }
            periodSeconds: 2
            failureThreshold: 30
          livenessProbe:
            httpGet: { path: /actuator/health/liveness, port: http }
            periodSeconds: 10
          readinessProbe:
            httpGet: { path: /actuator/health/readiness, port: http }
            periodSeconds: 5
          lifecycle:
            preStop:
              sleep: { seconds: 5 }
      volumes:
        - name: config
          configMap:
            name: order-service-config
```

The ConfigMap's `order-service.yml` key becomes `/config/order-service.yml` in the container, which the `kubernetes` profile imports. To change a setting, edit and `kubectl apply`, then **restart the pods**: `kubectl rollout restart deploy/order-service`. (The mounted file does update by itself after up to a minute or so, but the running app doesn't re-read it. Spring Cloud Kubernetes can do that if you need it.)

**Secrets** are created from the command line, so the values never enter Git:

```bash
kubectl -n bookstore create secret generic bookstore-secrets \
  --from-literal=catalog-db-password="$(openssl rand -base64 24)" \
  --from-literal=jwt-secret="$(openssl rand -base64 48)"
```

Kubernetes Secrets are only **base64-encoded**, not encrypted, unless the cluster enables encryption at rest. Restrict who can read them (RBAC). Production setups often sync them from a real secret store (External Secrets Operator with AWS Secrets Manager, Vault, …) or commit them encrypted (Sealed Secrets, SOPS).

## 9. Ingress, the Database and Network Policy

The gateway, with an Ingress as the way in from outside:

```yaml
apiVersion: v1
kind: Service
metadata:
  name: api-gateway
  namespace: bookstore
spec:
  selector:
    app: api-gateway
  ports:
    - port: 80
      targetPort: http
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api-gateway
  namespace: bookstore
spec:
  replicas: 2
  selector:
    matchLabels:
      app: api-gateway
  template:
    metadata:
      labels:
        app: api-gateway
    spec:
      securityContext:
        runAsNonRoot: true
      terminationGracePeriodSeconds: 40
      containers:
        - name: app
          image: ghcr.io/your-name/bookstore-api-gateway:1.0.0
          ports:
            - name: http
              containerPort: 8080
          env:
            - name: SPRING_PROFILES_ACTIVE
              value: kubernetes            # add ",dev" only on a learning cluster: it enables POST /dev/token
            - name: JWT_SECRET
              valueFrom:
                secretKeyRef: { name: bookstore-secrets, key: jwt-secret }
          resources:
            requests: { cpu: 250m, memory: 512Mi }
            limits: { memory: 512Mi }
          startupProbe:
            httpGet: { path: /actuator/health/liveness, port: http }
            periodSeconds: 2
            failureThreshold: 30
          livenessProbe:
            httpGet: { path: /actuator/health/liveness, port: http }
            periodSeconds: 10
          readinessProbe:
            httpGet: { path: /actuator/health/readiness, port: http }
            periodSeconds: 5
          lifecycle:
            preStop:
              sleep: { seconds: 5 }
---
# The way in from outside the cluster. Needs an ingress controller (minikube: "minikube addons enable ingress").
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: bookstore
  namespace: bookstore
spec:
  ingressClassName: nginx
  rules:
    - host: bookstore.localtest.me      # resolves to 127.0.0.1
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: api-gateway
                port:
                  number: 80
```

`bookstore.localtest.me` is a public DNS name that always resolves to 127.0.0.1, handy for local clusters. In production you'd add your domain and TLS (cert-manager issues certificates automatically).

MySQL, as a StatefulSet with its own disk:

```yaml
# MySQL for the catalog. A StatefulSet gives the pod a stable name and its own disk (PersistentVolumeClaim).
# Fine for learning; in production use a managed database (RDS, Cloud SQL, ...) or an operator.
apiVersion: v1
kind: Service
metadata:
  name: mysql
  namespace: bookstore
spec:
  selector:
    app: mysql
  ports:
    - port: 3306
---
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: mysql
  namespace: bookstore
spec:
  serviceName: mysql
  replicas: 1
  selector:
    matchLabels:
      app: mysql
  template:
    metadata:
      labels:
        app: mysql
    spec:
      containers:
        - name: mysql
          image: mysql:8.4
          ports:
            - containerPort: 3306
          env:
            - name: MYSQL_DATABASE
              value: catalog
            - name: MYSQL_USER
              value: bookstore
            - name: MYSQL_PASSWORD
              valueFrom:
                secretKeyRef: { name: bookstore-secrets, key: catalog-db-password }
            - name: MYSQL_RANDOM_ROOT_PASSWORD
              value: "yes"
          readinessProbe:
            exec:
              command: ["mysqladmin", "ping", "-h", "localhost"]
            periodSeconds: 5
          resources:
            requests: { cpu: 250m, memory: 512Mi }
            limits: { memory: 1Gi }
          volumeMounts:
            - name: data
              mountPath: /var/lib/mysql
  volumeClaimTemplates:
    - metadata:
        name: data
      spec:
        accessModes: ["ReadWriteOnce"]
        resources:
          requests:
            storage: 1Gi
```

Databases on Kubernetes are possible but take real operational care: backups, upgrades, failover. A managed database (RDS, Cloud SQL, Azure Database) is usually the better choice in production; then only the URL and credentials change.

Week 8 trusted the `X-User` header only "if services can't be reached except through the gateway". A NetworkPolicy makes that true:

```yaml
# Only the gateway may call the services, so the X-User header (week 8) can be trusted.
# Enforced only if the cluster's network plugin supports NetworkPolicy (Calico, Cilium, ...).
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: services-only-from-gateway
  namespace: bookstore
spec:
  podSelector:
    matchExpressions:
      - { key: app, operator: In, values: [catalog-service, order-service] }
  policyTypes: [Ingress]
  ingress:
    - from:
        - podSelector:
            matchExpressions:
              - { key: app, operator: In, values: [api-gateway, order-service] }   # orders call the catalog
```

Policies are enforced only by network plugins that support them (Calico, Cilium, …); minikube needs `--cni=calico`.

Everything is tied together with **Kustomize**, built into `kubectl`:

```yaml
# kubectl apply -k k8s/     (after creating the secret, see the lesson)
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
namespace: bookstore
resources:
  - 00-namespace.yaml
  - 10-mysql.yaml
  - 20-catalog.yaml
  - 30-orders.yaml
  - 40-gateway.yaml
  - 50-network-policy.yaml
```

Kustomize **overlays** (`k8s/overlays/prod/` patching replicas, image tags and resources) are a common way to manage environments; **Helm** charts are the other.

## 10. Deploying It

With minikube (other clusters are similar):

```bash
minikube start --memory=6g --cpus=4
minikube addons enable ingress
minikube addons enable metrics-server

# Build the images straight into minikube's Docker, so no registry is needed:
eval $(minikube docker-env)
for m in catalog-service order-service api-gateway; do
  docker build --build-arg MODULE=$m -t ghcr.io/your-name/bookstore-$m:1.0.0 .
done

kubectl apply -f k8s/00-namespace.yaml
kubectl -n bookstore create secret generic bookstore-secrets \
  --from-literal=catalog-db-password="$(openssl rand -base64 24)" \
  --from-literal=jwt-secret="$(openssl rand -base64 48)"
kubectl apply -k k8s/
kubectl -n bookstore get pods -w          # watch them become READY
```

Expected, after a minute or two (not captured here):

```text
NAME                               READY   STATUS    RESTARTS
api-gateway-7d9c...                1/1     Running   0
api-gateway-7d9c...                1/1     Running   0
catalog-service-5f6b...            1/1     Running   0        (maybe 1-2 restarts if MySQL was slow)
catalog-service-5f6b...            1/1     Running   0
mysql-0                            1/1     Running   0
order-service-6c8d...              1/1     Running   0
order-service-6c8d...              1/1     Running   0
```

Then try it:

```bash
curl http://bookstore.localtest.me/api/catalog/books     # through Ingress -> gateway -> catalog
# or, without an Ingress controller:
kubectl -n bookstore port-forward svc/api-gateway 8080:80
curl localhost:8080/api/catalog/books
```

For orders you need a token. To use `/dev/token` on a learning cluster, set `SPRING_PROFILES_ACTIVE=kubernetes,dev` in the gateway Deployment.

## 11. Rolling Updates and Zero-Downtime Shutdown

Change the image tag and apply. Kubernetes starts a new pod, waits until it's **ready**, then stops an old one, and repeats. `maxUnavailable: 0` and `maxSurge: 1` mean capacity never drops.

```bash
kubectl -n bookstore set image deploy/catalog-service app=ghcr.io/your-name/bookstore-catalog-service:1.0.1
kubectl -n bookstore rollout status deploy/catalog-service
kubectl -n bookstore rollout undo deploy/catalog-service     # back to the previous version
```

**Stopping a pod without dropping requests** has a subtle race. When a pod is deleted, two things happen *at the same time*: the pod gets `SIGTERM`, and the endpoint is removed from the Service. The removal takes a moment to reach every node, so requests can still arrive after the app has started shutting down. Hence:

1. **`preStop: sleep 5`**: the container keeps serving for 5 more seconds while the removal propagates. (The `sleep` action needs Kubernetes 1.30+; on older clusters use `exec: command: ["sleep", "5"]`, which needs a shell in the image.)
2. **Graceful shutdown** (`server.shutdown: graceful`, the default since Boot 3.4): after `SIGTERM`, stop accepting connections and wait for in-flight requests, up to `spring.lifecycle.timeout-per-shutdown-phase` (30 s).
3. **`terminationGracePeriodSeconds: 40`**: Kubernetes waits this long in total before `SIGKILL`. It must be longer than the preStop sleep plus the shutdown timeout.

Week 9's exec-form `ENTRYPOINT` matters here: `SIGTERM` must reach Java.

## 12. Debugging Pods

```bash
kubectl -n bookstore get pods                       # STATUS and RESTARTS first
kubectl -n bookstore describe pod <pod>             # Events at the bottom: why it won't start
kubectl -n bookstore logs <pod>                     # current logs   (--previous: before the last restart)
kubectl -n bookstore logs -l app=catalog-service -f # all pods with a label
kubectl -n bookstore exec -it <pod> -- sh           # if the image has a shell
kubectl -n bookstore port-forward <pod> 9000:8081   # reach one pod directly
kubectl -n bookstore get events --sort-by=.lastTimestamp
kubectl -n bookstore top pods                       # CPU / memory (metrics-server)
```

| Status | Usual cause |
|---|---|
| `ImagePullBackOff` | Wrong image name or tag, or a private registry without `imagePullSecrets` |
| `CrashLoopBackOff` | The app exits at startup: read `logs --previous` |
| `OOMKilled` (in `describe`) | Over the memory limit: raise it or lower `MaxRAMPercentage` |
| `Pending` | No node has the requested CPU/memory, or the PVC can't be bound |
| Running but `0/1` READY | Readiness probe failing: `describe` shows why |
| `CreateContainerConfigError` | A missing Secret or ConfigMap key |

## 13. Beyond the Basics

- **Helm**: packages of templated manifests, with versioned releases.
- **GitOps** (Argo CD, Flux): the cluster pulls its desired state from a Git repository; deploying is a commit.
- **Service mesh** (Istio, Linkerd): mutual TLS between services, retries, traffic splitting for canary releases, and telemetry in a sidecar or the node, without code changes.
- **Managed clusters**: EKS (AWS), GKE (Google), AKS (Azure). The control plane is run for you.
- **Pod Disruption Budgets**: keep a minimum number of pods running during node maintenance.
- **Spring Cloud Kubernetes**: discovery from the Kubernetes API, ConfigMap reload; useful when you want those Spring Cloud abstractions on Kubernetes.

## 14. Common Mistakes

| Mistake | Symptom | Fix |
|---|---|---|
| Liveness probe checks the database | Every pod restarted during a DB outage | Liveness = the app only; dependencies in readiness |
| No startup probe | JVM killed before it finishes starting | Startup probe with enough time |
| No memory limit, or heap not sized to it | OOMKilled, or a tiny heap | Limit + `MaxRAMPercentage` |
| Tight CPU limits on JVMs | Slow starts, throttled GC | CPU requests, usually no CPU limit |
| `:latest` tags | Unknown versions, no rollback | Immutable versioned tags |
| Secrets in YAML in Git | Leaked credentials | `kubectl create secret`, external secret stores, sealed secrets |
| Selector doesn't match labels | Deployment rejected, or a Service with no endpoints | Keep labels consistent; `kubectl get endpoints` |
| No preStop delay | A few failed requests on every rollout | `preStop` sleep + graceful shutdown |
| Disabling a config import in a profile file | Import still attempted | Set it as an environment variable |
| Expecting ConfigMap changes to apply live | Old values keep being used | Roll the pods, or use a reload mechanism |
| Running a database without backups | Data loss | Managed database, or operators with backups |

## 15. Terms Explained

| Term | Meaning |
|---|---|
| Cluster / node | A set of machines run by Kubernetes / one of them |
| Control plane | The API server, scheduler and controllers that manage the cluster |
| Pod | One or more containers scheduled together |
| Deployment / ReplicaSet | Manages identical pods and their rollout / the set of pods for one version |
| StatefulSet | Pods with stable identities and their own storage |
| Service / ClusterIP | Stable virtual address for a set of pods / the default internal type |
| Label / selector | Key-value tags / queries that match them |
| Probe | Health check run by the kubelet |
| Requests / limits | Reserved resources / enforced maximums |
| HPA | Horizontal Pod Autoscaler |
| ConfigMap / Secret | Configuration / sensitive configuration |
| Ingress / ingress controller | HTTP routing rules / the proxy that applies them |
| NetworkPolicy | Rules for which pods may talk to which |
| Kustomize / Helm | Manifest customisation / templated packages |
| Rolling update | Replacing pods gradually |
| `SimpleDiscoveryClient` | Spring Cloud discovery from configuration instead of a registry |

## 16. Weekly Build - Bookstore on a Cluster

**Requirements:**
1. `application-kubernetes.yml` for each service: no Eureka, no config server, Services as instances.
2. Run all three locally with that profile (addresses pointed at `localhost`) and place an order, as in section 4.
3. Manifests: namespace, MySQL StatefulSet, Deployments + Services for catalog, orders and gateway, ConfigMap, Ingress, HPA, NetworkPolicy, kustomization.
4. Probes on every Deployment: startup, liveness, readiness, using the actuator endpoints.
5. Memory requests and limits; non-root; pinned tags; `preStop` + graceful shutdown.
6. Deploy to a local cluster; get a book through the Ingress; place an order with a token.
7. Roll out a new image tag while sending a request every 100 ms (`while true; do curl -s -o /dev/null -w '%{http_code}\n' ...; sleep 0.1; done`): count non-200s. Then remove `preStop` and compare.
8. Delete a catalog pod (`kubectl delete pod ...`) and watch the Deployment replace it.
9. Bonus: load the catalog (`hey` or `ab`) and watch the HPA add pods (`kubectl get hpa -w`).

**Checklist:**
- [ ] `kubectl get endpoints -n bookstore` shows two addresses for each scaled service
- [ ] No secret value appears in any file in the repository
- [ ] Stopping the database makes catalog pods unready, not restarted
- [ ] A rollout causes zero failed requests

## 17. Interview Questions

1. **Deployment vs StatefulSet?** Deployments manage interchangeable pods; StatefulSets give each pod a stable name and its own persistent volume.
2. **How does a Service find its pods?** By label selector; only ready pods are endpoints.
3. **Liveness vs readiness vs startup probes?** Restart if stuck / remove from traffic if not ready / wait for slow starts before the others run.
4. **Why shouldn't liveness check the database?** A DB outage would restart all pods without fixing anything.
5. **Requests vs limits?** Requests are used for scheduling and fair share; limits are enforced (memory: killed; CPU: throttled).
6. **How do you pass configuration to pods?** ConfigMaps and Secrets as env vars or mounted files; images stay the same across environments.
7. **How do you achieve zero-downtime deployments?** Rolling updates with readiness probes, `maxUnavailable: 0`, a preStop delay and graceful shutdown.
8. **Do you need Eureka on Kubernetes?** Usually not: Services and DNS provide discovery; Spring Cloud Kubernetes exists if you want the abstractions.
9. **How do you expose a service outside the cluster?** An Ingress (or Gateway API) with an ingress controller, or a Service of type LoadBalancer/NodePort.
10. **A pod is in CrashLoopBackOff. What do you do?** `kubectl logs --previous`, `kubectl describe pod` for events, check config, secrets, memory limits and probes.

## 18. Cheat Sheet

```text
APPLY        kubectl apply -f file.yaml | -k dir/      kubectl delete -k dir/
LOOK         kubectl get pods|deploy|svc|endpoints|ingress|hpa -n ns    describe <kind> <name>    get events
LOGS         kubectl logs <pod> [-f] [--previous]   kubectl logs -l app=x
INSIDE       kubectl exec -it <pod> -- sh     kubectl port-forward svc/x 8080:80
ROLLOUT      kubectl set image deploy/x app=img:tag   rollout status|undo|restart deploy/x   scale --replicas=3
SECRET       kubectl create secret generic s --from-literal=k=v
PROBES       startup + liveness: /actuator/health/liveness     readiness: /actuator/health/readiness
RESOURCES    requests: {cpu, memory}   limits: {memory}   + JAVA_TOOL_OPTIONS=-XX:MaxRAMPercentage=75
SHUTDOWN     preStop sleep 5 + server.shutdown=graceful + terminationGracePeriodSeconds > both
SPRING       SPRING_PROFILES_ACTIVE=kubernetes   eureka.client.enabled=false
             spring.cloud.discovery.client.simple.instances.<name>[0].uri=http://<service>:<port>
             SPRING_CLOUD_CONFIG_ENABLED=false (env, not profile)   spring.config.import=optional:file:/config/x.yml
```
