---
mdx:
  format: md
---

# Week 9 - Docker

> **Goal of this week:** package every service as a container image and run the whole system (five services plus MySQL) with one command. Learn what images and containers are, write a production-quality Dockerfile with layers and a non-root user, size the JVM for containers, and speed up startup.
>
> **Prerequisites:** [Week 8](08_Week_8_Resilient_and_Observable_Microservices.md). Docker Desktop (Windows/macOS) or Docker Engine (Linux) installed.
>
> Previous: [Week 8 - Resilient and Observable Microservices](08_Week_8_Resilient_and_Observable_Microservices.md) · Next: [Week 10 - Kubernetes](10_Week_10_Kubernetes.md)

> **How this week was checked.** The machine used to write this course has no access to a Docker daemon, so **no image was built and no container was run** here. What *was* run: the Maven wrapper build used in the Dockerfile; the exact layer-extraction and launch commands from the Dockerfile, with the catalog then served from the extracted layers; the catalog configured purely by the environment variables `compose.yaml` sets, against a real MySQL 8.4; the startup-time measurements in section 9; and a parse and cross-check of `compose.yaml`. Run `docker compose up --build` yourself and compare with the expected results given.

## Table of Contents
1. [Why Containers](#1-why-containers)
2. [Images, Containers, Registries](#2-images-containers-registries)
3. [Docker Commands You'll Use](#3-docker-commands-youll-use)
4. [A Dockerfile for Spring Boot](#4-a-dockerfile-for-spring-boot)
5. [Layers - Why Order Matters](#5-layers---why-order-matters)
6. [Security Basics for Images](#6-security-basics-for-images)
7. [The JVM in a Container](#7-the-jvm-in-a-container)
8. [Other Ways to Build Images](#8-other-ways-to-build-images)
9. [Faster Startup - Class Data Sharing](#9-faster-startup---class-data-sharing)
10. [Configuration and Secrets](#10-configuration-and-secrets)
11. [Docker Compose - The Whole System](#11-docker-compose---the-whole-system)
12. [Running and Debugging Compose](#12-running-and-debugging-compose)
13. [Common Mistakes](#13-common-mistakes)
14. [Terms Explained](#14-terms-explained)
15. [Weekly Build - Bookstore in a Box](#15-weekly-build---bookstore-in-a-box)
16. [Interview Questions](#16-interview-questions)
17. [Cheat Sheet](#17-cheat-sheet)

---

## 1. Why Containers

Week 7 started five processes by hand, each needing the right Java version, ports and environment variables. On a colleague's laptop or a server, something is always different.

A **container** packages an application **with everything it needs** (Java runtime, libraries, files, default settings) and runs it in isolation: its own filesystem, network interfaces and process list, sharing the host's kernel.

| | Virtual machine | Container |
|---|---|---|
| Contains | A whole operating system | Just the app and its dependencies |
| Size | Gigabytes | Tens to hundreds of megabytes |
| Starts in | Minutes | Seconds (as fast as the app itself) |
| Isolation | Strong (separate kernel) | Good (shared kernel) |

The result: "works on my machine" becomes "works in this image", and the same image runs on a laptop, in CI and in production (week 10).

## 2. Images, Containers, Registries

- **Image**: a read-only template, built from a `Dockerfile` as a stack of **layers**. Like a class.
- **Container**: a running instance of an image, with a thin writable layer on top. Like an object. Anything written inside is lost when the container is removed, unless it's on a **volume**.
- **Registry**: where images are stored and shared: Docker Hub, GitHub Container Registry (ghcr.io), Amazon ECR, Google Artifact Registry.
- **Tag**: a name for a version, `bookstore/catalog-service:1.4.2`. `latest` is just a default tag, not "the newest"; don't deploy it.

## 3. Docker Commands You'll Use

```bash
docker build -t bookstore/catalog-service:dev --build-arg MODULE=catalog-service .   # build an image
docker images                                    # list images
docker run -d --name catalog -p 8081:8081 \
  -e EUREKA_CLIENT_ENABLED=false bookstore/catalog-service:dev                     # start a container
docker ps                                        # running containers (-a: all)
docker logs -f catalog                           # follow its output
docker exec -it catalog sh                       # a shell inside it (if the image has one)
docker stop catalog && docker rm catalog         # stop and remove
docker image prune                               # remove unused images
docker push ghcr.io/you/catalog-service:1.0.0    # publish (after docker login)
```

`-p 8081:8081` publishes container port 8081 on host port 8081 (`host:container`). Without `-p`, the port is reachable only by other containers on the same network.

## 4. A Dockerfile for Spring Boot

One Dockerfile builds any of the services, chosen by a build argument:

```dockerfile
# syntax=docker/dockerfile:1
#
# One Dockerfile for every service. Pick the service with a build argument:
#   docker build --build-arg MODULE=catalog-service -t bookstore/catalog-service .

# ---------- 1. build: compile and package one module ----------
FROM eclipse-temurin:21-jdk AS build
ARG MODULE
WORKDIR /workspace
COPY . .
# The cache mount keeps downloaded dependencies between builds (BuildKit), without putting them in the image.
RUN --mount=type=cache,target=/root/.m2 \
    ./mvnw -B -q -DskipTests -pl ${MODULE} -am package \
 && cp ${MODULE}/target/${MODULE}-*.jar /workspace/app.jar

# ---------- 2. split the jar into layers ----------
FROM eclipse-temurin:21-jre AS layers
WORKDIR /layers
COPY --from=build /workspace/app.jar app.jar
RUN java -Djarmode=tools -jar app.jar extract --layers --launcher --destination extracted

# ---------- 3. the image that runs ----------
FROM eclipse-temurin:21-jre
# Never run as root inside the container.
RUN groupadd --system spring && useradd --system --gid spring --uid 10001 spring
WORKDIR /app
# Least-often-changed first: a code change rebuilds only the last (tiny) layer.
COPY --from=layers --chown=spring:spring /layers/extracted/dependencies/ ./
COPY --from=layers --chown=spring:spring /layers/extracted/spring-boot-loader/ ./
COPY --from=layers --chown=spring:spring /layers/extracted/snapshot-dependencies/ ./
COPY --from=layers --chown=spring:spring /layers/extracted/application/ ./
USER spring
# Size the heap from the container's memory limit, and exit (so it gets restarted) on OutOfMemoryError.
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError"
ENTRYPOINT ["java", "org.springframework.boot.loader.launch.JarLauncher"]
```

It's a **multi-stage build**: three `FROM`s, and only the last stage becomes the image.

1. **build**: a full JDK and Maven compile the module. The **Maven wrapper** (`mvnw`, added to the project with `mvn -N wrapper:wrapper`) means the image doesn't need Maven installed. `-pl ${MODULE} -am` builds just that service and anything it depends on. The **cache mount** keeps the downloaded dependencies between builds without storing them in the image.
2. **layers**: splits the jar into layers (next section).
3. **runtime**: only a JRE (smaller than a JDK; no compiler), the layers, and a non-root user.

`ENTRYPOINT` uses the **exec form** (a JSON array). Java then runs as process 1 and receives the `SIGTERM` that `docker stop` sends, so Spring shuts down gracefully (finishing requests, deregistering from Eureka). With the shell form (`ENTRYPOINT java ...`), the signal goes to a shell instead.

`.dockerignore` keeps local junk and secrets out of the build context:

```text
# Keep the build context small and free of local junk and secrets.
**/target/
run/
data/
.idea/
.vscode/
*.iml
.git/
**/*.log
.env
```

## 5. Layers - Why Order Matters

Each instruction creates a layer, and Docker **reuses layers that haven't changed**. A Spring Boot jar mixes things that rarely change (libraries) with things that change on every commit (your code). Boot can split it:

```bash
java -Djarmode=tools -jar app.jar extract --layers --launcher --destination extracted
```

Run on the catalog service:

```text
84M   extracted/dependencies          <- libraries: change when you upgrade
628K  extracted/spring-boot-loader    <- Boot's launcher
0     extracted/snapshot-dependencies <- -SNAPSHOT libraries
60K   extracted/application           <- your code and config
```

Copying them in that order means a code change rebuilds and pushes **60 KB instead of 88 MB**. Every server pulling the new version downloads only that layer.

The final stage copies all four into `/app` and starts `org.springframework.boot.loader.launch.JarLauncher`. That exact layout was recreated locally and run with the variables Compose sets:

```text
Picked up JAVA_TOOL_OPTIONS: -XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError
HikariPool-1 - Added connection ...    Database version: 8.4.13
Started CatalogServiceApplication ...
GET  /books            -> 3 books
POST /books/2/reserve  -> stock 4   (and MySQL's table shows 4)
```

## 6. Security Basics for Images

- **Don't run as root.** If an attacker breaks into the app, they get the container user's rights. The Dockerfile creates `spring` (uid 10001) and switches with `USER`. Kubernetes can enforce this (week 10).
- **Small base images**: fewer packages, fewer vulnerabilities. JRE rather than JDK; consider distroless or Alpine-based images (check your libraries work with musl on Alpine).
- **Pin versions** (`eclipse-temurin:21-jre`, or a digest `@sha256:...` for full reproducibility) and rebuild regularly to get security patches.
- **No secrets in images.** Anything in a layer can be read by anyone who has the image, even if a later layer deletes it. Pass secrets at runtime (section 10).
- **Scan images**: `docker scout cves`, Trivy, or your registry's scanner, in CI (week 12).

## 7. The JVM in a Container

Modern JVMs (Java 10+) read the **container's** memory and CPU limits, not the host's. But by default the heap is only **25%** of the available memory. That's too little for a container that runs nothing else.

```text
JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError"
```

- **`MaxRAMPercentage=75`**: the heap may use 75% of the container's limit, leaving the rest for metaspace, threads, direct buffers and the JVM itself.
- **`ExitOnOutOfMemoryError`**: a JVM that ran out of memory is in an unknown state. Better to exit and let Docker or Kubernetes restart it.
- **`JAVA_TOOL_OPTIONS`** is read by the JVM automatically ("Picked up JAVA_TOOL_OPTIONS" in the log above), so it can be changed at deploy time without changing the image.

Set a memory **limit** on every container (Compose `deploy.resources.limits.memory`, Kubernetes `resources.limits.memory`). Without one, the JVM sizes itself from the whole machine.

## 8. Other Ways to Build Images

| Tool | How | Notes |
|---|---|---|
| **Dockerfile** (this week) | You write the steps | Full control; you maintain it |
| **Cloud Native Buildpacks** | `./mvnw spring-boot:build-image` | No Dockerfile; layered, non-root and memory-tuned by default; needs a Docker daemon |
| **Jib** | Maven/Gradle plugin | Builds and pushes without a Docker daemon; good for CI |

Buildpacks are a good default if you don't need anything special: the Spring Boot plugin includes it.

## 9. Faster Startup - Class Data Sharing

When the JVM starts, it loads and checks thousands of classes. **Class Data Sharing (CDS)** saves that work in an archive from a "training run" and reuses it at every start. Spring Boot supports it directly:

```bash
java -Djarmode=tools -jar app.jar extract --destination cds          # app.jar + lib/ (CDS needs this layout)
java -XX:ArchiveClassesAtExit=cds/app.jsa -Dspring.context.exit=onRefresh -jar cds/app.jar   # training run
java -XX:SharedArchiveFile=cds/app.jsa -jar cds/app.jar               # every start after that
```

`-Dspring.context.exit=onRefresh` starts the application context and exits straight away, so the training run doesn't need a working database or network. Measured locally on the catalog service (Java 21, 5 runs each):

| How it was started | Startup time |
|---|---|
| `java -jar app.jar` | 7.7 – 9.1 s |
| Extracted (`cds/app.jar` + `lib/`) | 8.3 – 8.7 s |
| Extracted + CDS archive (110 MB) | **5.1 – 6.2 s** |

About 35–40% faster. In a Dockerfile, the training run becomes one more `RUN` step in the last stage, and the `ENTRYPOINT` adds `-XX:SharedArchiveFile`. The archive must be created with the **same JVM and the same classpath** as at runtime, which a Dockerfile guarantees.

Java 24+ goes further with the **AOT cache** (`-XX:AOTCacheOutput` / `-XX:AOTCache`), and GraalVM **native images** (`./mvnw -Pnative native:compile`) start in tens of milliseconds, at the cost of longer builds and some restrictions on reflection.

## 10. Configuration and Secrets

Images should be **the same in every environment**; only configuration changes. Spring Boot reads environment variables with relaxed binding:

| Property | Environment variable |
|---|---|
| `spring.datasource.url` | `SPRING_DATASOURCE_URL` |
| `eureka.client.enabled` | `EUREKA_CLIENT_ENABLED` |
| `spring.profiles.active` | `SPRING_PROFILES_ACTIVE` |
| `bookstore.jwt.secret` (via `${JWT_SECRET}`) | `JWT_SECRET` |

Rules: dots become underscores, dashes are removed, everything upper case.

**Secrets** (passwords, keys) come from the environment at runtime, never from the image or Git. With Compose, from a `.env` file that is **not committed**; the project commits only `.env.example`:

```text
# Copy to .env (which is git-ignored) and change the values.
CATALOG_DB_PASSWORD=change-me
JWT_SECRET=change-me-to-at-least-32-random-characters
```

In production: Kubernetes Secrets, a cloud secret manager, or Vault.

## 11. Docker Compose - The Whole System

**Docker Compose** describes several containers, their networks and volumes in one file, and starts them together:

```yaml
# The whole bookstore on one machine:
#   docker compose up --build                       (first time, or after code changes)
#   docker compose up --build --scale catalog-service=2
# Then: curl localhost:8080/api/catalog/books
name: bookstore

x-service: &service                     # settings shared by every Spring service
  restart: on-failure                   # e.g. a service that started before its database was ready
  environment: &common-env
    EUREKA_URL: http://discovery-server:8761/eureka/
    CONFIG_URL: http://config-server:8888
  depends_on:
    discovery-server:
      condition: service_started
  deploy:
    resources:
      limits:
        memory: 512m                    # the JVM sizes its heap from this (MaxRAMPercentage)

services:
  mysql:
    image: mysql:8.4
    environment:
      MYSQL_DATABASE: catalog
      MYSQL_USER: bookstore
      MYSQL_PASSWORD: ${CATALOG_DB_PASSWORD:?set CATALOG_DB_PASSWORD in .env}
      MYSQL_RANDOM_ROOT_PASSWORD: "yes"
    volumes:
      - catalog-data:/var/lib/mysql      # data survives "docker compose down" (not "down -v")
    healthcheck:
      test: ["CMD", "mysqladmin", "ping", "-h", "localhost"]
      interval: 5s
      retries: 20

  discovery-server:
    build: { context: ., args: { MODULE: discovery-server } }
    image: bookstore/discovery-server
    restart: on-failure
    ports: ["8761:8761"]                 # Eureka dashboard at http://localhost:8761

  config-server:
    <<: *service
    build: { context: ., args: { MODULE: config-server } }
    image: bookstore/config-server
    environment:
      CONFIG_REPO: /config-repo
    volumes:
      - ./config-repo:/config-repo:ro    # edit files on your machine, then POST /actuator/refresh
    depends_on: {}

  catalog-service:
    <<: *service
    build: { context: ., args: { MODULE: catalog-service } }
    image: bookstore/catalog-service
    environment:
      <<: *common-env
      SPRING_DATASOURCE_URL: jdbc:mysql://mysql:3306/catalog
      SPRING_DATASOURCE_USERNAME: bookstore
      SPRING_DATASOURCE_PASSWORD: ${CATALOG_DB_PASSWORD}
    depends_on:
      mysql:
        condition: service_healthy
      discovery-server:
        condition: service_started
    # no "ports": only reachable inside the Compose network, through the gateway

  order-service:
    <<: *service
    build: { context: ., args: { MODULE: order-service } }
    image: bookstore/order-service

  api-gateway:
    <<: *service
    build: { context: ., args: { MODULE: api-gateway } }
    image: bookstore/api-gateway
    environment:
      <<: *common-env
      JWT_SECRET: ${JWT_SECRET:?set JWT_SECRET in .env}
      SPRING_PROFILES_ACTIVE: dev        # enables POST /dev/token; never in production
    ports: ["8080:8080"]                 # the only public entry point

volumes:
  catalog-data:
```

What to notice:
- **Service names are host names.** Inside the Compose network, `http://discovery-server:8761` and `jdbc:mysql://mysql:3306` just work.
- **Only the gateway and the Eureka dashboard publish ports.** The services are reachable only through the gateway, which is what week 8's `X-User` header needs (section 12 of week 8).
- **The catalog uses MySQL** instead of an H2 file. Copies in different containers can't share a file on one machine's disk; a database server is the right tool anyway.
- **`depends_on` with `condition: service_healthy`** waits for MySQL's health check. `depends_on` alone only waits for the container to *start*, not for the program inside to be ready. `restart: on-failure` covers the rest.
- **`x-service` and `<<: *service`** are YAML anchors: shared settings written once. Merging is shallow, so a service that sets its own `environment` must merge `*common-env` again, as the catalog and gateway do.
- **`${CATALOG_DB_PASSWORD:?...}`** stops Compose with a clear message if `.env` is missing.
- **The `catalog-data` volume** keeps MySQL's data between runs.
- **`config-repo` is mounted read-only**, so editing a file on your machine and calling `/actuator/refresh` works as in week 8.

## 12. Running and Debugging Compose

```bash
cp .env.example .env                 # then edit the values
docker compose up --build            # build images, start everything, show all logs
docker compose up -d --build --scale catalog-service=2   # in the background, two catalogs
docker compose ps                    # status
docker compose logs -f order-service # one service's logs
docker compose exec mysql mysql -ubookstore -p catalog   # a MySQL shell
docker compose down                  # stop and remove containers (data volume stays)
docker compose down -v               # ...and delete the data volume
```

**Expected result** (not run here): after about a minute, http://localhost:8761 lists `API-GATEWAY`, `CATALOG-SERVICE` (two instances with `--scale`), `ORDER-SERVICE`. Then the week 8 commands work unchanged against `localhost:8080`:

```bash
curl localhost:8080/api/catalog/books
TOKEN=$(curl -s -X POST 'localhost:8080/dev/token?user=asha' | jq -r .token)
curl -X POST localhost:8080/api/orders -H "Authorization: Bearer $TOKEN" \
     -H 'Content-Type: application/json' -d '{"bookId":1,"quantity":1}'
```

If something doesn't come up:

| Symptom | Likely cause |
|---|---|
| catalog-service restarts several times at first | MySQL wasn't ready; it settles once MySQL is healthy |
| `Unable to find instance` from the gateway for ~30 s | Registration and caches catching up (weeks 7-8) |
| Container exits with code 137 | Killed for using more than its memory limit: raise the limit or lower `MaxRAMPercentage` |
| `Connection refused` to `localhost:...` from inside a container | `localhost` is the container itself; use the service name |

## 13. Common Mistakes

| Mistake | Symptom | Fix |
|---|---|---|
| Copying the fat jar as one layer | Every release pushes ~90 MB | Layered extraction |
| `COPY . .` before dependency steps without a cache | Dependencies re-downloaded on every build | Cache mount (or copy POMs first) |
| Running as root | A breach gets root in the container | `USER` with a system user |
| Secrets in the image or `compose.yaml` | Leaked with the image or the repo | Runtime env, `.env` not committed, secret managers |
| No memory limit | JVM sizes itself from the host; containers fight for RAM | Limits + `MaxRAMPercentage` |
| Default 25% heap | `OutOfMemoryError` with plenty of container memory left | `MaxRAMPercentage=75` |
| Shell-form `ENTRYPOINT` | `docker stop` waits 10 s then kills; no graceful shutdown | Exec form |
| `localhost` between containers | Connection refused | Service names |
| `depends_on` expecting readiness | Startup failures | Health checks + `condition: service_healthy`, restart policies |
| Deploying `:latest` | Unknown version running, impossible rollbacks | Versioned tags (git SHA or semantic version) |
| Writing data inside the container | Lost on removal | Volumes or external databases |

## 14. Terms Explained

| Term | Meaning |
|---|---|
| Container | An isolated running process with its own filesystem and network |
| Image / layer | Read-only template / one cached step of it |
| Dockerfile | Instructions to build an image |
| Multi-stage build | Several `FROM` stages; only the last becomes the image |
| Registry / tag | Image storage / version name |
| Build context | The files sent to the builder (filtered by `.dockerignore`) |
| Volume | Storage that outlives containers |
| Port publishing | Making a container port reachable from the host |
| Docker Compose | Tool to run a multi-container system from one file |
| Health check | Command telling Docker whether the program inside is ready |
| Exec form / PID 1 | JSON-array `ENTRYPOINT` / the process that receives stop signals |
| `MaxRAMPercentage` | Heap size as a share of the container's memory |
| Buildpacks / Jib | Ways to build images without writing a Dockerfile |
| CDS | Class Data Sharing: pre-processed classes for faster JVM startup |
| Distroless | Base images with only the runtime, no shell or package manager |

## 15. Weekly Build - Bookstore in a Box

**Requirements:**
1. Add the Maven wrapper to the project.
2. A multi-stage, layered Dockerfile with a non-root user and container-aware JVM options.
3. `.dockerignore`, `.env.example`, `.env` git-ignored.
4. MySQL for the catalog in Compose, with a volume and a health check.
5. `compose.yaml` for all six containers; only the gateway (and the Eureka dashboard) published.
6. `docker compose up --build --scale catalog-service=2` and repeat week 8's commands through `localhost:8080`.
7. Change one line of code, rebuild, and watch which layers are rebuilt.
8. Bonus: add a CDS training run to the Dockerfile and compare startup times in `docker compose logs`.
9. Bonus: build one image with `./mvnw spring-boot:build-image -pl catalog-service` and compare its size with yours (`docker images`).

**Checklist:**
- [ ] `docker compose down && docker compose up` keeps the catalog's data
- [ ] No password appears in any committed file
- [ ] `docker compose exec catalog-service id` shows uid 10001, not root
- [ ] A code-only change rebuilds only the application layer

## 16. Interview Questions

1. **Container vs virtual machine?** Containers share the host kernel and package only the app and its dependencies; VMs run a whole OS. Containers are lighter and faster to start.
2. **What is a multi-stage build and why use it?** Build with a full toolchain, copy only the result into a small runtime image.
3. **Why use layered jars?** Dependencies change rarely and are cached; code changes rebuild and push only a small layer.
4. **How does the JVM behave in a container?** It detects container limits, but the default heap is 25% of memory; set `MaxRAMPercentage` and a memory limit.
5. **How do you pass configuration and secrets to a container?** Environment variables or mounted files at runtime, never baked into the image.
6. **Why shouldn't containers run as root?** A compromised app would have root rights in the container, making escapes and damage easier.
7. **What does `depends_on` guarantee in Compose?** Start order only; use health check conditions for readiness.
8. **How do containers in Compose find each other?** By service name through Compose's internal DNS on a shared network.
9. **Why is exec-form `ENTRYPOINT` important?** The JVM becomes PID 1 and receives `SIGTERM` for graceful shutdown.
10. **How can you make Spring Boot start faster in containers?** CDS or AOT cache, lazy initialisation where acceptable, GraalVM native images.

## 17. Cheat Sheet

```text
BUILD        docker build -t name:tag --build-arg MODULE=x .     docker compose up --build
RUN          docker run -d -p host:container -e KEY=value --name n image    docker logs -f n   docker exec -it n sh
STAGES       FROM jdk AS build → mvnw package │ FROM jre AS layers → jarmode=tools extract --layers --launcher
             │ FROM jre → COPY dependencies, spring-boot-loader, snapshot-dependencies, application → USER → ENTRYPOINT
LAUNCH       ENTRYPOINT ["java", "org.springframework.boot.loader.launch.JarLauncher"]   (exec form)
JVM          JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError" + a memory limit
CDS          extract --destination d → java -XX:ArchiveClassesAtExit=app.jsa -Dspring.context.exit=onRefresh -jar d/app.jar
             → java -XX:SharedArchiveFile=app.jsa -jar d/app.jar
ENV          spring.datasource.url → SPRING_DATASOURCE_URL   (dots → _, dashes removed, upper case)
COMPOSE      services · service names = hosts · depends_on: {x: {condition: service_healthy}} · volumes · .env
             docker compose ps / logs -f x / exec x sh / down [-v] / up --scale x=2
ALTERNATIVES ./mvnw spring-boot:build-image (buildpacks)   Jib (no daemon)
```
