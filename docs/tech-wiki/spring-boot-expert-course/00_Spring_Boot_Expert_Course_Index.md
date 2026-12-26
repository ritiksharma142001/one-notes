---
mdx:
  format: md
---

# Spring Boot 1 to 100 - A 12-Week Expert Course (Index)

> **What this is:** the follow-up to the [Spring Boot 0 to 1 course](../spring-boot-course/00_Spring_Boot_Course_Index.md). Twelve weeks that take you from "I can build a secured REST API" to "I can build, break, fix and ship a system of services": proxies and transactions in depth, caching, async work, Kafka, microservices, resilience, observability, Docker, Kubernetes, reactive Spring, and CI/CD.
>
> **Who it's for:** anyone who has finished 0 to 1, or can already build a Spring Boot REST API with JPA, validation and security. Every new word is still explained the first time it appears.
>
> **Built on Spring Boot 4.2 and Java 21**, with Spring Cloud 2026.0. The code in these notes comes from three real projects that were compiled and run, with their tests passing. Each lesson also says plainly what could **not** be run while writing it (Docker and Kubernetes weren't available), and what was checked instead.

## Table of Contents
1. [How to Use This Course](#1-how-to-use-this-course)
2. [The 12 Weeks](#2-the-12-weeks)
3. [The Projects You Build](#3-the-projects-you-build)
4. [Setup (Week 0)](#4-setup-week-0)
5. [A Weekly Routine That Works](#5-a-weekly-routine-that-works)
6. [Verification Status](#6-verification-status)
7. [Downloads](#7-downloads)

---

## 1. How to Use This Course

- **Read the weeks in order.** Weeks 1-6 grow the bookstore from 0 to 1; weeks 7-10 and 12 split it into services; week 11 is a separate small project and can be read any time after week 4.
- **Run the experiments, not only the tests.** Many lessons kill a process, slow a dependency down or send hundreds of requests at once, and show the numbers measured while writing. Reproduce them: that is where the understanding comes from.
- **Each week has the same parts:** concepts, code from the real project, measured results, **common mistakes**, **terms explained**, a **weekly build** with a checklist, **10 interview questions**, and a **cheat sheet**.
- **Plan about 10-12 hours a week.** The second half (weeks 7-12) needs more time for running several services.

## 2. The 12 Weeks

| Week | File | What you learn | Weekly build |
|---|---|---|---|
| 1 | [Aspect-Oriented Programming](01_Week_1_Aspect_Oriented_Programming.md) | Cross-cutting concerns, proxies (JDK and CGLIB), pointcuts, advice types, custom annotations, self-invocation, aspect order | **Timing and audit aspects** for the bookstore |
| 2 | [Transactions in Depth](02_Week_2_Transactions_in_Depth.md) | How `@Transactional` works, propagation, rollback rules, isolation levels, lost updates, optimistic and pessimistic locking, transactional events | **Selling the last copy safely** under concurrency |
| 3 | [Caching With Redis](03_Week_3_Caching_With_Redis.md) | Cache annotations, Redis, TTL per cache, serialisation, eviction, cache-aside pitfalls, surviving a Redis outage, rate limiting and idempotency keys with Redis | **A shared cache** that never serves stale stock |
| 4 | [Async, Executors and Scheduling](04_Week_4_Async_Executors_and_Scheduling.md) | `@Async`, executors and their sizing, `CompletableFuture`, virtual threads, context propagation, `@Scheduled`, cron and time zones | **Notifications and a nightly report** without blocking users |
| 5 | [Kafka Fundamentals](05_Week_5_Kafka_Fundamentals.md) | Topics, partitions, offsets, consumer groups, keys and ordering, producers and consumers in Spring, JSON events, testing with embedded Kafka | **Book events** consumed by search and stock alerts |
| 6 | [Reliable Messaging With Kafka](06_Week_6_Reliable_Messaging_With_Kafka.md) | Transactional outbox, idempotent consumers, retry topics, dead-letter topics, poison pills, delivery guarantees | **No lost and no doubled events**, proven by tests |
| 7 | [Microservices With Spring Cloud](07_Week_7_Microservices_With_Spring_Cloud.md) | When to split, Eureka, declarative HTTP clients, client-side load balancing, the API gateway, and what breaks when an instance dies | **Catalog, orders and a gateway** running on one machine |
| 8 | [Resilient and Observable Microservices](08_Week_8_Resilient_and_Observable_Microservices.md) | Retry and circuit breaker (and which wraps which), health-checked load balancing, distributed tracing, centralised logging, config server, JWT at the gateway | **A system that bends**: one dead instance, almost no failed requests |
| 9 | [Docker](09_Week_9_Docker.md) | Images, containers, a layered multi-stage Dockerfile, non-root images, the JVM in containers, faster startup with CDS, Docker Compose | **Bookstore in a box**: six containers, one command |
| 10 | [Kubernetes](10_Week_10_Kubernetes.md) | Pods, Deployments, Services, probes, resources, ConfigMaps and Secrets, Ingress, autoscaling, rolling updates without dropped requests | **Bookstore on a cluster** |
| 11 | [Reactive Spring: WebFlux and R2DBC](11_Week_11_Reactive_Spring_WebFlux_and_R2DBC.md) | `Mono` and `Flux`, operators, backpressure, R2DBC, WebClient, Server-Sent Events, the cost of blocking the event loop, reactive vs virtual threads | **A live catalog** that streams stock changes |
| 12 | [Testcontainers, CI/CD and Capstone](12_Week_12_Testcontainers_CI_CD_and_Capstone.md) | Real databases in tests, GitHub Actions, images per commit, deployment strategies, a production checklist, the capstone, what to learn next | **A pipeline** from pull request to cluster |

```mermaid
flowchart LR
    subgraph B["Bookstore (one app)"]
        W1["W1 AOP"] --> W2["W2 Transactions"] --> W3["W3 Redis"] --> W4["W4 Async"] --> W5["W5 Kafka"] --> W6["W6 Reliable Kafka"]
    end
    subgraph M["Microservices"]
        W7["W7 Spring Cloud"] --> W8["W8 Resilience"] --> W9["W9 Docker"] --> W10["W10 Kubernetes"] --> W12["W12 CI/CD"]
    end
    W6 --> W7
    W4 --> W11["W11 Reactive (own project)"]
```

## 3. The Projects You Build

**1. The bookstore (weeks 1-6).** The 0-to-1 project, moved to Java 21 and grown each week: audit and timing aspects, safe stock updates, a Redis cache with rate limiting and idempotency keys, async notifications and a scheduled report, and Kafka events made reliable with an outbox, idempotent consumers and dead-letter topics. **68 tests**, with Redis and Kafka embedded, so nothing needs to be installed.

**2. The bookstore as microservices (weeks 7-10, 12).** Five Spring Boot applications:

```mermaid
flowchart LR
    C[client] -->|JWT| G[api-gateway :8080]
    G --> CAT[catalog-service :8081, :8083]
    G --> O[order-service :8082]
    O -->|reserve stock| CAT
    G -.-> E[(discovery-server :8761)]
    O -.-> E
    CAT -.-> E
    O -.-> CFG[(config-server :8888)]
```

They're then packaged as images (week 9), deployed to Kubernetes (week 10, where Kubernetes replaces Eureka and the config server), and built by a CI/CD pipeline (week 12).

**3. The reactive catalog (week 11).** A small WebFlux + R2DBC service with a reactive HTTP client and a live event stream. **17 tests**.

## 4. Setup (Week 0)

| Tool | Version used | Needed for |
|---|---|---|
| JDK | 21 (Temurin or any OpenJDK) | Everything |
| An IDE | IntelliJ IDEA, VS Code with Java extensions, or Eclipse | Everything |
| Maven | Not needed: each project has the Maven wrapper (`./mvnw`) | |
| Redis | 7 or 8 | Running week 3+ (tests embed it) |
| Kafka | 4.x | Running week 5+ (tests embed it) |
| `curl` and `jq` | any | Trying the APIs |
| Docker Desktop / Docker Engine | recent | Weeks 9-12 |
| minikube, kind or k3d + `kubectl` | recent | Week 10 |
| A GitHub account | | Week 12 |

Check with `java -version` (must say 21) before you start.

## 5. A Weekly Routine That Works

1. **Day 1-2:** read the lesson and type the code into your own project.
2. **Day 3:** run the tests, then the experiments. Compare your numbers with the lesson's.
3. **Day 4-5:** do the weekly build without looking at the solution, then compare.
4. **Day 6:** answer the 10 interview questions aloud, without notes.
5. **Day 7:** rest, or revise using the cheat sheets.

If a week takes two weeks, that's fine. Weeks 2, 6 and 8 are the densest.

## 6. Verification Status

| What | Checked on |
|---|---|
| Code | Spring Boot 4.2.1, Spring Cloud 2026.0.1, Java 21, Maven 3.9 |
| Bookstore tests | 68 tests (aspects, transactions and locking, caching with embedded Redis, async and scheduling, embedded Kafka, outbox, retries and dead-letter topics): all passing, also from a fresh unzip of the download |
| Microservices tests | 11 tests over 5 modules passing; the Testcontainers test is skipped without Docker, also from a fresh unzip |
| Reactive tests | 17 tests passing, also from a fresh unzip |
| Failure tests | Redis down, Kafka retries, dead-letter topics and poison pills (weeks 3-6, in the test suite); dead and slow service instances, circuit breakers (weeks 8, 12) |
| Live runs | Weeks 3, 7 and 8: the apps were run and called with `curl`, including killing service instances with `kill -9`, the circuit breaker opening and closing, a config refresh without restart, and one trace id across three services. Week 10: the Kubernetes profile on one machine. Week 11: 500 concurrent requests, blocking vs non-blocking |
| Week snapshots | Each week's lesson was generated from the project as it was at the end of that week, so the code in a lesson works at that point of the course |
| Databases | H2, plus MySQL 8.4 for week 9's environment configuration and week 12's locking scenario |
| **Not run** | No Docker image was built and nothing was deployed to Kubernetes or run on GitHub Actions. Weeks 9, 10 and 12 say exactly what was checked instead (layer extraction and launch, the profile used on Kubernetes, rendered and cross-checked manifests, the workflow's build command) |

Boot 4 and Spring Cloud surprises found while checking, and covered in the weeks:
- Redis cache writes are asynchronous by default in Spring Data Redis 4, so an immediate read can miss (week 3).
- Defining any `Executor` bean makes Boot drop its own task executor, and `@Async` silently changes threads (week 4).
- Spring Kafka 4's default dead-letter topic suffix is `-dlt`, not `.DLT` (week 6).
- With Resilience4j's default order, the circuit breaker sits inside the retry and counts every attempt, so one dead instance can open it for the whole service (week 8).
- The gateway's health-checked load balancing needs a `RestClient` bean, and fetches its instance list only once unless told otherwise (week 8).
- `spring.cloud.config.enabled: false` in a profile file is read too late to stop the config import (week 10).
- `WebClient.Builder` needs the separate `spring-boot-starter-webclient` (week 11).
- With virtual threads on, WebFlux runs plain (non-reactive) controller methods on virtual threads (week 11).

## 7. Downloads

The finished projects, each with the Maven wrapper and a README:

- **[spring-boot-expert-bookstore.zip](https://ritiksharma142001.github.io/one-notes/downloads/spring-boot-expert-bookstore.zip)** (weeks 1-6)
- **[spring-boot-expert-microservices.zip](https://ritiksharma142001.github.io/one-notes/downloads/spring-boot-expert-microservices.zip)** (weeks 7-10 and 12, with the Dockerfile, `compose.yaml`, Kubernetes manifests and the CI workflow)
- **[spring-boot-expert-reactive-catalog.zip](https://ritiksharma142001.github.io/one-notes/downloads/spring-boot-expert-reactive-catalog.zip)** (week 11)

The course outline follows the public syllabus of Coding Shuttle's "Spring Boot 0 to 100" programme; all explanations, code and measurements here are original.
