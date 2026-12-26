---
mdx:
  format: md
---

# Week 8 - Resilient and Observable Microservices

> **Goal of this week:** fix what week 7's experiment exposed. When an instance dies, users shouldn't notice; when a whole service is down, callers should fail fast instead of piling up. Then make the system understandable: one trace id across every service, configuration served centrally and changed without restarts, and security enforced once, at the gateway.
>
> **Prerequisites:** [Week 7](07_Week_7_Microservices_With_Spring_Cloud.md), including its failure timeline.
>
> Previous: [Week 7 - Microservices With Spring Cloud](07_Week_7_Microservices_With_Spring_Cloud.md) · Next: [Week 9 - Docker](09_Week_9_Docker.md)

## Table of Contents
1. [Where We Start](#1-where-we-start)
2. [Resilience Patterns](#2-resilience-patterns)
3. [Resilience4j Setup](#3-resilience4j-setup)
4. [Retry - Only When It Is Safe](#4-retry---only-when-it-is-safe)
5. [Circuit Breaker](#5-circuit-breaker)
6. [Which Wraps Which - A Trap Found in Testing](#6-which-wraps-which---a-trap-found-in-testing)
7. [The Gateway - Healthy Instances Only](#7-the-gateway---healthy-instances-only)
8. [The Experiment Again](#8-the-experiment-again)
9. [Distributed Tracing](#9-distributed-tracing)
10. [Centralised Logging and Metrics](#10-centralised-logging-and-metrics)
11. [Config Server](#11-config-server)
12. [Security at the Gateway](#12-security-at-the-gateway)
13. [Testing Resilience](#13-testing-resilience)
14. [Common Mistakes](#14-common-mistakes)
15. [Terms Explained](#15-terms-explained)
16. [Weekly Build - A System That Bends](#16-weekly-build---a-system-that-bends)
17. [Interview Questions](#17-interview-questions)
18. [Cheat Sheet](#18-cheat-sheet)

---

## 1. Where We Start

Week 7 killed one of two catalog instances and sent a request per second through the gateway. Every second request failed for about a minute, until the registry and every cache had caught up. Two more problems are waiting:
- If the catalog is **completely** down or very slow, every order waits for timeouts, holding a thread each. Under load the order service runs out of threads and fails too: a **cascading failure**.
- With five services, finding out what happened to one request means searching five log files.

This week adds five things, then repeats the experiment:

| Problem | Fix | Section |
|---|---|---|
| A dead instance still gets requests (order service) | Retry on another instance, only when safe | 4 |
| A dead or slow service makes callers wait | Circuit breaker | 5 |
| A dead instance still gets requests (gateway) | Health-checked instance lists | 7 |
| "What happened to this request?" | Distributed tracing | 9 |
| Changing a setting needs a redeploy | Config server and refresh | 11 |

## 2. Resilience Patterns

| Pattern | What it does | Use when |
|---|---|---|
| **Timeout** | Gives up after a fixed time | Always. Every remote call (week 7 set 1 s connect, 3 s read) |
| **Retry** | Tries again, possibly elsewhere | The failure is temporary *and* repeating is safe |
| **Circuit breaker** | Stops calling a failing service for a while | A dependency can be down or overloaded |
| **Fallback** | Returns a substitute answer | A degraded answer beats an error (cached data, defaults) |
| **Bulkhead** | Limits concurrent calls to one dependency | One slow dependency mustn't use up all threads |
| **Rate limiter** | Limits calls per time period | Protecting a dependency, or yourself (week 3) |

They combine. A typical stack from outside in is: circuit breaker → retry → bulkhead → timeout → call.

## 3. Resilience4j Setup

**Resilience4j** is the standard Java library for these patterns. Spring Cloud Circuit Breaker integrates it:

```xml
<dependency>
    <groupId>org.springframework.cloud</groupId>
    <artifactId>spring-cloud-starter-circuitbreaker-resilience4j</artifactId>
</dependency>
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-aspectj</artifactId>   <!-- the annotations are aspects (week 1) -->
</dependency>
```

All catalog calls now go through one class:

```java
package com.example.orders;

import io.github.resilience4j.circuitbreaker.annotation.CircuitBreaker;
import io.github.resilience4j.retry.annotation.Retry;
import org.springframework.stereotype.Component;

/**
 * Every call to the catalog goes through here, wrapped in Resilience4j:
 *   CircuitBreaker (outer): after too many failed orders, stop calling for a while and fail at once.
 *   Retry (inner): try another instance if this one couldn't be reached.
 * The nesting is set by the *-aspect-order properties; settings are in application.yml under resilience4j.*
 */
@Component
public class CatalogGateway {

    private final CatalogClient client;

    public CatalogGateway(CatalogClient client) {
        this.client = client;
    }

    @Retry(name = "catalog")
    @CircuitBreaker(name = "catalog")
    public CatalogClient.Book reserve(Long bookId, int qty) {
        return client.reserve(bookId, qty);
    }

    @Retry(name = "catalog")
    @CircuitBreaker(name = "catalog")
    public CatalogClient.Book release(Long bookId, int qty) {
        return client.release(bookId, qty);
    }
}
```

The annotations name an **instance** (`"catalog"`), and its settings live in configuration:

```yaml
resilience4j:
  # Which wraps which: the higher aspect-order runs closer to the call. The breaker is OUTSIDE the
  # retry, so it sees one result per order (after retries), not every single attempt (see the lesson).
  retry:
    retry-aspect-order: 2
    instances:
      catalog:
        max-attempts: 3                     # 1 call + 2 retries
        wait-duration: 100ms
        retry-exception-predicate: com.example.orders.ConnectFailure   # only "couldn't connect"
  circuitbreaker:
    circuit-breaker-aspect-order: 1
    instances:
      catalog:
        sliding-window-type: COUNT_BASED
        sliding-window-size: 10             # judge the last 10 calls
        minimum-number-of-calls: 5          # ...once there have been at least 5
        failure-rate-threshold: 50          # open when half of them failed
        wait-duration-in-open-state: 10s    # then fail fast for 10 s
        permitted-number-of-calls-in-half-open-state: 2   # then let 2 trial calls through
        automatic-transition-from-open-to-half-open-enabled: true
        ignore-exceptions:                  # 404 / 409 are answers, not failures
          - org.springframework.web.client.HttpClientErrorException
        register-health-indicator: true
```

## 4. Retry - Only When It Is Safe

Retrying sounds harmless. It isn't, for requests that change something. Suppose "reserve 1 copy" reaches the catalog, the catalog reserves the copy, and then the *answer* is lost to a timeout. A retry reserves a second copy.

So the retry is limited to failures where the request **certainly never arrived**:

```java
package com.example.orders;

import java.net.ConnectException;
import java.util.function.Predicate;

/**
 * Retry only when the request never reached the catalog (connection refused / unreachable).
 * Then it's safe even for "reserve": nothing happened on the other side. A timeout is NOT retried:
 * the catalog may have reserved the stock and only the answer got lost.
 */
public class ConnectFailure implements Predicate<Throwable> {

    @Override
    public boolean test(Throwable t) {
        for (Throwable c = t; c != null; c = c.getCause()) {
            if (c instanceof ConnectException) {
                return true;
            }
        }
        return false;
    }
}
```

| Failure | Did the catalog act? | Retry? |
|---|---|---|
| Connection refused | No, nothing was listening | Yes, on another instance |
| Read timeout | Maybe | No (unless the call is idempotent) |
| 5xx response | Maybe | Only for idempotent calls |
| 4xx response | Yes, it answered "no" | Never |

Because the load balancer picks the next instance for each attempt (round robin), a retry after "connection refused" goes to a different, live instance.

To make writes safely retryable, give each request an **idempotency key** (week 3) so the catalog recognises a repeat. GET requests are idempotent by definition and can be retried more freely.

**Backoff and jitter:** wait between attempts, growing the wait (`exponential-backoff-multiplier`) and adding randomness, so a thousand clients don't retry in lockstep and flatten a recovering service. Keep the total retry time well under your caller's own timeout.

## 5. Circuit Breaker

A circuit breaker watches the results of calls. When too many fail, it **opens**: calls fail immediately, without touching the network, giving the struggling service room to recover. After a wait it lets a few trial calls through (**half-open**), and closes again if they succeed.

```mermaid
stateDiagram-v2
    [*] --> CLOSED
    CLOSED --> OPEN: failure rate ≥ 50% of the last 10 calls (min 5)
    OPEN --> HALF_OPEN: after 10 s
    HALF_OPEN --> CLOSED: 2 trial calls succeed
    HALF_OPEN --> OPEN: a trial call fails
```

Measured live, with every catalog instance killed:

```text
1:503 0.224s | 2:503 0.223s | 3:503 0.225s | 4:503 0.230s | 5:503 0.238s | 6:503 0.012s | 7:503 0.011s | 8:503 0.012s
```

Calls 1-5 each made 3 attempts with 100 ms between them. Then the breaker opened, and calls 6-8 failed in about 11 ms without trying. Its state, from `/actuator/circuitbreakers`:

```json
{"circuitBreakers":{"catalog":{"bufferedCalls":10,"failedCalls":5,"failureRate":"50.0%","notPermittedCalls":3,"state":"OPEN"}}}
```

After the catalog was restarted, its recovery (seconds after the restart):

```text
15s:201 "HALF_OPEN" | 17s:201 "CLOSED"
```

With a **slow** catalog (2 s per answer, a 300 ms read timeout in the test) it's the same pattern: five calls at ~315 ms, then ~6 ms. The difference is larger in real life, where a timeout might be 3-10 s per call.

An open breaker throws `CallNotPermittedException`. The order service turns it into a clear answer:

```java
@ExceptionHandler(CallNotPermittedException.class)
ProblemDetail circuitOpen(CallNotPermittedException e) {
    log.warn("{}", e.getMessage());
    ProblemDetail p = ProblemDetail.forStatusAndDetail(HttpStatus.SERVICE_UNAVAILABLE,
            "Catalog service unavailable, try again shortly");
    p.setProperty("retryAfterSeconds", 10);
    return p;
}
```

**What counts as a failure:** the `ignore-exceptions` list keeps 404 and 409 out. A customer asking for a sold-out book is not a sign that the catalog is broken. Without it, a popular sold-out book could open the circuit for everyone.

**Fallbacks:** `@CircuitBreaker(name = "catalog", fallbackMethod = "cachedBook")` calls another method when the call fails or the circuit is open. Good for reads (last known data, a default). For "reserve stock", there's no honest substitute, so the order service doesn't use one.

**Other settings worth knowing:** `slow-call-duration-threshold` and `slow-call-rate-threshold` (treat slow calls as failures), and `sliding-window-type: TIME_BASED` (judge the last N seconds instead of the last N calls).

## 6. Which Wraps Which - A Trap Found in Testing

The first version used the default nesting, where **Retry is outside the circuit breaker**. A test listed one dead and one live catalog instance. Every order should have succeeded on its second attempt. Instead:

```text
Status expected:<201> but was:<503>
Type = io.github.resilience4j.circuitbreaker.CallNotPermittedException
```

The breaker was inside the retry, so it saw **every attempt**: dead, live, dead, live. That's a 50% failure rate, exactly the threshold, so it opened and blocked the whole catalog, though every order would have succeeded.

The fix was to put the breaker outside, so it records one result per order, after the retries:

```yaml
resilience4j:
  retry:
    retry-aspect-order: 2            # higher = closer to the call (inner)
  circuitbreaker:
    circuit-breaker-aspect-order: 1  # outer
```

Afterwards:

```text
6 orders, all 201; reserve calls that reached the live instance: 6
```

"6 calls reached the live instance" also proves each order reserved stock exactly once.

Neither order is always right. Breaker outside: it reacts to "the catalog can't serve us at all". Breaker inside: it reacts to individual bad instances. With client-side load balancing over several instances, outside is usually what you want.

## 7. The Gateway - Healthy Instances Only

The gateway needed its own fix, and two attempts failed on the way.

**Attempt 1: the gateway's `Retry` filter.** Retries happened, as the log showed (`Retry policy ... exhausted`), but **every attempt went to the same dead instance**. The load balancer resolves the instance once per request, before the retry runs, whichever order the filters are declared in. A retry filter helps with a briefly overloaded instance, not a dead one.

**Attempt 2: health-checked instance lists.** Spring Cloud LoadBalancer can ping each instance's `/actuator/health` and skip the ones that don't answer, however long the registry still lists them:

```yaml
spring:
  cloud:
    loadbalancer:
      # Ping every instance's /actuator/health and skip the ones that don't answer,
      # even while the registry still lists them (week 7's dead-instance minute).
      configurations: health-check
      health-check:
        interval: 2s
        initial-delay: 0s
        refetch-instances: true            # default false: the list would be fetched ONCE, so instances
        refetch-instances-interval: 5s     # that register later (or new copies) would never be used
```

It still took two more fixes:

1. **"503 Unable to find instance" for everything.** The health checker needs a `RestClient` bean to make its pings with. Without one, Spring Cloud silently created **no** instance list at all:

```java
package com.example.gateway;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.client.RestClient;

@Configuration
class LoadBalancerConfig {

    /**
     * spring.cloud.loadbalancer.configurations=health-check needs a RestClient bean to ping instances with.
     * Without one, Spring Cloud creates no instance list at all and every request fails with
     * "503 Unable to find instance" (found while building this week).
     */
    @Bean
    RestClient loadBalancerHealthCheckClient(RestClient.Builder builder) {
        return builder.build();
    }
}
```

2. **Orders still failed live, though the tests passed.** By default the health-check list is **fetched from the registry once**. The gateway fetched order-service's list just before order-service had registered, got nothing, and never asked again. `refetch-instances: true` fixes that. Without it, new copies added while scaling up would never get traffic either.

The routes are now Java code, because the orders route needs logic (section 12):

```java
package com.example.gateway;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.function.RouterFunction;
import org.springframework.web.servlet.function.ServerResponse;

import static org.springframework.cloud.gateway.server.mvc.filter.AfterFilterFunctions.addResponseHeader;
import static org.springframework.cloud.gateway.server.mvc.filter.BeforeFilterFunctions.stripPrefix;
import static org.springframework.cloud.gateway.server.mvc.filter.LoadBalancerFilterFunctions.lb;
import static org.springframework.cloud.gateway.server.mvc.handler.GatewayRouterFunctions.route;
import static org.springframework.cloud.gateway.server.mvc.handler.HandlerFunctions.http;
import static org.springframework.web.servlet.function.RequestPredicates.path;

@Configuration
class CatalogRoute {

    @Bean
    RouterFunction<ServerResponse> catalog() {
        return route("catalog")
                .route(path("/api/catalog/**"), http())
                .before(stripPrefix(2))                       // /api/catalog/books/1 -> /books/1
                .filter(lb("catalog-service"))                // pick a healthy instance (see application.yml)
                .after(addResponseHeader("X-Served-Via", "api-gateway"))
                .build();
    }
}
```

## 8. The Experiment Again

Same setup as week 7: two catalog instances, `kill -9` one of them, then one catalog read and one order per second through the gateway.

| | Week 7 | Week 8 |
|---|---|---|
| Catalog reads failed | every second request for ~60 s | **0 of 40** |
| Orders failed | (not measured) | **1 of 30** |

The one failed order happened a second after the kill:

```text
WARN ... RemoteErrors : Catalog unavailable: I/O error on POST request for
"http://catalog-service/books/1/reserve": 10.0.0.5:8083 failed to respond
```

That request was already **on its way** to the instance when it died ("failed to respond", not "connection refused"). The catalog might have reserved the stock before dying, so the order service correctly didn't retry, and the customer got a 503 instead of a possible double reservation. Only an idempotency key would make that retry safe.

One more delay to know about: after an instance **starts**, callers can take up to ~30 s to see it, because the Eureka server caches its responses (`eureka.server.response-cache-update-interval-ms`, 30 s by default). Locally you can lower it; in production it's usually left alone.

## 9. Distributed Tracing

One order touches the gateway, the order service and the catalog. **Distributed tracing** gives each request a **trace id** that travels with it in HTTP headers (W3C `traceparent`), and each service's part of the work a **span id**.

Spring Boot 4 uses Micrometer Tracing with OpenTelemetry:

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-opentelemetry</artifactId>
</dependency>
```

```yaml
management:
  tracing:
    sampling:
      probability: 1.0          # trace every request (default 0.1); lower it under real traffic
    # Spans are sent somewhere only once management.opentelemetry.tracing.export.otlp.endpoint is set.
  otlp:
    metrics:
      export:
        enabled: false          # pushed to localhost:4318 by default: off until a collector runs
```

With that alone, every log line includes `[traceId-spanId]`, and the ids pass automatically through Boot-configured `RestClient`s and the gateway. One order, grepped by its trace id across three log files:

```text
[api-gateway]     [2276b5acaa91667b226841cc9e2d6cb4-42927516269bafdd] OrdersRoute       : POST /api/orders for user asha
[order-service]   [2276b5acaa91667b226841cc9e2d6cb4-6c2dc9e322d88c29] OrderService      : Order 5 confirmed for asha: 1 x 'Wings of Fire' via catalog-service:8081
[catalog-service] [2276b5acaa91667b226841cc9e2d6cb4-f37da0b6b8dd71c7] CatalogController : Reserved 1 x 'Wings of Fire', 3 left
```

Same trace id, a different span in each service. The default sampling of 10% would have traced only one request in ten.

**Seeing traces as timelines** needs a tracing backend. Not run in this course, but one Docker command starts a complete local set (OpenTelemetry collector, Grafana, Tempo for traces, Loki for logs, Prometheus for metrics):

```bash
docker run -p 3000:3000 -p 4317:4317 -p 4318:4318 grafana/otel-lgtm
```

Then set, in each service:

```yaml
management:
  opentelemetry:
    tracing:
      export:
        otlp:
          endpoint: http://localhost:4318/v1/traces
  otlp:
    metrics:
      export:
        enabled: true
```

and open Grafana at http://localhost:3000. Zipkin and Jaeger are other common backends.

**Metrics export had to be switched off.** The first live run logged `Failed to publish metrics to OTLP receiver (url=http://localhost:4318/v1/metrics)` every minute. The OpenTelemetry starter pushes metrics to that address by default, even with no collector. It is switched back on with the config above once a collector runs.

## 10. Centralised Logging and Metrics

Five services on several machines means logs everywhere. In production, every service ships logs to one place:

| Option | How |
|---|---|
| **Grafana Loki** | Lightweight; logs queried by labels; pairs with Tempo (traces) and Prometheus (metrics) |
| **ELK** (Elasticsearch, Logstash, Kibana) | Full-text search over logs; heavier |
| Cloud services | CloudWatch, Google Cloud Logging, Azure Monitor |

Getting the logs there:
- **Structured JSON logs.** Boot has built-in support: `logging.structured.format.console: ecs` (or `logstash`, `gelf`). Each line becomes JSON with `traceId`/`spanId` fields, easy to index.
- **OTLP log export** from the app (`management.opentelemetry.logging.export.otlp.endpoint`), or a log collector reading container output (week 9).
- Then search by trace id across all services.

**Metrics** (request rates, error rates, latencies, breaker states) come from Actuator/Micrometer (0-to-1 week 7), exported to Prometheus or via OTLP. Alert on **symptoms users feel**: error rate, latency (p95/p99), open circuit breakers, Kafka consumer lag (week 5).

This section isn't run in the course; it needs those servers.

## 11. Config Server

With many services and environments, configuration spread over jar files gets hard to manage. **Spring Cloud Config Server** serves configuration over HTTP from one place, usually a Git repository:

```java
package com.example.config;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.cloud.config.server.EnableConfigServer;

/** Serves configuration files to the other services over HTTP. */
@SpringBootApplication
@EnableConfigServer
public class ConfigServerApplication {

    public static void main(String[] args) {
        SpringApplication.run(ConfigServerApplication.class, args);
    }
}
```

```yaml
spring:
  application:
    name: config-server
  profiles:
    active: native             # read files from a folder; production usually uses a Git repository
  cloud:
    config:
      server:
        native:
          search-locations: file:${CONFIG_REPO:./config-repo}

server:
  port: 8888
```

The `config-repo` folder has one file per service (`order-service.yml`) plus optional `application.yml` for everything, and `-<profile>` variants:

```yaml
# Served by config-server to order-service (any profile).
# Change a value, then: curl -X POST localhost:8082/actuator/refresh
orders:
  max-quantity: 5
```

The client imports it:

```yaml
spring:
  config:
    # Settings from the config server (week 8). "optional:" = still start if it isn't running.
    import: optional:configserver:${CONFIG_URL:http://localhost:8888}
```

```java
package com.example.orders;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Comes from the config server (config-repo/order-service.yml). A mutable class, not a record:
 * POST /actuator/refresh re-binds it with new values while the service keeps running.
 */
@ConfigurationProperties("orders")
public class OrderProperties {

    private int maxQuantity = 10;

    public int getMaxQuantity() { return maxQuantity; }
    public void setMaxQuantity(int maxQuantity) { this.maxQuantity = maxQuantity; }
}
```

Measured live: with `max-quantity: 5`, an order for 6 is rejected:

```text
{"detail":"At most 5 copies per order","status":400,"title":"Bad Request"} [400]
```

Change the file to 8, then tell the running service:

```text
$ curl -X POST localhost:8082/actuator/refresh
["orders.max-quantity"]
{"id":4,...,"quantity":6,"total":1500.00,"status":"CONFIRMED","customer":"asha",...} [201]
```

No restart. Notes:
- `/actuator/refresh` rebinds `@ConfigurationProperties` beans and `@RefreshScope` beans. Use classes with setters; records can't be rebound.
- With many instances, **Spring Cloud Bus** (over Kafka or RabbitMQ) broadcasts the refresh to all of them.
- **Secrets** don't belong in a Git repo in plain text. Use the config server's encryption (`{cipher}...`), HashiCorp Vault, or your cloud's secret manager. On Kubernetes, ConfigMaps and Secrets often replace the config server altogether (week 10).
- Protect `/actuator/refresh`; don't expose it publicly.

## 12. Security at the Gateway

Week 9 of 0-to-1 secured one application with JWTs. With many services, a common design is to **check tokens at the gateway** and pass the user's identity on:

```java
package com.example.gateway;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.web.SecurityFilterChain;

import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;

/**
 * The gateway checks tokens once, at the edge. Browsing the catalog is public; orders need a valid JWT.
 */
@Configuration
class SecurityConfig {

    @Bean
    SecurityFilterChain api(HttpSecurity http) throws Exception {
        http.authorizeHttpRequests(auth -> auth
                        .requestMatchers(HttpMethod.GET, "/api/catalog/**").permitAll()
                        .requestMatchers("/actuator/health", "/actuator/health/**", "/actuator/info").permitAll()
                        .requestMatchers(HttpMethod.POST, "/dev/token").permitAll()   // exists only in the dev profile
                        .anyRequest().authenticated())
                .oauth2ResourceServer(o -> o.jwt(Customizer.withDefaults()))   // "Authorization: Bearer <jwt>"
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .csrf(c -> c.disable());   // tokens in headers, not cookies: no CSRF risk
        return http.build();
    }

    /**
     * Tokens signed with a shared secret (HS256), so the course runs without an identity provider.
     * With Keycloak, Auth0, Okta or Spring Authorization Server, delete this bean and set
     * spring.security.oauth2.resourceserver.jwt.issuer-uri instead (public keys, RS256).
     */
    @Bean
    JwtDecoder jwtDecoder(SecretKey jwtKey) {
        return NimbusJwtDecoder.withSecretKey(jwtKey).build();
    }

    @Bean
    SecretKey jwtKey(@Value("${bookstore.jwt.secret}") String secret) {
        return new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
    }
}
```

```java
package com.example.gateway;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.servlet.function.RouterFunction;
import org.springframework.web.servlet.function.ServerRequest;
import org.springframework.web.servlet.function.ServerResponse;

import static org.springframework.cloud.gateway.server.mvc.filter.AfterFilterFunctions.addResponseHeader;
import static org.springframework.cloud.gateway.server.mvc.filter.BeforeFilterFunctions.stripPrefix;
import static org.springframework.cloud.gateway.server.mvc.filter.LoadBalancerFilterFunctions.lb;
import static org.springframework.cloud.gateway.server.mvc.handler.GatewayRouterFunctions.route;
import static org.springframework.cloud.gateway.server.mvc.handler.HandlerFunctions.http;
import static org.springframework.web.servlet.function.RequestPredicates.path;

/**
 * The orders route in Java, because it needs logic: tell order-service WHO is ordering.
 * The gateway has already checked the token; the service trusts the X-User header it adds.
 */
@Configuration
class OrdersRoute {

    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(OrdersRoute.class);

    @Bean
    RouterFunction<ServerResponse> orders() {
        return route("orders")
                .route(path("/api/orders/**"), http())
                .before(stripPrefix(1))                    // /api/orders/5 -> /orders/5
                .before(OrdersRoute::userHeader)
                .filter(lb("order-service"))
                .after(addResponseHeader("X-Served-Via", "api-gateway"))
                .build();
    }

    static ServerRequest userHeader(ServerRequest request) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        log.info("{} {} for user {}", request.method(), request.path(), auth == null ? "-" : auth.getName());
        return ServerRequest.from(request)
                .headers(h -> {
                    h.remove("X-User");                    // never trust a client-supplied value
                    if (auth != null && auth.isAuthenticated()) {
                        h.set("X-User", auth.getName());   // the token's "sub" claim
                    }
                })
                .build();
    }
}
```

In production, an **identity provider** (Keycloak, Auth0, Okta, Entra ID, Spring Authorization Server) signs tokens with a private key, and the gateway validates them with the public key via `spring.security.oauth2.resourceserver.jwt.issuer-uri`. The course uses a shared secret so it runs with nothing else installed, and a token endpoint that exists **only in the `dev` profile**:

```java
package com.example.gateway;

import com.nimbusds.jose.jwk.source.ImmutableSecret;
import org.springframework.context.annotation.Profile;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import javax.crypto.SecretKey;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Map;

/**
 * DEVELOPMENT ONLY (profile "dev"): hands out a token for any user name, so you can try the
 * system with curl. In production an identity provider issues tokens after a real login.
 */
@RestController
@Profile("dev")
class DevTokenController {

    private final JwtEncoder encoder;

    DevTokenController(SecretKey jwtKey) {
        this.encoder = new NimbusJwtEncoder(new ImmutableSecret<>(jwtKey));
    }

    @PostMapping("/dev/token")
    Map<String, String> token(@RequestParam String user) {
        Instant now = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder()
                .subject(user)
                .issuedAt(now)
                .expiresAt(now.plus(1, ChronoUnit.HOURS))
                .build();
        JwsHeader header = JwsHeader.with(MacAlgorithm.HS256).build();
        return Map.of("token", encoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue());
    }
}
```

Verified live:

```text
$ curl -X POST localhost:8080/api/orders ...                                     [401]
$ TOKEN=$(curl -s -X POST 'localhost:8080/dev/token?user=asha' | jq -r .token)
$ curl -X POST localhost:8080/api/orders -H "Authorization: Bearer $TOKEN" ...
{"id":2,...,"customer":"asha",...} [201]
$ curl ... -H "Authorization: Bearer $TOKEN" -H 'X-User: admin' ...              # pretending to be admin
{"id":3,...,"customer":"asha",...} [201]
```

The gateway **removes any `X-User` the client sends** and sets its own from the verified token. Without that one line, anyone could claim to be anyone.

**Trusting the header is only safe if services can't be reached except through the gateway.** Locally anyone can call `localhost:8082` directly. In production that's enforced by the network (private subnets, Kubernetes NetworkPolicies, week 10). For more sensitive systems, each service also validates the token itself ("zero trust"), or services authenticate each other with mutual TLS.

The gateway is also the place for CORS, rate limiting per user (week 3's ideas), and request size limits.

## 13. Testing Resilience

Failures are easy to create in tests: a port with nothing listening (connection refused), and a stub that sleeps longer than the timeout (slow service).

```java
package com.example.orders;

import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicInteger;

/** Tiny fake catalog instances for tests. */
final class Stubs {

    private Stubs() {
    }

    /** Answers every reserve with a book, after an optional delay; counts the calls. */
    static HttpServer catalog(String name, long delayMs, AtomicInteger calls) {
        try {
            HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            s.setExecutor(java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor());
            s.createContext("/books/", ex -> {
                calls.incrementAndGet();
                try { Thread.sleep(delayMs); } catch (InterruptedException ignored) { }
                byte[] body = ("{\"id\":1,\"title\":\"Malgudi Days\",\"price\":250.00,\"stock\":8,\"servedBy\":\"" + name + "\"}")
                        .getBytes(StandardCharsets.UTF_8);
                ex.getResponseHeaders().add("Content-Type", "application/json");
                try {
                    ex.sendResponseHeaders(200, body.length);
                    ex.getResponseBody().write(body);
                } catch (IOException clientGaveUp) {
                    // the caller timed out and closed the connection
                }
                ex.close();
            });
            s.start();
            return s;
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    /** A port where nothing is listening: connecting fails at once with "connection refused". */
    static int deadPort() {
        try (ServerSocket s = new ServerSocket(0)) {
            return s.getLocalPort();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }
}
```

```java
package com.example.orders;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Week 7's experiment again: one catalog instance is dead but still listed. */
@SpringBootTest(properties = {"eureka.client.enabled=false", "spring.cloud.config.enabled=false", "orders.max-quantity=3"})
@AutoConfigureMockMvc
class RetryTest {

    static final AtomicInteger liveCalls = new AtomicInteger();
    static final HttpServer live = Stubs.catalog("catalog-live", 0, liveCalls);
    static final int dead = Stubs.deadPort();

    @DynamicPropertySource
    static void instances(DynamicPropertyRegistry r) {
        r.add("spring.cloud.discovery.client.simple.instances.catalog-service[0].uri", () -> "http://localhost:" + dead);
        r.add("spring.cloud.discovery.client.simple.instances.catalog-service[1].uri",
                () -> "http://localhost:" + live.getAddress().getPort());
    }

    @AfterAll
    static void stop() {
        live.stop(0);
    }

    @Autowired MockMvc mvc;

    @Test
    void everyOrderSucceedsBecauseRefusedConnectionsAreRetriedOnTheOtherInstance() throws Exception {
        for (int i = 0; i < 6; i++) {
            mvc.perform(post("/orders").contentType(MediaType.APPLICATION_JSON).content("{\"bookId\":1,\"quantity\":1}"))
                    .andExpect(status().isCreated())
                    .andExpect(jsonPath("$.catalogInstance").value("catalog-live"));
        }
        System.out.println("6 orders, all 201; reserve calls that reached the live instance: " + liveCalls.get());
        assertThat(liveCalls.get()).isEqualTo(6);   // each order reserved exactly once
    }

    @Test
    void theLimitComesFromConfiguration() throws Exception {
        mvc.perform(post("/orders").contentType(MediaType.APPLICATION_JSON).content("{\"bookId\":1,\"quantity\":4}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.detail").value("At most 3 copies per order"));
    }
}
```

```java
package com.example.orders;

import com.sun.net.httpserver.HttpServer;
import io.github.resilience4j.circuitbreaker.CircuitBreakerRegistry;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** The only catalog instance is alive but far too slow: every call times out. */
@SpringBootTest(properties = {"eureka.client.enabled=false", "spring.cloud.config.enabled=false",
        "spring.http.clients.read-timeout=300ms"})
@AutoConfigureMockMvc
class CircuitBreakerTest {

    static final AtomicInteger calls = new AtomicInteger();
    static final HttpServer slow = Stubs.catalog("catalog-slow", 2_000, calls);

    @DynamicPropertySource
    static void instances(DynamicPropertyRegistry r) {
        r.add("spring.cloud.discovery.client.simple.instances.catalog-service[0].uri",
                () -> "http://localhost:" + slow.getAddress().getPort());
    }

    @AfterAll
    static void stop() {
        slow.stop(0);
    }

    @Autowired MockMvc mvc;
    @Autowired CircuitBreakerRegistry breakers;

    @Test
    void afterFiveFailuresTheBreakerOpensAndCallsFailFast() throws Exception {
        List<String> results = new ArrayList<>();
        for (int i = 1; i <= 8; i++) {
            long t0 = System.nanoTime();
            int status = mvc.perform(post("/orders").contentType(MediaType.APPLICATION_JSON)
                    .content("{\"bookId\":1,\"quantity\":1}")).andReturn().getResponse().getStatus();
            long ms = (System.nanoTime() - t0) / 1_000_000;
            results.add(i + ":" + status + " in " + ms + "ms");
        }
        System.out.println(String.join(", ", results));
        System.out.println("breaker state: " + breakers.circuitBreaker("catalog").getState()
                + ", calls that reached the slow catalog: " + calls.get());

        assertThat(breakers.circuitBreaker("catalog").getState().name()).isEqualTo("OPEN");
        assertThat(calls.get()).isEqualTo(5);        // calls 6-8 never left the order service
        assertThat(results.get(7)).startsWith("8:503");
    }
}
```

```text
1:503 in 339ms, 2:503 in 315ms, 3:503 in 314ms, 4:503 in 314ms, 5:503 in 322ms, 6:503 in 8ms, 7:503 in 6ms, 8:503 in 6ms
breaker state: OPEN, calls that reached the slow catalog: 5
```

The gateway test lists a dead instance next to a live one and checks security:

```java
package com.example.gateway;

import com.nimbusds.jose.jwk.source.ImmutableSecret;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.ResponseEntity;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.client.RestClient;

import javax.crypto.SecretKey;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "eureka.client.enabled=false")
class GatewayRoutingTest {

    static final List<String> received = new CopyOnWriteArrayList<>();
    static final HttpServer catalog = echo("catalog");
    static final HttpServer orders = echo("orders");
    static final int deadCatalog = deadPort();

    @DynamicPropertySource
    static void services(DynamicPropertyRegistry r) {
        r.add("spring.cloud.discovery.client.simple.instances.catalog-service[0].uri", () -> "http://localhost:" + deadCatalog);
        r.add("spring.cloud.discovery.client.simple.instances.catalog-service[1].uri",
                () -> "http://localhost:" + catalog.getAddress().getPort());
        r.add("spring.cloud.discovery.client.simple.instances.order-service[0].uri",
                () -> "http://localhost:" + orders.getAddress().getPort());
    }

    @AfterAll
    static void stop() {
        catalog.stop(0);
        orders.stop(0);
    }

    @LocalServerPort int port;
    @Autowired SecretKey jwtKey;

    RestClient client() {
        return RestClient.builder().baseUrl("http://localhost:" + port)
                .defaultStatusHandler(s -> true, (req, res) -> { }).build();
    }

    @Test
    void publicCatalogReadsSkipTheDeadInstance() throws InterruptedException {
        Thread.sleep(3_000);   // let the first health check run (every 2 s)
        List<Integer> statuses = new ArrayList<>();
        for (int i = 0; i < 4; i++) {
            ResponseEntity<String> r = client().get().uri("/api/catalog/books/1").retrieve().toEntity(String.class);
            statuses.add(r.getStatusCode().value());
            assertThat(r.getBody()).startsWith("catalog got GET /books/1");
            assertThat(r.getHeaders().getFirst("X-Served-Via")).isEqualTo("api-gateway");
        }
        System.out.println("4 catalog reads with one dead instance listed: " + statuses);
        assertThat(statuses).containsOnly(200);
    }

    @Test
    void ordersNeedATokenAndTheServiceLearnsWhoIsOrdering() {
        var noToken = client().post().uri("/api/orders").body("{}").retrieve().toEntity(String.class);
        var badToken = client().post().uri("/api/orders").header("Authorization", "Bearer not-a-real-token")
                .body("{}").retrieve().toEntity(String.class);
        var ok = client().post().uri("/api/orders")
                .header("Authorization", "Bearer " + token("asha"))
                .header("X-User", "admin")                         // an attempt to pretend to be someone else
                .body("{}").retrieve().toEntity(String.class);

        System.out.println("no token -> " + noToken.getStatusCode().value() + ", bad token -> " + badToken.getStatusCode().value()
                + ", valid token -> " + ok.getStatusCode().value() + " " + ok.getBody());
        assertThat(noToken.getStatusCode().value()).isEqualTo(401);
        assertThat(badToken.getStatusCode().value()).isEqualTo(401);
        assertThat(ok.getBody()).isEqualTo("orders got POST /orders X-User=asha");
    }

    @Test
    void unknownPathsAreNotFoundOrRejected() {
        var r = client().get().uri("/api/payments/1").header("Authorization", "Bearer " + token("asha"))
                .retrieve().toEntity(String.class);
        assertThat(r.getStatusCode().value()).isEqualTo(404);
    }

    private String token(String user) {
        var encoder = new NimbusJwtEncoder(new ImmutableSecret<>(jwtKey));
        var claims = JwtClaimsSet.builder().subject(user).issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(300)).build();
        return encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims)).getTokenValue();
    }

    private static HttpServer echo(String name) {
        try {
            HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            s.createContext("/actuator/health", ex -> {
                byte[] up = "{\"status\":\"UP\"}".getBytes(StandardCharsets.UTF_8);
                ex.getResponseHeaders().add("Content-Type", "application/json");
                ex.sendResponseHeaders(200, up.length);
                ex.getResponseBody().write(up);
                ex.close();
            });
            s.createContext("/", ex -> {
                String user = ex.getRequestHeaders().getFirst("X-User");
                String text = name + " got " + ex.getRequestMethod() + " " + ex.getRequestURI().getPath()
                        + (user != null ? " X-User=" + user : "");
                received.add(text);
                byte[] body = text.getBytes(StandardCharsets.UTF_8);
                ex.sendResponseHeaders(200, body.length);
                ex.getResponseBody().write(body);
                ex.close();
            });
            s.start();
            return s;
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    private static int deadPort() {
        try (ServerSocket s = new ServerSocket(0)) {
            return s.getLocalPort();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }
}
```

```text
4 catalog reads with one dead instance listed: [200, 200, 200, 200]
no token -> 401, bad token -> 401, valid token -> 200 orders got POST /orders X-User=asha
```

The live experiments in sections 5, 8 and 12 found two problems the tests didn't (the one-time instance fetch, and metrics export noise). Tests and real runs catch different things; this course does both.

For bigger systems, **chaos engineering** tools (Chaos Monkey for Spring Boot, Toxiproxy, Kubernetes chaos tools) inject latency and failures into running environments on purpose.

## 14. Common Mistakes

| Mistake | Symptom | Fix |
|---|---|---|
| Retrying non-idempotent calls on any error | Double reservations, double charges | Retry only "never arrived" failures, or use idempotency keys |
| Retrying 4xx | Pointless load | Retry only temporary failures |
| Retries without backoff | Thundering herd against a recovering service | Backoff + jitter |
| Breaker inside the retry with load balancing | One bad instance opens the breaker for the whole service | Breaker outside (aspect order) |
| Counting business errors as failures | Breaker opens on sold-out books | `ignore-exceptions` |
| No timeouts | Breaker never sees failures; threads stuck | Timeouts first, then breakers |
| Gateway retry expecting a different instance | Every attempt hits the dead one | Health-checked instance lists |
| Health checks without a `RestClient` bean | "Unable to find instance" for everything | Define one |
| Health checks without `refetch-instances` | Services registered later never get traffic | `refetch-instances: true` |
| Sampling left at 10% while debugging | Traces missing for most requests | 1.0 in development |
| OTLP metrics on with no collector | Error log every minute | `management.otlp.metrics.export.enabled: false` until there is one |
| Trusting identity headers from clients | Anyone can impersonate anyone | Gateway strips and sets them; services unreachable directly |
| Secrets in the config repo | Leaked credentials | Encryption, Vault, secret managers |
| Records for refreshable properties | Refresh has no effect | Mutable `@ConfigurationProperties` classes |

## 15. Terms Explained

| Term | Meaning |
|---|---|
| Cascading failure | One failing service makes its callers fail too |
| Resilience4j | Java library for retry, circuit breaker, bulkhead, rate limiter, time limiter |
| Circuit breaker (closed/open/half-open) | Normal / failing fast / testing with a few calls |
| Failure rate threshold / sliding window | Percentage that opens the breaker / the recent calls it's measured over |
| Fallback | Substitute result when a call fails |
| Bulkhead | Limit on concurrent calls to one dependency |
| Backoff / jitter | Growing wait between retries / randomness added to it |
| Aspect order | Which annotation-based wrapper runs outside which |
| Health-check instance list | Load balancer list filtered by pinging each instance |
| Distributed tracing | Following one request across services |
| Trace / span | The whole request's journey / one service's part of it |
| `traceparent` | W3C header carrying trace and span ids |
| Sampling | Recording only a fraction of traces |
| OpenTelemetry / OTLP | Vendor-neutral standard for telemetry / its wire protocol |
| Structured logging | Log lines as JSON fields instead of free text |
| Config server | Service that serves configuration to others |
| `/actuator/refresh` | Re-reads configuration in a running app |
| Identity provider | Issues tokens after login (Keycloak, Auth0, …) |
| Zero trust | Every service verifies callers itself, nothing trusted by network location |

## 16. Weekly Build - A System That Bends

**Requirements:**
1. Resilience4j in the order service: retry on connection failures only, a circuit breaker that ignores 4xx, the breaker outside the retry.
2. A clear 503 with `retryAfterSeconds` when the breaker is open.
3. The gateway with health-checked load balancing (`RestClient` bean, `refetch-instances`).
4. Tracing in every service with sampling 1.0; find one order's trace id in all three logs.
5. A config server with `orders.max-quantity`; change it and refresh without a restart.
6. JWT validation at the gateway; public catalog reads; `X-User` stripped and set from the token; a dev-only token endpoint.
7. Tests: dead + live instance (all orders succeed, one reservation each), slow instance (breaker opens after 5), gateway (dead instance skipped, 401s, header not spoofable).
8. Repeat week 7's `kill -9` experiment and fill in the table in section 8 with your numbers.
9. Bonus: run `grafana/otel-lgtm` with Docker, enable OTLP export, and find an order's trace in Grafana.

**Checklist:**
- [ ] Killing one instance causes at most a request or two to fail
- [ ] With the catalog fully down, orders fail in milliseconds, not seconds
- [ ] You can explain why that one failed order wasn't retried
- [ ] Nothing in the config repo is secret

## 17. Interview Questions

1. **What is a circuit breaker and what are its states?** It stops calls to a failing dependency: closed (normal), open (fail fast), half-open (trial calls).
2. **When is a retry dangerous?** For non-idempotent operations where the request may have been processed; retry only certain-not-delivered failures or use idempotency keys.
3. **How should retry and circuit breaker be combined?** Usually the breaker outside the retry, so it judges overall outcomes; inside, one bad instance can open it for everyone.
4. **What exceptions should a circuit breaker ignore?** Business/client errors (4xx) that don't indicate the dependency is unhealthy.
5. **What is a bulkhead?** A limit on concurrent calls to one dependency, so it can't use up all threads.
6. **How does distributed tracing work?** A trace id propagated in headers (`traceparent`), spans per service, exported to a backend and correlated in logs.
7. **Why sample traces, and what's the trade-off?** Cost and volume; low sampling misses rare problems. Use tail-based sampling or higher rates for errors.
8. **What does Spring Cloud Config provide?** Central, versioned configuration served over HTTP, with refresh at runtime.
9. **How would you secure a microservice system?** Tokens from an identity provider, validated at the gateway (and optionally in each service), services not publicly reachable, mTLS between services if needed.
10. **A dependency is slow, not down. What happens without protection?** Threads pile up waiting, the caller exhausts its pool and fails too; timeouts, breakers on slow calls, and bulkheads prevent it.

## 18. Cheat Sheet

```text
DEPS         spring-cloud-starter-circuitbreaker-resilience4j + spring-boot-starter-aspectj
ANNOTATIONS  @CircuitBreaker(name="x", fallbackMethod="f")  @Retry(name="x")  @Bulkhead  @RateLimiter  @TimeLimiter
RETRY        resilience4j.retry.instances.x: max-attempts, wait-duration, retry-exception-predicate / retry-exceptions
BREAKER      resilience4j.circuitbreaker.instances.x: sliding-window-size, minimum-number-of-calls,
             failure-rate-threshold, wait-duration-in-open-state, permitted-number-of-calls-in-half-open-state,
             ignore-exceptions, slow-call-duration-threshold
ORDER        retry.retry-aspect-order: 2  circuitbreaker.circuit-breaker-aspect-order: 1   (higher = inner)
ACTUATOR     /actuator/circuitbreakers  /actuator/retries   management.health.circuitbreakers.enabled
GATEWAY LB   spring.cloud.loadbalancer.configurations=health-check, health-check.interval, refetch-instances=true
             + a RestClient bean
TRACING      spring-boot-starter-opentelemetry   management.tracing.sampling.probability=1.0
             export: management.opentelemetry.tracing.export.otlp.endpoint   logs get [traceId-spanId]
CONFIG       server: spring-cloud-config-server + @EnableConfigServer (native|git)   :8888
             client: spring-cloud-starter-config + spring.config.import=optional:configserver:http://...
             refresh: POST /actuator/refresh (mutable @ConfigurationProperties / @RefreshScope)
SECURITY     gateway: oauth2-resource-server, jwt; strip + set X-User from token; services not public
```
