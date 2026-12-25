---
mdx:
  format: md
---

# Week 7 - Production-Ready Features

> **Goal of this week:** make the app ready to run for real: health checks and metrics (Actuator), live API documentation (Swagger/OpenAPI), fast development restarts (DevTools), useful logs, typed configuration per environment, and safe calls to other services (RestClient).
>
> **Prerequisites:** [Week 6](06_Week_6_JPA_Relationships.md).
>
> Previous: [Week 6 - JPA Relationships](06_Week_6_JPA_Relationships.md) · Next: [Week 8 - Spring Security Basics](08_Week_8_Spring_Security_Basics.md)

## Table of Contents
1. [What "Production-Ready" Means](#1-what-production-ready-means)
2. [Actuator - Health, Info, Metrics, Loggers](#2-actuator---health-info-metrics-loggers)
3. [Swagger and OpenAPI with springdoc](#3-swagger-and-openapi-with-springdoc)
4. [DevTools - Restart on Save](#4-devtools---restart-on-save)
5. [Logging](#5-logging)
6. [Typed Configuration and Profiles](#6-typed-configuration-and-profiles)
7. [Calling Other APIs - RestClient](#7-calling-other-apis---restclient)
8. [RestTemplate and Other Clients](#8-resttemplate-and-other-clients)
9. [The Complete Configuration](#9-the-complete-configuration)
10. [Common Mistakes](#10-common-mistakes)
11. [Terms Explained](#11-terms-explained)
12. [Weekly Build - Observable Bookstore](#12-weekly-build---observable-bookstore)
13. [Interview Questions](#13-interview-questions)
14. [Cheat Sheet](#14-cheat-sheet)

---

## 1. What "Production-Ready" Means

Code that works on your laptop isn't finished. In production you also need to answer:

| Question | Tool this week |
|---|---|
| Is the app alive? Is the database reachable? | Actuator `/health` |
| How many requests, how slow, how many errors? | Actuator `/metrics` |
| What went wrong at 3 a.m.? | Logging |
| How do other developers use the API? | OpenAPI + Swagger UI |
| Same code, different database and secrets per environment? | Profiles + typed configuration |
| What if a service we call is slow or down? | RestClient with timeouts |

## 2. Actuator - Health, Info, Metrics, Loggers

**What is it?** A starter that adds ready-made management endpoints under `/actuator`.

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-actuator</artifactId>
</dependency>
```

Only `health` is exposed over HTTP by default. Choose the others explicitly:

```yaml
management:
  endpoints:
    web:
      exposure:
        include: health,info,metrics,loggers
  endpoint:
    health:
      show-details: when-authorized   # details only for signed-in users
  info:
    env:
      enabled: true                   # publish info.* properties at /actuator/info
info:
  app:
    name: Bookstore API
    version: 1.0
```

Real responses from the course project:

```bash
curl localhost:8080/actuator/health
```
```json
{"groups":["liveness","readiness"],"status":"UP"}
```

Signed in as an admin (week 9), the same endpoint shows each check:

```json
{"components":{"db":{"details":{"database":"H2","validationQuery":"isValid()"},"status":"UP"},
 "diskSpace":{"status":"UP", ...},"livenessState":{"status":"UP"},"ping":{"status":"UP"},
 "readinessState":{"status":"UP"}, ...},"groups":["liveness","readiness"],"status":"UP"}
```

```bash
curl localhost:8080/actuator/info
```
```json
{"app":{"name":"Bookstore API","version":1.0}}
```

| Endpoint | Shows |
|---|---|
| `/actuator/health` | `UP`/`DOWN`, plus database, disk… checks. Load balancers and Kubernetes call it; `/health/liveness` and `/health/readiness` are the probe versions |
| `/actuator/info` | Build and app information |
| `/actuator/metrics` | Names of all metrics; `/actuator/metrics/{name}` for one |
| `/actuator/loggers` | Log levels; you can **change them while running** |
| `/actuator/env`, `/beans`, `/configprops`, `/mappings` | Debugging views. Never expose them publicly: they reveal settings |

**Metrics.** Actuator uses **Micrometer** to count and time things: HTTP requests, JVM memory, database connection pool, and more:

```bash
curl localhost:8080/actuator/metrics/http.server.requests -H "Authorization: Bearer $TOKEN"
```
```json
{"name":"http.server.requests","baseUnit":"seconds",
 "measurements":[{"statistic":"COUNT","value":7.0},{"statistic":"TOTAL_TIME","value":0.884},{"statistic":"MAX","value":0.469}],
 "availableTags":[{"tag":"uri","values":["/actuator/info","/actuator/health","/api/auth/login", ...]},
                  {"tag":"status","values":["401","200"]}, ...]}
```

Filter with tags: `/actuator/metrics/http.server.requests?tag=uri:/api/books&tag=status:200`. In real systems, Prometheus collects these numbers and Grafana draws dashboards (`micrometer-registry-prometheus` adds `/actuator/prometheus`).

**Change a log level without restarting:**

```bash
curl -X POST localhost:8080/actuator/loggers/com.example.bookstore \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"configuredLevel":"DEBUG"}'
# 204, then:
curl localhost:8080/actuator/loggers/com.example.bookstore -H "Authorization: Bearer $TOKEN"
# {"configuredLevel":"DEBUG","effectiveLevel":"DEBUG"}
```

**Security:** the course project lets anyone read `health` and `info`, and requires the ADMIN role for every other `/actuator/**` path (week 8). Without a token, `/actuator/metrics` returns 401.

## 3. Swagger and OpenAPI with springdoc

**What is it?** **OpenAPI** is a standard JSON/YAML description of an API: its paths, parameters, request and response shapes. **Swagger UI** is a web page that reads it and lets you try every endpoint. The **springdoc-openapi** library generates both from your controllers.

```xml
<dependency>
    <groupId>org.springdoc</groupId>
    <artifactId>springdoc-openapi-starter-webmvc-ui</artifactId>
    <version>3.3.1</version>   <!-- springdoc 3.x is for Spring Boot 4 -->
</dependency>
```

Start the app and open:
- `http://localhost:8080/swagger-ui.html`: the interactive page (redirects to `/swagger-ui/index.html`)
- `http://localhost:8080/v3/api-docs`: the raw OpenAPI JSON. Real start of it:

```json
{"openapi":"3.1.0","info":{"title":"Bookstore API","description":"Books, authors and reviews","version":"1.0"},
 "security":[{"bearer":[]}],"paths":{"/api/books/{id}":{"get":{"tags":["Books"], ...
```

Describe the API and its sign-in with an `OpenAPI` bean, so the page gets an **Authorize** button for JWTs (week 9):

```java
package com.example.bookstore.config;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.jpa.repository.config.EnableJpaAuditing;

@Configuration
@EnableJpaAuditing // fills @CreatedDate / @LastModifiedDate
@EnableConfigurationProperties(BookstoreProperties.class)
public class AppConfig {

    @Bean
    OpenAPI bookstoreOpenApi(BookstoreProperties props) {
        return new OpenAPI()
                .info(new Info().title(props.name() + " API").version("1.0").description("Books, authors and reviews"))
                .components(new Components().addSecuritySchemes("bearer",
                        new SecurityScheme().type(SecurityScheme.Type.HTTP).scheme("bearer").bearerFormat("JWT")))
                .addSecurityItem(new SecurityRequirement().addList("bearer"));
    }
}
```

Annotations add detail where useful:

```java
@Tag(name = "Books")                                                  // groups endpoints
@Operation(summary = "List books, optionally by author, with paging and sorting")
@Parameter(description = "Author name, case-insensitive")
@ApiResponse(responseCode = "404", description = "No such book")
@Schema(example = "9780143039655")                                     // on DTO fields
```

Validation annotations (`@NotBlank`, `@Size`, `@Positive`) appear in the docs automatically.

**With Spring Security:** permit `/swagger-ui.html`, `/swagger-ui/**` and `/v3/api-docs/**`. The course project first forgot `/swagger-ui.html` and got a 401 on that exact address.

**In production**, springdoc warns at startup that the docs are on by default. Turn them off unless the API is public:

```yaml
springdoc:
  api-docs:
    enabled: false
  swagger-ui:
    enabled: false
```

## 4. DevTools - Restart on Save

**What is it?** A development-only module that restarts the app automatically when compiled classes change, in a second or two, much faster than a cold start (it keeps library classes loaded and reloads only yours).

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-devtools</artifactId>
    <scope>runtime</scope>
    <optional>true</optional>
</dependency>
```

- **IntelliJ:** restarts when you *build* (Ctrl+F9 / Cmd+F9). For restart on save: *Settings → Build → Compiler → Build project automatically*, plus *Advanced Settings → Allow auto-make to start even if developed application is currently running*.
- **VS Code / Eclipse:** they compile on save, so it just works.
- It also turns off template caching and adds sensible development defaults.
- It's **switched off automatically** when you run the packaged jar (`java -jar`), so it can't slow production. `<optional>true</optional>` keeps it out of other projects that depend on yours.
- A restart resets an in-memory H2 database; the dev seeder puts sample data back.

## 5. Logging

**What is it?** Spring Boot logs through **SLF4J** (the API you code against) with **Logback** (the library that writes the lines). Each line has a time, level, thread, logger name and message:

```text
2026-12-26T02:46:34.330+05:30  INFO 114237 --- [bookstore] [main] c.example.bookstore.service.BookService  : Created book 1 (The Blue Umbrella)
```

**Writing logs:**

```java
@Slf4j                      // Lombok: private static final Logger log = LoggerFactory.getLogger(BookService.class);
public class BookService {
    log.info("Created book {} ({})", saved.getId(), saved.getTitle());   // {} placeholders, not "+"
    log.warn("Book lookup failed for {}: {}", isbn, e.getMessage());
    log.error("Unhandled error on {} {}", method, uri, ex);              // exception last → full stack trace
}
```

**Levels**, from most to least detailed: `TRACE`, `DEBUG`, `INFO`, `WARN`, `ERROR`. Setting a logger to `INFO` hides `DEBUG` and `TRACE`.

| Level | Use for |
|---|---|
| `ERROR` | Something failed and needs attention (unexpected exceptions) |
| `WARN` | Unusual but handled (an outside service timed out, we fell back) |
| `INFO` | Important business events (book created, order paid), startup |
| `DEBUG` | Details for developers while investigating |
| `TRACE` | Extremely detailed (every step) |

**Configuring:**

```yaml
logging:
  level:
    root: INFO
    com.example.bookstore: INFO
    org.hibernate.SQL: DEBUG        # every SQL statement
    org.hibernate.orm.jdbc.bind: TRACE   # also the ? parameter values (very noisy)
  file:
    name: logs/bookstore.log        # also write to a file (rotated at 10 MB by default)
```

**Rules:**
- Never log passwords, tokens, card numbers or personal data.
- Use placeholders (`{}`), not string `+`: the string is only built if the level is on.
- Log an exception **once**, where it's handled, with the exception object as the last argument.
- For full control (JSON logs, different files per level) add `src/main/resources/logback-spring.xml`. Boot also supports structured JSON logs with one property: `logging.structured.format.console: ecs` (or `logstash`, `gelf`).

## 6. Typed Configuration and Profiles

**`@Value` vs `@ConfigurationProperties`.** `@Value("${bookstore.max-page-size}")` reads one value. For a group of settings, bind them to a record: typed, validated at startup, and easy to test.

```java
package com.example.bookstore.config;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.validation.annotation.Validated;

/** Typed settings from application.yml (prefix "bookstore"). */
@ConfigurationProperties(prefix = "bookstore")
@Validated
public record BookstoreProperties(
        @NotBlank String name,
        @Min(1) int maxPageSize,
        Jwt jwt,
        BookInfo bookInfo
) {
    public record Jwt(@NotBlank String secret, @Min(1) long expiryMinutes) {}
    public record BookInfo(@NotBlank String baseUrl) {}
}
```

```yaml
bookstore:
  name: Bookstore
  max-page-size: 50                       # kebab-case in YAML → maxPageSize in Java
  jwt:
    secret: ${JWT_SECRET:change-me-this-dev-secret-is-at-least-32-bytes}
    expiry-minutes: 60
  book-info:
    base-url: https://openlibrary.org
```

Register it with `@EnableConfigurationProperties(BookstoreProperties.class)` (in `AppConfig` above) and inject `BookstoreProperties` anywhere. With `@Validated`, a missing `bookstore.name` stops the app at startup with a clear message instead of failing later.

**Profiles** (from week 2) select per-environment settings. The project uses `dev` (H2, sample data, H2 console, SQL logging) and `prod` (MySQL from environment variables, `ddl-auto: validate`, no Swagger, quieter logs):

```bash
java -jar bookstore.jar --spring.profiles.active=prod
SPRING_PROFILES_ACTIVE=prod java -jar bookstore.jar
```

**Secrets** never go in committed files: use `${ENV_VAR}` placeholders and set the variables on the server (or a secrets manager). A default after `:` (`${JWT_SECRET:...}`) is for development only.

**Order of precedence** (higher wins): command-line arguments → environment variables → `application-{profile}.yml` → `application.yml`. So `--server.port=9090` beats the file.

## 7. Calling Other APIs - RestClient

**What is it?** `RestClient` is Spring's modern, fluent HTTP client (since Spring 6.1). Boot 4 auto-configures a `RestClient.Builder` when you add `spring-boot-starter-restclient`:

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-restclient</artifactId>
</dependency>
```

The course project looks up book details from the free Open Library API:

```java
package com.example.bookstore.client;

import com.example.bookstore.config.BookstoreProperties;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.util.List;
import java.util.Optional;

/** Calls the free Open Library API to look up a book by ISBN. */
@Component
public class BookInfoClient {

    private static final Logger log = LoggerFactory.getLogger(BookInfoClient.class);
    private final RestClient http;

    public BookInfoClient(RestClient.Builder builder, BookstoreProperties props) {
        this.http = builder.baseUrl(props.bookInfo().baseUrl()).build();
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record OpenLibraryBook(String title, List<String> publishers, String publish_date, Integer number_of_pages) {}

    public Optional<OpenLibraryBook> lookup(String isbn) {
        try {
            return Optional.ofNullable(http.get()
                    .uri("/isbn/{isbn}.json", isbn)
                    .accept(MediaType.APPLICATION_JSON)
                    .retrieve()
                    .body(OpenLibraryBook.class));
        } catch (RestClientException e) {
            log.warn("Book lookup failed for {}: {}", isbn, e.getMessage());
            return Optional.empty();
        }
    }
}
```

```java
package com.example.bookstore.controller;

import com.example.bookstore.client.BookInfoClient;
import com.example.bookstore.exception.ResourceNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
public class LookupController {

    private final BookInfoClient client;

    @GetMapping("/api/lookup/{isbn}")
    public BookInfoClient.OpenLibraryBook lookup(@PathVariable String isbn) {
        return client.lookup(isbn).orElseThrow(() -> new ResourceNotFoundException("ISBN", isbn));
    }
}
```

```bash
curl localhost:8080/api/lookup/9780143039655
```
```json
{"title":"Malgudi days","publishers":["Penguin Books"],"publish_date":"2006","number_of_pages":264}
```

**Things to notice:**
- Inject the **builder**, not `new RestClient()`: the builder carries Boot's settings (Jackson, timeouts, metrics).
- `@JsonIgnoreProperties(ignoreUnknown = true)` on the record: Open Library returns dozens of fields we don't need.
- `.retrieve()` throws `RestClientException` subclasses for 4xx/5xx and network errors. Here every failure becomes `Optional.empty()` and a `WARN` log. Use `.onStatus(...)` to treat statuses differently.
- Other verbs: `.post().uri(...).contentType(APPLICATION_JSON).body(obj).retrieve().toBodilessEntity()`; `.toEntity(X.class)` gives status and headers too.

**Always set timeouts.** Without them, a hung outside service holds your request threads forever. Boot 4 settings:

```yaml
spring:
  http:
    clients:
      connect-timeout: 2s      # Boot 3 name: spring.http.client.connect-timeout
      read-timeout: 5s
```

Tested against a local server that never answers: the lookup gave up after **5.1 seconds** with a 404 and this log line, instead of hanging:

```text
WARN ... c.e.bookstore.client.BookInfoClient : Book lookup failed for 9780143039655: I/O error on GET request for "http://127.0.0.1:8095/isbn/9780143039655.json": Request cancelled
```

Week 10 tests this client with `MockRestServiceServer`, so tests never call the real internet.

## 8. RestTemplate and Other Clients

| Client | Status in Spring 7 | Use |
|---|---|---|
| `RestClient` | Current, recommended | Blocking calls in normal Spring MVC apps (this course) |
| `RestTemplate` | **Deprecated for removal since Spring Framework 7.1** (verified in `spring-web` 7.1.1) | Old code; you'll still read it in tutorials and existing projects |
| `WebClient` | Current | Reactive (WebFlux) apps, streaming |
| HTTP interface clients (`@HttpExchange`) | Current | Declare an interface, Spring implements the calls (like Spring Data for HTTP) |

`RestTemplate` for reference, so you can read older code:

```java
RestTemplate rt = new RestTemplate();
OpenLibraryBook b = rt.getForObject("https://openlibrary.org/isbn/{isbn}.json", OpenLibraryBook.class, isbn);
ResponseEntity<String> r = rt.postForEntity(url, requestBody, String.class);
```

The `RestClient` version of the first line: `http.get().uri("/isbn/{isbn}.json", isbn).retrieve().body(OpenLibraryBook.class)`. Migration is mostly mechanical; `RestClient.create(restTemplate)` even reuses an existing template's settings.

## 9. The Complete Configuration

The full `application.yml` of the course project (weeks 8 and 9 explain the security and JWT parts):

```yaml
spring:
  application:
    name: bookstore
  profiles:
    default: dev
  jpa:
    open-in-view: false        # don't hold a DB connection while the response is written
    hibernate:
      ddl-auto: update         # dev only: create/alter tables from the entities
    properties:
      hibernate:
        format_sql: true

  web:
    error:
      include-message: always  # Boot 3 name: server.error.include-message
  http:
    clients:                   # timeouts for RestClient calls to other services
      connect-timeout: 2s      # Boot 3 name: spring.http.client.connect-timeout
      read-timeout: 5s

server:
  port: 8080

bookstore:
  name: Bookstore
  max-page-size: 50
  jwt:
    secret: ${JWT_SECRET:change-me-this-dev-secret-is-at-least-32-bytes}
    expiry-minutes: 60
  book-info:
    base-url: https://openlibrary.org

management:
  endpoints:
    web:
      exposure:
        include: health,info,metrics,loggers
  endpoint:
    health:
      show-details: when-authorized
  info:
    env:
      enabled: true

info:
  app:
    name: Bookstore API
    version: 1.0

logging:
  level:
    com.example.bookstore: INFO
    org.hibernate.SQL: DEBUG   # print every SQL statement (dev)

---
spring:
  config:
    activate:
      on-profile: dev
  datasource:
    url: jdbc:h2:mem:bookstore
  h2:
    console:
      enabled: true            # http://localhost:8080/h2-console

---
spring:
  config:
    activate:
      on-profile: prod
  datasource:
    url: jdbc:mysql://${DB_HOST:localhost}:${DB_PORT:3306}/bookstore
    username: ${DB_USER}
    password: ${DB_PASSWORD}
  jpa:
    hibernate:
      ddl-auto: validate       # never change the schema automatically in production
springdoc:                     # no public API explorer in production
  api-docs:
    enabled: false
  swagger-ui:
    enabled: false
logging:
  level:
    org.hibernate.SQL: WARN
```

## 10. Common Mistakes

| Mistake | Symptom | Fix |
|---|---|---|
| `include: "*"` for actuator in production | `/env`, `/beans`, `/heapdump` public: settings and memory leaked | Expose only what you need; secure the rest |
| Health details public | Internal hostnames and versions visible | `show-details: when-authorized` |
| Swagger on in production for a private API | Full API map public | `springdoc.*.enabled: false` in prod |
| Security blocks Swagger | 401 on `/swagger-ui.html` | Permit `/swagger-ui.html`, `/swagger-ui/**`, `/v3/api-docs/**` |
| `System.out.println` for logging | No levels, timestamps or files | SLF4J `log.info(...)` |
| Logging secrets | Passwords and tokens in log files | Never log them |
| `log.error(e.getMessage())` | Stack trace lost | `log.error("context", e)` |
| No HTTP client timeouts | Threads stuck when a service hangs | `spring.http.clients.*-timeout` |
| `new RestTemplate()` in new code | Deprecated API, no Boot settings | Injected `RestClient.Builder` |
| Secrets in `application.yml` | Leaked in git | `${ENV_VAR}` |

## 11. Terms Explained

| Term | Meaning |
|---|---|
| Actuator | Spring Boot's management endpoints (`/actuator/*`) |
| Health indicator | One check inside `/health` (db, diskSpace…) |
| Liveness / readiness | "Is the process alive?" / "Can it take traffic now?" |
| Micrometer | The metrics library behind Actuator |
| Prometheus / Grafana | Popular metrics collector / dashboard tools |
| OpenAPI | Standard machine-readable API description |
| Swagger UI | Web page for exploring and calling an API from its OpenAPI description |
| springdoc | Library generating OpenAPI from Spring controllers |
| DevTools | Development-only fast restart and defaults |
| SLF4J / Logback | Logging API / implementation |
| Log level | How important a message is (TRACE…ERROR) |
| Structured logging | Log lines as JSON, for log search tools |
| `@ConfigurationProperties` | Binds a group of settings to a typed class |
| Profile | A named set of settings for one environment |
| `RestClient` | Spring's fluent blocking HTTP client |
| Timeout | Maximum wait for a connection or response |

## 12. Weekly Build - Observable Bookstore

**Requirements:**
1. Add Actuator; expose `health`, `info`, `metrics`, `loggers`; add `info.app.*`.
2. Add springdoc; describe the API in an `OpenAPI` bean; add `@Tag` and `@Operation` to every controller; check Swagger UI shows the validation rules.
3. Add DevTools and confirm a code change restarts the app in seconds.
4. Replace every `@Value` with a `BookstoreProperties` record; make a missing setting fail at startup.
5. Add `BookInfoClient` and `GET /api/lookup/{isbn}`, with 2 s connect and 5 s read timeouts.
6. Add a `prod` profile: MySQL from env vars, `ddl-auto: validate`, Swagger off, SQL logs off.
7. Bonus: add `micrometer-registry-prometheus` and look at `/actuator/prometheus`.

**Checklist:**
- [ ] `/actuator/health` returns `UP`; stopping MySQL turns it `DOWN` (prod profile)
- [ ] You changed a log level at runtime through `/actuator/loggers`
- [ ] `/actuator/metrics/http.server.requests` counts your calls
- [ ] Every request in Swagger UI works
- [ ] No secret is in any committed file

## 13. Interview Questions

1. **What is Spring Boot Actuator?** A starter providing production endpoints: health, info, metrics, loggers, env, mappings and more.
2. **Which Actuator endpoints are exposed over HTTP by default?** Only `health`. Others need `management.endpoints.web.exposure.include`.
3. **Liveness vs readiness?** Liveness: should the process be restarted? Readiness: should it receive traffic right now?
4. **How do you document a Spring REST API?** springdoc-openapi generates OpenAPI JSON and Swagger UI from controllers; annotations add descriptions.
5. **What does DevTools do, and is it in production?** Fast automatic restarts and dev defaults; it disables itself in a packaged jar.
6. **SLF4J vs Logback?** SLF4J is the logging API; Logback is Boot's default implementation.
7. **Why `{}` placeholders in log calls?** The message is only formatted if the level is enabled, and it's cleaner than concatenation.
8. **`@Value` vs `@ConfigurationProperties`?** Single value vs a typed, validatable group bound by prefix.
9. **RestTemplate vs RestClient vs WebClient?** RestTemplate is the old template API, deprecated for removal since Spring 7.1; RestClient is its fluent replacement for blocking calls; WebClient is reactive.
10. **Why set HTTP client timeouts?** Without them, a slow dependency ties up your threads and can take your service down too.

## 14. Cheat Sheet

```text
ACTUATOR   spring-boot-starter-actuator   /actuator/health /info /metrics/{name} /loggers/{name}
           management.endpoints.web.exposure.include=health,info,metrics,loggers
           management.endpoint.health.show-details=when-authorized
           POST /actuator/loggers/x {"configuredLevel":"DEBUG"}  → change level live
SWAGGER    org.springdoc:springdoc-openapi-starter-webmvc-ui:3.3.1  → /swagger-ui.html  /v3/api-docs
           @Tag @Operation @Parameter @ApiResponse @Schema   prod: springdoc.api-docs.enabled=false
DEVTOOLS   spring-boot-devtools (runtime, optional) → restart on build; off in java -jar
LOGGING    @Slf4j  log.info("x {}", v)  log.error("ctx", ex)   logging.level.<pkg>=DEBUG
           logging.file.name=logs/app.log   logging.structured.format.console=ecs
CONFIG     @ConfigurationProperties(prefix="x") @Validated record   @EnableConfigurationProperties
           ${ENV_VAR:default}   --spring.profiles.active=prod   CLI > env > profile yml > yml
HTTP       spring-boot-starter-restclient   inject RestClient.Builder
           http.get().uri("/isbn/{i}.json", i).retrieve().body(X.class)
           spring.http.clients.connect-timeout=2s  read-timeout=5s   (Boot 3: spring.http.client.*)
           RestTemplate: deprecated for removal since Spring 7.1
```
