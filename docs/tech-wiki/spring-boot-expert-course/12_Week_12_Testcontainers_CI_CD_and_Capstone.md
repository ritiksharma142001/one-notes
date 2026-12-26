---
mdx:
  format: md
---

# Week 12 - Testcontainers, CI/CD and Capstone

> **Goal of this week:** close the loop from code to production. Test against real databases with Testcontainers, build and test every change automatically with GitHub Actions, publish images and deploy them, and finish with a capstone project that uses the whole course.
>
> **Prerequisites:** Weeks 9-10 (images, Kubernetes). A GitHub account.
>
> Previous: [Week 11 - Reactive Spring](11_Week_11_Reactive_Spring_WebFlux_and_R2DBC.md) · Next: [Course Index](00_Spring_Boot_Expert_Course_Index.md)

> **How this week was checked.** Testcontainers needs Docker, which wasn't available while writing, so the container test was **compiled and run, and reported as skipped**. Its scenario was then run by hand against a real MySQL 8.4 server instead (section 3). The GitHub Actions workflow was parsed, its shell steps syntax-checked, and its build command (`./mvnw -B verify`) run locally; it has **not run on GitHub**. Publishing and deployment need your registry and cluster.

## Table of Contents
1. [Why Test Against Real Infrastructure](#1-why-test-against-real-infrastructure)
2. [Testcontainers](#2-testcontainers)
3. [A Real-MySQL Test for the Catalog](#3-a-real-mysql-test-for-the-catalog)
4. [Containers While Developing](#4-containers-while-developing)
5. [More Testcontainers Patterns](#5-more-testcontainers-patterns)
6. [What to Test Where](#6-what-to-test-where)
7. [CI/CD Concepts](#7-cicd-concepts)
8. [A GitHub Actions Pipeline](#8-a-github-actions-pipeline)
9. [Deployment Strategies](#9-deployment-strategies)
10. [Running in Production - A Checklist](#10-running-in-production---a-checklist)
11. [Capstone Project](#11-capstone-project)
12. [What's Next](#12-whats-next)
13. [Common Mistakes](#13-common-mistakes)
14. [Terms Explained](#14-terms-explained)
15. [Interview Questions](#15-interview-questions)
16. [Cheat Sheet](#16-cheat-sheet)

---

## 1. Why Test Against Real Infrastructure

This course mostly tested with stand-ins: H2 instead of MySQL, embedded Redis, embedded Kafka, stub servers. They're fast and need nothing installed, and they **miss real differences**:

| Found in this course | With a stand-in |
|---|---|
| Week 11: table name case (`"book"` vs `BOOK`) depends on the database | Passes on one database, fails on another |
| Week 2: locking and isolation behave differently across databases | H2's locking isn't MySQL's |
| Week 3: Redis 4 asynchronous cache writes | Only seen with a real Redis client and server |
| SQL features: JSON columns, window functions, `ON DUPLICATE KEY` | H2 compatibility modes are partial |

**Testcontainers** starts real databases, brokers and services in Docker containers for your tests, and removes them afterwards.

## 2. Testcontainers

Dependencies, all managed by Boot (Testcontainers 2.x names its modules `testcontainers-*`):

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-testcontainers</artifactId>
    <scope>test</scope>
</dependency>
<dependency>
    <groupId>org.testcontainers</groupId>
    <artifactId>testcontainers-junit-jupiter</artifactId>
    <scope>test</scope>
</dependency>
<dependency>
    <groupId>org.testcontainers</groupId>
    <artifactId>testcontainers-mysql</artifactId>
    <scope>test</scope>
</dependency>
```

The pieces:
- **`@Testcontainers`** + **`@Container`**: JUnit starts the container before the tests and stops it after. A `static` field means one container for the whole class.
- **`@ServiceConnection`** (Spring Boot): Boot reads the container's address, port, user and password and configures `spring.datasource.*` (or Redis, Kafka, Mongo, …) itself.
- Modules exist for most things: PostgreSQL, MySQL, Kafka, Redis (`com.redis:testcontainers-redis`), MongoDB, RabbitMQ, Elasticsearch, LocalStack (AWS), Keycloak, and `GenericContainer` for any image.

## 3. A Real-MySQL Test for the Catalog

Week 7's catalog uses `SELECT ... FOR UPDATE` to avoid overselling. This test checks that on real MySQL:

```java
package com.example.catalog;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.mysql.MySQLContainer;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The same catalog, against a real MySQL started in a container for this test class.
 * disabledWithoutDocker: on a machine without Docker the class is reported as skipped, not failed.
 */
@Testcontainers(disabledWithoutDocker = true)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "eureka.client.enabled=false")
class CatalogMySqlTest {

    /**
     * static: one container for all tests in the class. @ServiceConnection: Boot reads the container's
     * JDBC URL, user and password and sets spring.datasource.* itself; no @DynamicPropertySource needed.
     */
    @Container
    @ServiceConnection
    static MySQLContainer mysql = new MySQLContainer("mysql:8.4");

    @LocalServerPort int port;

    @Test
    void lockingPreventsOversellingOnARealDatabase() throws Exception {
        HttpClient http = HttpClient.newHttpClient();
        Callable<Integer> reserveOne = () -> http.send(
                HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/books/3/reserve?qty=1"))
                        .POST(HttpRequest.BodyPublishers.noBody()).build(),
                HttpResponse.BodyHandlers.discarding()).statusCode();

        List<Integer> statuses;
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            statuses = pool.invokeAll(IntStream.range(0, 20).mapToObj(i -> reserveOne).toList())
                    .stream().map(f -> { try { return f.get(); } catch (Exception e) { throw new RuntimeException(e); } })
                    .toList();
        }

        // 'The Blue Umbrella' starts with 2 copies: SELECT ... FOR UPDATE must let exactly 2 reservations through
        assertThat(statuses).filteredOn(s -> s == 200).hasSize(2);
        assertThat(statuses).filteredOn(s -> s == 409).hasSize(18);
    }
}
```

`disabledWithoutDocker = true` makes the class **skip** instead of fail on machines without Docker. That's what happened while writing this course:

```text
WARN  DockerClientProviderStrategy -- DOCKER_HOST unix:///var/run/docker.sock is not listening
ERROR DockerClientProviderStrategy -- Could not find a valid Docker environment.
Tests run: 1, Failures: 0, Errors: 0, Skipped: 1 -- in com.example.catalog.CatalogMySqlTest
Tests run: 1, Failures: 0, Errors: 0, Skipped: 0 -- in com.example.catalog.CatalogControllerTest
```

On GitHub Actions (section 8), or anywhere with Docker, it runs for real. Skipping is convenient locally, but in CI a skipped test is easy to overlook. Some teams run these tests only in a separate `integration` profile that requires Docker.

**The same scenario, run by hand** against a MySQL 8.4 server: the catalog was started with the database URL in environment variables, then sent 20 simultaneous reservations of the book with 2 copies:

```text
      2 200
     18 409
The Blue Umbrella	0
```

Exactly 2 succeeded, and the row ended at 0, as the test expects.

## 4. Containers While Developing

Boot can start the same containers when you run the app locally. No local MySQL install, no Compose file:

```java
package com.example.catalog;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.testcontainers.mysql.MySQLContainer;

/**
 * Run this class's main() from the IDE (or ./mvnw -pl catalog-service spring-boot:test-run) during development:
 * the real application starts, with a MySQL container created and wired in automatically.
 */
public class TestCatalogApplication {

    @TestConfiguration(proxyBeanMethods = false)
    static class Containers {
        @Bean
        @ServiceConnection
        MySQLContainer mysql() {
            return new MySQLContainer("mysql:8.4").withReuse(true);   // reuse: keep it between runs (opt-in, see lesson)
        }
    }

    public static void main(String[] args) {
        SpringApplication.from(CatalogServiceApplication::main)
                .with(Containers.class)
                .withAdditionalProfiles("dev")
                .run("--eureka.client.enabled=false");
    }
}
```

Run `TestCatalogApplication.main()` from the IDE, or `./mvnw -pl catalog-service spring-boot:test-run`. It lives in `src/test`, so it never ends up in the production jar.

`withReuse(true)` keeps the container running between starts (fast restarts). It only takes effect if you opt in with `testcontainers.reuse.enable=true` in `~/.testcontainers.properties`, so CI isn't affected.

Alternatively, **`spring-boot-docker-compose`** starts the services in your `compose.yaml` when the app starts, and connects to them the same way.

## 5. More Testcontainers Patterns

**Several services at once**: Kafka and Redis for the bookstore of weeks 3-6:

```java
@Container @ServiceConnection
static KafkaContainer kafka = new KafkaContainer("apache/kafka-native:4.1.0");

@Container @ServiceConnection(name = "redis")
static GenericContainer<?> redis = new GenericContainer<>("redis:8").withExposedPorts(6379);
```

**One container for many test classes**: put the containers in a shared `@TestConfiguration` (`@Bean @ServiceConnection`) and `@Import` it. Spring's test context cache then reuses the context and its containers across classes. Starting containers once per class is the most common reason Testcontainers suites are slow.

**Waiting and logs**: `.waitingFor(Wait.forLogMessage(".*ready.*", 1))`, and `.withLogConsumer(new Slf4jLogConsumer(log))` to see container output in test logs.

**Failures inside dependencies**: Toxiproxy (`ToxiproxyContainer`) adds latency or cuts connections between your app and a container. It's week 8's resilience tests against real infrastructure.

## 6. What to Test Where

| Level | Tools in this course | Speed | Catches |
|---|---|---|---|
| Unit | JUnit, Mockito, `StepVerifier` | ms | Logic errors |
| Slice | `@WebMvcTest`, `@DataJpaTest`, `@WebFluxTest`, `@DataR2dbcTest` | ~1 s | Wiring of one layer |
| Integration (stand-ins) | `@SpringBootTest` + H2, embedded Kafka/Redis, stub servers | seconds | Most integration bugs, without Docker |
| Integration (real) | Testcontainers | seconds-minutes | Database and broker differences |
| Contract | Spring Cloud Contract, Pact | seconds | Services disagreeing about an API |
| End-to-end | The deployed system (week 8's `curl` experiments, scripted) | minutes | Configuration, networking, deployment |

Most tests should be at the bottom of the table, a few at the top. Each kind earned its place in this course by finding bugs the others missed.

## 7. CI/CD Concepts

- **Continuous Integration (CI)**: every change is built and tested automatically, on a clean machine, before it's merged. "Works on my machine" stops counting.
- **Continuous Delivery**: every change that passes is packaged and *could* be released with one click.
- **Continuous Deployment**: every change that passes *is* released automatically.

A typical pipeline for this course's project:

```mermaid
flowchart LR
    A[push / pull request] --> B[build + unit and integration tests]
    B -->|main only| C[build images, tag with commit SHA]
    C --> D[push to registry]
    D --> E{approval}
    E --> F[kubectl set image + rollout status]
```

Build once, deploy that same artifact everywhere: the image tested is the image deployed, identified by the commit SHA, never rebuilt per environment.

## 8. A GitHub Actions Pipeline

**GitHub Actions** runs workflows from `.github/workflows/*.yml` on GitHub's machines. (This course's website is built and published by one.)

```yaml
# Every push and pull request: build and run all tests (Testcontainers works here: the runner has Docker).
# Every push to main, after the tests pass: build one image per service, push it, then deploy.
name: CI

on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read                  # least privilege by default; jobs ask for more when they need it

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true        # a newer push to the same branch cancels the older run

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: actions/setup-java@v5
        with:
          distribution: temurin
          java-version: 21
          cache: maven            # reuse ~/.m2 between runs
      - name: Build and test
        run: ./mvnw -B verify
      - name: Keep test reports when something fails
        if: failure()
        uses: actions/upload-artifact@v4
        with:
          name: test-reports
          path: '**/target/surefire-reports/'

  images:
    needs: test
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    permissions:
      contents: read
      packages: write             # push to GitHub Container Registry
    strategy:
      matrix:
        module: [discovery-server, config-server, catalog-service, order-service, api-gateway]
    steps:
      - uses: actions/checkout@v5
      - name: Image names must be lower case
        run: echo "OWNER=${GITHUB_REPOSITORY_OWNER,,}" >> "$GITHUB_ENV"
      - uses: docker/setup-buildx-action@v3
      - uses: docker/login-action@v3
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}      # provided by Actions; no personal token needed
      - uses: docker/build-push-action@v6
        with:
          context: .
          build-args: MODULE=${{ matrix.module }}
          push: true
          tags: |
            ghcr.io/${{ env.OWNER }}/bookstore-${{ matrix.module }}:${{ github.sha }}
          cache-from: type=gha,scope=${{ matrix.module }}
          cache-to: type=gha,mode=max,scope=${{ matrix.module }}

  deploy:
    needs: images
    runs-on: ubuntu-latest
    environment: production         # add required reviewers to this environment for a manual approval step
    steps:
      - uses: azure/setup-kubectl@v4
      - name: Cluster credentials
        run: |
          mkdir -p ~/.kube
          echo "${{ secrets.KUBECONFIG }}" > ~/.kube/config
          chmod 600 ~/.kube/config
      - name: Roll out the new images
        run: |
          OWNER=${GITHUB_REPOSITORY_OWNER,,}
          for m in catalog-service order-service api-gateway; do
            kubectl -n bookstore set image deploy/$m app=ghcr.io/$OWNER/bookstore-$m:${{ github.sha }}
          done
          for m in catalog-service order-service api-gateway; do
            kubectl -n bookstore rollout status deploy/$m --timeout=5m
          done
```

Read it job by job:

**`test`**, on every push and pull request:
- `actions/setup-java` with `cache: maven` reuses downloaded dependencies between runs.
- `./mvnw -B verify` is the same command you run locally (`-B`: batch mode, no colours or progress bars). Run locally, it gives `BUILD SUCCESS` with 11 tests passing and the Testcontainers test skipped. On GitHub's Ubuntu runners Docker is available, so it runs too.
- On failure, the test reports are uploaded so you can read them.

**`images`**, only on `main` after `test` passes:
- A **matrix**: the same steps once per service, in parallel.
- `GITHUB_TOKEN` (automatic, scoped to this repository) logs in to GitHub Container Registry. `permissions: packages: write` grants just that.
- Images are tagged with **`github.sha`**, the commit. Registry names must be lower case, hence the `${GITHUB_REPOSITORY_OWNER,,}` step.
- `cache-from/to: type=gha` stores Docker layer cache in GitHub's cache: week 9's layering makes this pay off.

**`deploy`**:
- `environment: production` lets you add **required reviewers** in the repository settings: the job waits for a human to approve.
- `KUBECONFIG` comes from an encrypted repository secret. Better still, use your cloud's **OIDC** login (`aws-actions/configure-aws-credentials`, `google-github-actions/auth`), so no long-lived credential is stored at all.
- `rollout status` fails the job if the new pods don't become ready, and week 10's readiness probes make that meaningful.

**Make `main` safe**: in the repository's branch protection rules, require the `test` job to pass and a review before merging.

**Other things often added**: dependency updates (Dependabot or Renovate), image scanning (Trivy), code coverage (JaCoCo), static analysis (SpotBugs, Sonar), and GitOps (week 10: the pipeline commits the new tag to a config repository, and Argo CD applies it).

## 9. Deployment Strategies

| Strategy | How | Rollback | Cost |
|---|---|---|---|
| **Rolling** (week 10's default) | Replace pods a few at a time | `kubectl rollout undo` | No extra capacity |
| **Blue-green** | Run the new version beside the old, switch all traffic at once | Switch back | Double capacity during the switch |
| **Canary** | Send a small share of traffic (1-5%) to the new version, watch metrics, increase | Send it all back | Needs traffic splitting (service mesh, Argo Rollouts, ingress weights) |
| **Feature flags** | Deploy code switched off; turn it on separately, per user group | Flip the flag | A flag system and discipline to remove old flags |

**Database changes** must work with the old and the new version at the same time, because both run during any of these. Use **expand and contract**: add the new column (expand), deploy code that writes both, migrate the data, deploy code that reads only the new one, then drop the old column (contract). Flyway or Liquibase run the migrations (0-to-1 week 5).

## 10. Running in Production - A Checklist

What the course covered, as one list:

| Area | Have you… | Week |
|---|---|---|
| Health | Liveness and readiness probes, separate | 3, 10 |
| Shutdown | Graceful shutdown + preStop delay | 10 |
| Resilience | Timeouts on every call, retries only when safe, circuit breakers | 8, 11 |
| Data | Transactions and locking right; migrations; backups | 2, 12 |
| Messaging | Outbox, idempotent consumers, dead-letter topics | 6 |
| Caching | TTLs, eviction on change, works when the cache is down | 3 |
| Observability | Trace ids in logs, metrics, alerts on what users feel | 8 |
| Security | Tokens checked at the gateway, services not public, secrets outside Git | 8, 10 |
| Configuration | Same image everywhere; config and secrets at runtime | 9, 10 |
| Resources | Memory limits and JVM heap sized to them | 9, 10 |
| Delivery | Automated tests and builds; versioned images; one-command rollback | 12 |

## 11. Capstone Project

Build a small **event-ticketing system** on your own, using the course's patterns. It is deliberately close to the bookstore, so you can reuse code, but different enough that you must make the decisions yourself.

**Services:**
1. **event-service**: events with limited seats (MySQL or PostgreSQL). Reserve and release seats **without overselling** under concurrency (week 2 / week 7).
2. **booking-service**: places bookings by calling event-service through a `@LoadBalanced` client with **timeouts, retry on connection failure only, and a circuit breaker** (week 8). Publishes `BookingConfirmed` through an **outbox** (week 6).
3. **notification-service**: consumes `BookingConfirmed` **idempotently**, with retry topics and a **dead-letter topic** (weeks 5-6). Sends "emails" with `@Async` (week 4).
4. **gateway**: JWT validation, user identity passed on, rate limiting per user on booking (weeks 3, 8).
5. Optional **live-seats** service in WebFlux: an SSE stream of remaining seats per event (week 11).

**Cross-cutting requirements:**
- Caching of event details with eviction on seat changes (week 3).
- An audit aspect that logs who booked what and how long it took (week 1).
- Tracing: one booking's trace id visible in every service's logs (week 8).
- Docker images with layers and a non-root user; a `compose.yaml` that runs everything (week 9).
- Kubernetes manifests with probes, resources, ConfigMap and Secret (week 10).
- Tests: unit, slice, an oversell test, a Testcontainers test against the real database, a resilience test with a dead instance (weeks 2, 8, 12).
- A GitHub Actions workflow that runs all tests on every pull request (week 12).

**Done when:**
- [ ] 100 concurrent bookings for 10 seats produce exactly 10 bookings
- [ ] Killing one event-service instance during a load test causes at most a few failed bookings
- [ ] Stopping Kafka doesn't lose confirmations: they are sent once it's back
- [ ] A duplicate `BookingConfirmed` message sends one notification, not two
- [ ] A poison message ends up in the dead-letter topic, and others keep flowing
- [ ] `docker compose up` starts everything; the README explains how to try it
- [ ] The CI badge on the README is green

Write a short **design document** first: the services, their data, the events, and what happens when each dependency is down. That's what interviewers will ask about.

## 12. What's Next

- **Go deeper on data**: PostgreSQL in depth, indexing and query plans, Flyway, jOOQ for type-safe SQL.
- **Event-driven design**: event sourcing and CQRS, sagas for multi-service workflows (choreography vs orchestration), Kafka Streams.
- **Security**: Spring Authorization Server or Keycloak, OAuth2 flows, method-level security, OWASP Top 10.
- **Performance**: profiling (async-profiler, JFR), load testing (Gatling, k6), GraalVM native images, CRaC.
- **Platform**: Terraform for infrastructure, Helm, Argo CD, a managed Kubernetes service, service mesh.
- **Architecture**: domain-driven design, modular monoliths (Spring Modulith). Not every system needs microservices: weeks 7-8 showed what they cost.
- **Practice**: contribute to an open-source Spring project, or rebuild a system you use daily at small scale.

## 13. Common Mistakes

| Mistake | Symptom | Fix |
|---|---|---|
| Only H2 in tests | Production-only SQL and locking bugs | Testcontainers for the database tests that matter |
| A new container per test class | Slow suites | Static containers, shared configuration, context caching |
| `latest` image tags in tests | Tests break when the image changes | Pin versions, as in production |
| Skipped Docker tests unnoticed in CI | False confidence | CI must have Docker; fail instead of skip there |
| Rebuilding the artifact per environment | "Worked in staging" | Build once, promote the same image |
| Long-lived cloud keys in CI secrets | Leaks with big blast radius | OIDC federation, least-privilege tokens |
| No branch protection | Broken `main` | Required checks + reviews |
| Deploys without `rollout status` | Pipeline green, production broken | Wait for readiness; fail the job |
| Breaking database changes in one release | Old pods fail during rollout | Expand and contract |

## 14. Terms Explained

| Term | Meaning |
|---|---|
| Testcontainers | Library that runs Docker containers for tests |
| `@ServiceConnection` | Boot configures connection properties from a container |
| `@Container` / `@Testcontainers` | JUnit integration that starts and stops containers |
| Container reuse | Keeping a container running between test runs (opt-in) |
| CI / CD | Continuous Integration / Continuous Delivery or Deployment |
| Workflow / job / step | A pipeline file / a unit that runs on one machine / one command or action |
| Runner | The machine executing a job |
| Matrix | Running a job once per value in a list |
| `GITHUB_TOKEN` | Automatic, short-lived credential scoped to the repository |
| Environment (Actions) | Deployment target with protection rules such as required reviewers |
| OIDC federation | CI proving its identity to a cloud without stored keys |
| Branch protection | Rules that must pass before merging |
| Blue-green / canary | Switch all traffic between two versions / shift a little traffic first |
| Feature flag | Switching behaviour on and off without deploying |
| Expand and contract | Schema changes in compatible steps |

## 15. Interview Questions

1. **Why use Testcontainers instead of H2?** Tests run against the same database engine as production, catching SQL dialect, locking and case-sensitivity differences.
2. **What does `@ServiceConnection` do?** Derives connection properties (URL, credentials) from a container and configures Spring Boot with them.
3. **How do you keep Testcontainers tests fast?** Shared static containers, context caching, reuse locally, avoiding a fresh container per class.
4. **CI vs continuous delivery vs continuous deployment?** Automatic build and test / always releasable / automatically released.
5. **Why tag images with the commit SHA?** Immutable, traceable versions; the tested artifact is exactly the deployed one; easy rollback.
6. **How do you keep secrets safe in CI?** Encrypted secrets, least-privilege permissions, OIDC instead of long-lived keys, never printing them.
7. **Rolling vs blue-green vs canary?** Gradual replacement / full switch between two environments / small traffic share first, then more.
8. **How do you change a database schema without downtime?** Expand and contract, so old and new versions work during the rollout.
9. **What should a pipeline check before deploying?** Build, tests (including integration), image scanning; after deploying, rollout readiness and smoke tests.
10. **What would you test with a real database that you can't with mocks?** Queries, constraints, transactions, locking, migrations, database-specific behaviour.

## 16. Cheat Sheet

```text
TESTCONTAINERS  deps: spring-boot-testcontainers, org.testcontainers:testcontainers-junit-jupiter, testcontainers-mysql|postgresql|kafka
                @Testcontainers(disabledWithoutDocker = true)   @Container @ServiceConnection static MySQLContainer db = new MySQLContainer("mysql:8.4")
DEV             SpringApplication.from(App::main).with(Containers.class).run(args)    ./mvnw spring-boot:test-run
                testcontainers.reuse.enable=true in ~/.testcontainers.properties + .withReuse(true)
ACTIONS         .github/workflows/ci.yml   on: push / pull_request   jobs → steps   needs:   if:   strategy.matrix
                actions/checkout · actions/setup-java (cache: maven) · docker/login-action · docker/build-push-action
                permissions: least privilege    secrets.GITHUB_TOKEN    environment: production (approvals)
IMAGES          tag = ${{ github.sha }}   ghcr.io/<owner-lowercase>/<name>   build once, promote everywhere
DEPLOY          kubectl set image deploy/x app=img:sha  →  kubectl rollout status deploy/x  (fail the job if not ready)
STRATEGIES      rolling · blue-green · canary · feature flags      schema: expand → migrate → contract
```
