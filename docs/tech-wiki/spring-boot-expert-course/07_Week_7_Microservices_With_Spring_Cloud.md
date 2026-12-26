---
mdx:
  format: md
---

# Week 7 - Microservices With Spring Cloud

> **Goal of this week:** split the bookstore into separate services that find each other by name, call each other through declarative HTTP clients, spread load over several copies, and sit behind one API gateway. Run the whole system on your machine, break it on purpose, and measure what happens.
>
> **Prerequisites:** [Week 6](06_Week_6_Reliable_Messaging_With_Kafka.md). 0-to-1 week 7 (`RestClient`). Comfortable running several terminals.
>
> Previous: [Week 6 - Reliable Messaging With Kafka](06_Week_6_Reliable_Messaging_With_Kafka.md) · Next: [Week 8 - Resilient and Observable Microservices](08_Week_8_Resilient_and_Observable_Microservices.md)

## Table of Contents
1. [Monolith or Microservices](#1-monolith-or-microservices)
2. [Drawing Service Boundaries](#2-drawing-service-boundaries)
3. [The System We'll Build](#3-the-system-well-build)
4. [Spring Cloud and Versions](#4-spring-cloud-and-versions)
5. [A Multi-Module Project](#5-a-multi-module-project)
6. [Service Discovery With Eureka](#6-service-discovery-with-eureka)
7. [The Catalog Service](#7-the-catalog-service)
8. [Calling Another Service - HTTP Interfaces](#8-calling-another-service---http-interfaces)
9. [Client-Side Load Balancing](#9-client-side-load-balancing)
10. [Errors Across Services](#10-errors-across-services)
11. [The API Gateway](#11-the-api-gateway)
12. [Running the Whole System](#12-running-the-whole-system)
13. [Bug Found Live - Each Copy Had Its Own Database](#13-bug-found-live---each-copy-had-its-own-database)
14. [Breaking It - When an Instance Dies](#14-breaking-it---when-an-instance-dies)
15. [Testing Services Without the Others](#15-testing-services-without-the-others)
16. [Common Mistakes](#16-common-mistakes)
17. [Terms Explained](#17-terms-explained)
18. [Weekly Build - Bookstore in Pieces](#18-weekly-build---bookstore-in-pieces)
19. [Interview Questions](#19-interview-questions)
20. [Cheat Sheet](#20-cheat-sheet)

---

## 1. Monolith or Microservices

The bookstore so far is a **monolith**: one application, one database, deployed as one unit. That's a good thing to be. **Microservices** split the system into small services that are developed, deployed and scaled independently, each owning its data.

| | Monolith | Microservices |
|---|---|---|
| Deploy | Everything at once | Each service on its own schedule |
| Scale | The whole app | Only the busy service |
| Team | Everyone in one codebase | A team per service |
| Failure | One bug can take everything down | Failures can be contained (with work, week 8) |
| Calls | In-process method calls (nanoseconds, always succeed) | Network calls (milliseconds, can fail, can be slow) |
| Data | One database, joins and transactions | A database per service; no cross-service transactions (week 6 sagas) |
| Operations | One thing to run and monitor | Many: discovery, gateway, tracing, centralised logs (weeks 8-10) |

**Start with a well-structured monolith** (a "modular monolith": clear packages, no reaching into other modules' tables). Split when a real reason appears: teams blocking each other, very different scaling needs, or parts that must be deployed separately. Splitting too early gives you all the costs before any of the benefits.

## 2. Drawing Service Boundaries

Split along **business capabilities**, not technical layers. "Catalog", "Orders", "Payments", "Shipping" are good services. "Database service" and "validation service" are not.

Rules of thumb:
- **Each service owns its data.** No other service reads its tables. They ask through its API or listen to its events.
- **Things that change together stay together.** If every feature touches both services, they're one service.
- **Prefer events for "tell others what happened"** (weeks 5-6) and **calls for "I need an answer now"** (this week).
- **Avoid chains of calls.** A request that goes A → B → C → D is slow and fails if any of them fails.

Domain-Driven Design calls these boundaries **bounded contexts**: areas where a word like "book" has one clear meaning. In the catalog, a book has a title and a price. In shipping, it's a parcel with a weight.

## 3. The System We'll Build

```mermaid
flowchart LR
    C[Client] -->|":8080 /api/..."| G[api-gateway]
    G -->|lb://catalog-service| CA1[catalog-service :8081]
    G -->|lb://catalog-service| CA2[catalog-service :8083]
    G -->|lb://order-service| O[order-service :8082]
    O -->|"lb://catalog-service<br/>reserve stock"| CA1
    O --> CA2
    CA1 --> DB1[(catalog DB)]
    CA2 --> DB1
    O --> DB2[(orders DB)]
    G -.register / look up.-> E[discovery-server<br/>Eureka :8761]
    CA1 -.-> E
    CA2 -.-> E
    O -.-> E
```

- **discovery-server**: the registry where services register and look each other up.
- **catalog-service**: books and stock. Two copies, to see load balancing.
- **order-service**: places orders and reserves stock in the catalog over HTTP.
- **api-gateway**: the one public entry point; routes `/api/catalog/**` and `/api/orders/**`.

## 4. Spring Cloud and Versions

**Spring Cloud** is a set of projects for distributed systems: discovery (Eureka, Consul, Kubernetes), a gateway, load balancing, circuit breakers, configuration, and more.

Its releases are named by year (**2026.0.x**), and each release train matches one Spring Boot generation:

| Spring Cloud | Spring Boot |
|---|---|
| 2026.0.x | 4.2.x |
| 2025.1.x | 4.0.x |
| 2025.0.x | 3.5.x |

A mismatch is one of the most common causes of startup failures. Spring Cloud checks compatibility at startup and fails with a clear message. Check the table on the Spring Cloud project page when you upgrade Boot.

Import the release train once, as a BOM (bill of materials), and every Spring Cloud dependency gets a matching version.

## 5. A Multi-Module Project

Four applications in one Maven build. The parent POM:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0"
         xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
         xsi:schemaLocation="http://maven.apache.org/POM/4.0.0 https://maven.apache.org/xsd/maven-4.0.0.xsd">
    <modelVersion>4.0.0</modelVersion>

    <parent>
        <groupId>org.springframework.boot</groupId>
        <artifactId>spring-boot-starter-parent</artifactId>
        <version>4.2.1</version>
        <relativePath/>
    </parent>

    <groupId>com.example.cloud</groupId>
    <artifactId>bookstore-cloud</artifactId>
    <version>0.0.1-SNAPSHOT</version>
    <packaging>pom</packaging>
    <description>The bookstore split into services (weeks 7 and 8)</description>

    <modules>
        <module>discovery-server</module>
        <module>catalog-service</module>
        <module>order-service</module>
        <module>api-gateway</module>
    </modules>

    <properties>
        <java.version>21</java.version>
        <spring-cloud.version>2026.0.1</spring-cloud.version>
    </properties>

    <!-- One version for every Spring Cloud library, matched to this Spring Boot version -->
    <dependencyManagement>
        <dependencies>
            <dependency>
                <groupId>org.springframework.cloud</groupId>
                <artifactId>spring-cloud-dependencies</artifactId>
                <version>${spring-cloud.version}</version>
                <type>pom</type>
                <scope>import</scope>
            </dependency>
        </dependencies>
    </dependencyManagement>

    <build>
        <pluginManagement>
            <plugins>
                <plugin>
                    <groupId>org.springframework.boot</groupId>
                    <artifactId>spring-boot-maven-plugin</artifactId>
                </plugin>
            </plugins>
        </pluginManagement>
    </build>
</project>
```

Each module is a normal Spring Boot app with its own `pom.xml`, `application.yml`, port, and (where it has data) database. For example the order service's dependencies:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0"
         xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
         xsi:schemaLocation="http://maven.apache.org/POM/4.0.0 https://maven.apache.org/xsd/maven-4.0.0.xsd">
    <modelVersion>4.0.0</modelVersion>
    <parent>
        <groupId>com.example.cloud</groupId>
        <artifactId>bookstore-cloud</artifactId>
        <version>0.0.1-SNAPSHOT</version>
    </parent>
    <artifactId>order-service</artifactId>

    <dependencies>
        <dependency>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-starter-webmvc</artifactId>
        </dependency>
        <dependency>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-starter-data-jpa</artifactId>
        </dependency>
        <dependency>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-starter-validation</artifactId>
        </dependency>
        <dependency>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-starter-actuator</artifactId>
        </dependency>
        <dependency>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-starter-restclient</artifactId>
        </dependency>
        <dependency>
            <groupId>org.springframework.cloud</groupId>
            <artifactId>spring-cloud-starter-netflix-eureka-client</artifactId>
        </dependency>
        <dependency>
            <groupId>com.h2database</groupId>
            <artifactId>h2</artifactId>
            <scope>runtime</scope>
        </dependency>
        <dependency>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-starter-webmvc-test</artifactId>
            <scope>test</scope>
        </dependency>
        <dependency>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-starter-test</artifactId>
            <scope>test</scope>
        </dependency>
    </dependencies>

    <build>
        <plugins>
            <plugin>
                <groupId>org.springframework.boot</groupId>
                <artifactId>spring-boot-maven-plugin</artifactId>
            </plugin>
        </plugins>
    </build>
</project>
```

`mvn package` from the top builds all four jars; `mvn -pl order-service test` builds one. In a real company, each service would often have its own repository and pipeline. One build is easier for learning.

## 6. Service Discovery With Eureka

Services start and stop, scale up and down, and get new addresses. Hard-coding `http://10.0.0.5:8081` doesn't work. A **service registry** keeps the current list:

1. Each instance **registers** at startup ("catalog-service is at 10.0.0.5:8081").
2. It sends a **heartbeat** regularly; if heartbeats stop, the registry **evicts** it.
3. Clients **fetch** the registry and call by name.

```java
package com.example.discovery;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.cloud.netflix.eureka.server.EnableEurekaServer;

/** The phone book: services register here and look each other up by name. */
@SpringBootApplication
@EnableEurekaServer
public class DiscoveryServerApplication {

    public static void main(String[] args) {
        SpringApplication.run(DiscoveryServerApplication.class, args);
    }
}
```

```yaml
spring:
  application:
    name: discovery-server

server:
  port: 8761

eureka:
  client:
    register-with-eureka: false   # it IS the registry; don't register with itself
    fetch-registry: false
  server:
    enable-self-preservation: false    # dev only: forget stopped instances quickly
    eviction-interval-timer-in-ms: 5000
```

Clients only need `spring-cloud-starter-netflix-eureka-client` and the registry's URL. Registration happens automatically under `spring.application.name`.

**Self-preservation:** if many instances stop sending heartbeats at once, Eureka assumes the *network* is the problem and stops evicting. That's sensible in production; locally, where you kill things on purpose, it just keeps dead instances around, so it's off here.

Eureka's dashboard is at http://localhost:8761. The registry as JSON is at `/eureka/apps`.

**Alternatives:** Consul, ZooKeeper, or on Kubernetes the platform's own DNS-based discovery (week 10), where you usually don't run Eureka at all.

## 7. The Catalog Service

A small service with its own database:

```java
package com.example.catalog;

import jakarta.validation.constraints.Positive;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

@RestController
@RequestMapping("/books")
public class CatalogController {

    private final BookRepository books;
    private final Environment env;

    public CatalogController(BookRepository books, Environment env) {
        this.books = books;
        this.env = env;
    }

    @GetMapping
    public List<BookDto> all() {
        return books.findAll().stream().map(this::dto).toList();
    }

    @GetMapping("/{id}")
    public BookDto one(@PathVariable Long id) {
        return dto(find(id, false));
    }

    /** Takes copies out of stock for an order. 409 if there aren't enough. */
    @PostMapping("/{id}/reserve")
    @Transactional
    public BookDto reserve(@PathVariable Long id, @RequestParam @Positive int qty) {
        Book b = find(id, true);
        if (b.getStock() < qty) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Only " + b.getStock() + " left of '" + b.getTitle() + "'");
        }
        b.setStock(b.getStock() - qty);
        return dto(b);
    }

    /** Puts copies back: the compensating action if the order fails later (week 6, sagas). */
    @PostMapping("/{id}/release")
    @Transactional
    public BookDto release(@PathVariable Long id, @RequestParam @Positive int qty) {
        Book b = find(id, true);
        b.setStock(b.getStock() + qty);
        return dto(b);
    }

    private Book find(Long id, boolean lock) {
        return (lock ? books.findByIdForUpdate(id) : books.findById(id))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Book " + id + " not found"));
    }

    private BookDto dto(Book b) {
        String servedBy = env.getProperty("spring.application.name") + ":" + env.getProperty("local.server.port");
        return new BookDto(b.getId(), b.getTitle(), b.getPrice(), b.getStock(), servedBy);
    }
}
```

```yaml
spring:
  application:
    name: catalog-service          # the name other services use to find this one
  datasource:
    # ONE database shared by every running copy of the service. (An in-memory database per copy
    # let two copies sell the same last book: see the lesson.) AUTO_SERVER lets several processes
    # open the same H2 file; in production this is MySQL/PostgreSQL.
    url: jdbc:h2:file:${CATALOG_DB:./data/catalog};AUTO_SERVER=TRUE
  jpa:
    open-in-view: false
    hibernate:
      ddl-auto: update
  mvc:
    problemdetails:
      enabled: true                # errors as RFC 9457 JSON

server:
  port: ${PORT:8081}               # PORT=8083 starts a second copy

eureka:
  client:
    service-url:
      defaultZone: ${EUREKA_URL:http://localhost:8761/eureka/}
    registry-fetch-interval-seconds: 5      # dev: notice changes quickly (default 30)
  instance:
    prefer-ip-address: true
    lease-renewal-interval-in-seconds: 5    # dev: heartbeat every 5 s (default 30)
    lease-expiration-duration-in-seconds: 15

management:
  endpoints:
    web:
      exposure:
        include: health,info
```

- **`servedBy`** in every response shows which copy answered, so load balancing is visible.
- **`reserve` locks the row** (`PESSIMISTIC_WRITE`, week 2), because two orders can arrive at once.
- **`release`** puts stock back: the compensating action if a later step fails (week 6).
- **Shorter heartbeat and fetch intervals** (5 s instead of 30 s) so you can watch changes locally. Production usually keeps the defaults.
- The datasource comment refers to a bug found while running the system (section 13).

## 8. Calling Another Service - HTTP Interfaces

Declare the other service's API as a Java interface, and Spring generates the HTTP client:

```java
package com.example.orders;

import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.service.annotation.GetExchange;
import org.springframework.web.service.annotation.HttpExchange;
import org.springframework.web.service.annotation.PostExchange;

import java.math.BigDecimal;

/** The catalog service's API, as a Java interface. Spring writes the HTTP code. */
@HttpExchange("/books")
public interface CatalogClient {

    record Book(Long id, String title, BigDecimal price, int stock, String servedBy) {}

    @GetExchange("/{id}")
    Book get(@PathVariable Long id);

    @PostExchange("/{id}/reserve")
    Book reserve(@PathVariable Long id, @RequestParam int qty);

    @PostExchange("/{id}/release")
    Book release(@PathVariable Long id, @RequestParam int qty);
}
```

```java
package com.example.orders;

import org.springframework.boot.restclient.autoconfigure.RestClientBuilderConfigurer;
import org.springframework.cloud.client.loadbalancer.LoadBalanced;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.support.RestClientAdapter;
import org.springframework.web.service.invoker.HttpServiceProxyFactory;

@Configuration
class ClientConfig {

    /**
     * @LoadBalanced: "http://catalog-service" is a service NAME, not a host. Before each request,
     * Spring Cloud LoadBalancer asks the registry for the running instances and picks one (round robin).
     * The configurer applies Boot's settings (timeouts from spring.http.clients.*) to this builder.
     */
    @Bean
    @LoadBalanced
    RestClient.Builder loadBalancedRestClientBuilder(RestClientBuilderConfigurer configurer) {
        return configurer.configure(RestClient.builder());
    }

    @Bean
    CatalogClient catalogClient(RestClient.Builder loadBalancedRestClientBuilder) {
        RestClient rest = loadBalancedRestClientBuilder.baseUrl("http://catalog-service").build();
        return HttpServiceProxyFactory.builderFor(RestClientAdapter.create(rest)).build()
                .createClient(CatalogClient.class);
    }
}
```

- `@HttpExchange` / `@GetExchange` / `@PostExchange` (Spring Framework 6+) describe the endpoints, with the same annotations for parameters as controllers.
- `HttpServiceProxyFactory` + `RestClientAdapter` turn the interface into a working client backed by `RestClient`.
- `RestClientBuilderConfigurer` applies Boot's client settings, such as the 1 s connect and 3 s read timeouts in `spring.http.clients`. **Every remote call needs a timeout.**
- The client returns its own `Book` record, not the catalog's class. Services share an API contract, not code.

Older projects use **Spring Cloud OpenFeign** for the same idea. It's feature-complete and in maintenance mode; HTTP interfaces are the current approach.

The order service uses it:

```java
package com.example.orders;

import com.example.orders.OrderDtos.OrderRequest;
import com.example.orders.OrderDtos.OrderResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;

@Service
public class OrderService {

    private static final Logger log = LoggerFactory.getLogger(OrderService.class);

    private final CatalogClient catalog;
    private final OrderRepository orders;

    public OrderService(CatalogClient catalog, OrderRepository orders) {
        this.catalog = catalog;
        this.orders = orders;
    }

    /**
     * Two services, two databases, no shared transaction. If saving the order fails after the
     * stock was reserved, put the stock back (a compensating action, as in a saga).
     * No @Transactional here: holding a database transaction open during HTTP calls ties up a connection.
     */
    public OrderResponse place(OrderRequest req) {
        CatalogClient.Book reserved = catalog.reserve(req.bookId(), req.quantity());   // 404 / 409 propagate
        try {
            BigDecimal total = reserved.price().multiply(BigDecimal.valueOf(req.quantity()));
            PurchaseOrder saved = orders.save(new PurchaseOrder(req.bookId(), reserved.title(), req.quantity(), total, "CONFIRMED"));
            log.info("Order {} confirmed: {} x '{}' via {}", saved.getId(), req.quantity(), reserved.title(), reserved.servedBy());
            return toResponse(saved, reserved.servedBy());
        } catch (RuntimeException e) {
            log.warn("Saving the order failed, releasing {} x book {}", req.quantity(), req.bookId());
            catalog.release(req.bookId(), req.quantity());
            throw e;
        }
    }

    public OrderResponse get(Long id) {
        return orders.findById(id).map(o -> toResponse(o, null))
                .orElseThrow(() -> new org.springframework.web.server.ResponseStatusException(
                        org.springframework.http.HttpStatus.NOT_FOUND, "Order " + id + " not found"));
    }

    private static OrderResponse toResponse(PurchaseOrder o, String instance) {
        return new OrderResponse(o.getId(), o.getBookId(), o.getTitle(), o.getQuantity(), o.getTotal(), o.getStatus(), instance);
    }
}
```

There's no `@Transactional` around `place`. A transaction held open during HTTP calls keeps a database connection busy for as long as the other service takes, and it can't roll back the other service's changes anyway. Instead, if saving fails after the reservation, the code releases the stock: a two-step saga in miniature.

## 9. Client-Side Load Balancing

`@LoadBalanced` makes `http://catalog-service` a **service name**. Before each request, **Spring Cloud LoadBalancer** gets the instances from the registry and picks one, round-robin by default. No separate load-balancer server is involved; the choice happens inside the calling service. That's why it's called client-side.

Through the gateway, four reads of the same book:

```text
{"id":1,"title":"Malgudi Days","price":250.00,"stock":10,"servedBy":"catalog-service:8081"}
{"id":1,"title":"Malgudi Days","price":250.00,"stock":10,"servedBy":"catalog-service:8083"}
{"id":1,"title":"Malgudi Days","price":250.00,"stock":10,"servedBy":"catalog-service:8081"}
{"id":1,"title":"Malgudi Days","price":250.00,"stock":10,"servedBy":"catalog-service:8083"}
```

Other strategies: `RandomLoadBalancer`, zone preference, health-check-based lists, sticky sessions. Choose per service with `@LoadBalancerClient(name = "catalog-service", configuration = …)`.

## 10. Errors Across Services

A remote call can fail in ways a method call can't: the other service is down, slow, returns 4xx/5xx, or there's no instance at all. Decide what each means for **your** caller:

```java
package com.example.orders;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.ResourceAccessException;

/** Turns failures of the catalog service into sensible answers for OUR caller. */
@RestControllerAdvice
class RemoteErrors {

    private static final Logger log = LoggerFactory.getLogger(RemoteErrors.class);

    /** 404 / 409 from the catalog: pass the status and its explanation on. */
    @ExceptionHandler(HttpClientErrorException.class)
    ProblemDetail clientError(HttpClientErrorException e) {
        ProblemDetail remote = e.getResponseBodyAs(ProblemDetail.class);
        String detail = remote != null && remote.getDetail() != null ? remote.getDetail() : e.getStatusText();
        return ProblemDetail.forStatusAndDetail(e.getStatusCode(), detail);
    }

    /** The catalog can't be reached (down, timeout) or has no running instance. */
    @ExceptionHandler({ResourceAccessException.class, IllegalStateException.class})
    ProblemDetail unavailable(RuntimeException e) {
        log.warn("Catalog unavailable: {}", e.getMessage());
        return ProblemDetail.forStatusAndDetail(HttpStatus.SERVICE_UNAVAILABLE, "Catalog service unavailable, try again shortly");
    }
}
```

| From the catalog | Order service answers | Why |
|---|---|---|
| 404 Book not found | 404 with the same detail | The client asked for something that doesn't exist |
| 409 Only 0 left | 409 with the same detail | The client can choose another quantity |
| Connection refused, timeout, no instances | 503 "Catalog service unavailable" | Not the client's fault; try later |
| Any 5xx | 500 (default) | Week 8 adds fallbacks |

Never pass internal details (stack traces, internal host names) through to clients.

## 11. The API Gateway

Clients shouldn't need to know that there are four services, on which ports, or how many copies. The **API gateway** is the single entry point. It routes requests and is the natural place for things every request needs: authentication, rate limits, CORS, request ids (week 8).

Spring Cloud Gateway comes in two flavours: **Server WebMVC** (servlet-based, used here, works naturally with virtual threads) and **Server WebFlux** (reactive, week 11). Routes are configuration:

```yaml
spring:
  application:
    name: api-gateway
  cloud:
    gateway:
      server:
        webmvc:
          routes:
            - id: catalog
              uri: lb://catalog-service          # lb:// = look the name up in the registry
              predicates:
                - Path=/api/catalog/**
              filters:
                - StripPrefix=2                   # /api/catalog/books/1 -> /books/1
                - AddResponseHeader=X-Served-Via, api-gateway
            - id: orders
              uri: lb://order-service
              predicates:
                - Path=/api/orders/**
              filters:
                - StripPrefix=1                   # /api/orders/5 -> /orders/5
                - AddResponseHeader=X-Served-Via, api-gateway

server:
  port: ${PORT:8080}

eureka:
  client:
    service-url:
      defaultZone: ${EUREKA_URL:http://localhost:8761/eureka/}
    registry-fetch-interval-seconds: 5
  instance:
    prefer-ip-address: true

management:
  endpoints:
    web:
      exposure:
        include: health,info
```

- **Predicates** decide whether a route matches: `Path`, `Method`, `Header`, `Host`, `Query`, and more.
- **Filters** change requests and responses: `StripPrefix`, `RewritePath`, `AddRequestHeader`, `AddResponseHeader`, `Retry`, `CircuitBreaker`, rate limiting.
- `lb://catalog-service` uses the same client-side load balancing.
- In Spring Cloud 2025.0 and later, the properties are under `spring.cloud.gateway.server.webmvc`. Tutorials using `spring.cloud.gateway.mvc` are for older versions, and that configuration is silently ignored.

Routes can also be written in Java with `GatewayRouterFunctions.route()`, useful when they need logic.

The reactive gateway has an `/actuator/gateway` endpoint that lists routes. The WebMVC gateway doesn't. The first version of this config exposed `gateway` anyway, which did nothing; it has been removed.

## 12. Running the Whole System

Build once, then start each app in its own terminal, in this order:

```bash
cd bookstore-cloud
mvn package

java -jar discovery-server/target/discovery-server-0.0.1-SNAPSHOT.jar           # 1. registry, :8761
PORT=8081 java -jar catalog-service/target/catalog-service-0.0.1-SNAPSHOT.jar   # 2. catalog copy 1
PORT=8083 java -jar catalog-service/target/catalog-service-0.0.1-SNAPSHOT.jar   # 3. catalog copy 2 (after 1 is up)
java -jar order-service/target/order-service-0.0.1-SNAPSHOT.jar                 # 4. orders, :8082
java -jar api-gateway/target/api-gateway-0.0.1-SNAPSHOT.jar                     # 5. gateway, :8080
```

(Windows PowerShell: `$env:PORT=8083; java -jar ...`.)

After about 10 seconds, the registry lists everyone (addresses shortened):

```text
API-GATEWAY ['10.0.0.5:api-gateway:8080 UP']
CATALOG-SERVICE ['10.0.0.5:catalog-service:8083 UP', '10.0.0.5:catalog-service:8081 UP']
ORDER-SERVICE ['10.0.0.5:order-service:8082 UP']
```

Try it, always through the gateway:

```bash
curl localhost:8080/api/catalog/books
curl -X POST localhost:8080/api/orders -H 'Content-Type: application/json' -d '{"bookId":3,"quantity":1}'
curl localhost:8080/api/orders/1
curl -i localhost:8080/api/catalog/books/1 | grep X-Served-Via     # added by the gateway
```

## 13. Bug Found Live - Each Copy Had Its Own Database

The first version of the catalog used `jdbc:h2:mem:catalog`, as every earlier week did. "The Blue Umbrella" has 2 copies. Three orders through the gateway:

```text
{"id":1,...,"status":"CONFIRMED","catalogInstance":"catalog-service:8083"}
{"id":2,...,"status":"CONFIRMED","catalogInstance":"catalog-service:8081"}
{"id":3,...,"status":"CONFIRMED","catalogInstance":"catalog-service:8083"}
```

**Three sold out of two.** Asking each copy directly showed why:

```text
{"id":3,"title":"The Blue Umbrella",...,"stock":1,"servedBy":"catalog-service:8081"}
{"id":3,"title":"The Blue Umbrella",...,"stock":0,"servedBy":"catalog-service:8083"}
```

Each process had its own in-memory database, so each copy thought it had 2 books.

**Copies of a service must be stateless and share one database.** Anything stored only inside one copy (memory, local files, in-process caches) differs between copies. The fix was a file database that several processes can share (`jdbc:h2:file:…;AUTO_SERVER=TRUE`); in production it's MySQL or PostgreSQL. After the fix:

```text
{"id":1,...,"status":"CONFIRMED","catalogInstance":"catalog-service:8081"}  [201]
{"id":2,...,"status":"CONFIRMED","catalogInstance":"catalog-service:8083"}  [201]
{"detail":"Only 0 left of 'The Blue Umbrella'","status":409,"title":"Conflict"}  [409]
```

The row lock in `reserve` now protects the stock across both copies too. Notice also why copy 2 is started after copy 1: both seed sample data when the table is empty, and starting them together could seed it twice.

The unit tests all passed with the in-memory database. Only running two copies revealed the problem.

## 14. Breaking It - When an Instance Dies

With everything running, catalog copy 8083 was killed with `kill -9`: no clean shutdown, no deregistration, like a crash or a lost machine. Then one request per second through the gateway:

```text
1:200 2:500 3:200 4:500 5:200 6:500 ... 61:500 62:200 63:500 64:200
```

**Every second request failed for about a minute.** The timeline from the logs:

| Time after the kill | What happened |
|---|---|
| ~1 s | Gateway: `Connect to http://10.0.0.5:8083 failed: Connection refused` |
| ~30 s | Eureka: `expired lease for CATALOG-SERVICE/...:8083`, instance removed |
| ~62 s | Last failed request at the gateway |
| later | All requests succeed |

Why so long?
1. **Eureka waits** for missed heartbeats. The lease is 15 s, but Eureka evicts after roughly twice the lease duration.
2. **The gateway's copy of the registry** refreshes every 5 s.
3. **Spring Cloud LoadBalancer caches the instance list** for 35 s by default (`spring.cloud.loadbalancer.cache.ttl`).

Shorter timings help a little, but there will always be a window where a dead instance is still listed. The real fixes are resilience patterns: **retry on another instance**, **circuit breakers** and **fallbacks**. That's week 8, which starts from this exact experiment.

## 15. Testing Services Without the Others

Each service's tests run without Eureka or the other services:
- `eureka.client.enabled=false` turns off registration.
- **Spring Cloud's simple discovery client** reads instances from properties: `spring.cloud.discovery.client.simple.instances.catalog-service[0].uri=http://localhost:1234`.
- Small stub servers (the JDK's `HttpServer`) play the other services.

```java
package com.example.orders;

import com.sun.net.httpserver.HttpExchange;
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

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Two fake copies of catalog-service, registered under that name with Spring Cloud's
 * "simple" discovery client (a fixed list in properties) instead of Eureka.
 */
@SpringBootTest(properties = "eureka.client.enabled=false")
@AutoConfigureMockMvc
class OrderServiceTest {

    static final HttpServer stubA = stub("catalog-A");
    static final HttpServer stubB = stub("catalog-B");
    static final AtomicInteger stockOf2 = new AtomicInteger(0);

    @DynamicPropertySource
    static void catalogInstances(DynamicPropertyRegistry r) {
        r.add("spring.cloud.discovery.client.simple.instances.catalog-service[0].uri",
                () -> "http://localhost:" + stubA.getAddress().getPort());
        r.add("spring.cloud.discovery.client.simple.instances.catalog-service[1].uri",
                () -> "http://localhost:" + stubB.getAddress().getPort());
    }

    @AfterAll
    static void stop() {
        stubA.stop(0);
        stubB.stop(0);
    }

    @Autowired MockMvc mvc;

    @Test
    void ordersAreSpreadOverBothCatalogInstances() throws Exception {
        List<String> instances = new ArrayList<>();
        for (int i = 0; i < 4; i++) {
            String body = mvc.perform(post("/orders").contentType(MediaType.APPLICATION_JSON)
                            .content("{\"bookId\":1,\"quantity\":2}"))
                    .andExpect(status().isCreated())
                    .andExpect(jsonPath("$.total").value(500.00))
                    .andExpect(jsonPath("$.status").value("CONFIRMED"))
                    .andReturn().getResponse().getContentAsString();
            instances.add(body.replaceAll(".*\"catalogInstance\":\"([^\"]+)\".*", "$1"));
        }
        System.out.println("catalog instance per order: " + instances);
        assertThat(instances).containsOnly("catalog-A", "catalog-B");
        for (int i = 1; i < instances.size(); i++) {
            assertThat(instances.get(i)).isNotEqualTo(instances.get(i - 1));   // round robin
        }
    }

    @Test
    void catalogErrorsArePassedOnWithTheirMeaning() throws Exception {
        mvc.perform(post("/orders").contentType(MediaType.APPLICATION_JSON).content("{\"bookId\":2,\"quantity\":1}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.detail").value("Only 0 left of 'The Blue Umbrella'"));
        mvc.perform(post("/orders").contentType(MediaType.APPLICATION_JSON).content("{\"bookId\":99,\"quantity\":1}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.detail").value("Book 99 not found"));
    }

    private static HttpServer stub(String name) {
        try {
            HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            s.createContext("/books/", ex -> {
                String path = ex.getRequestURI().getPath();
                if (path.startsWith("/books/1")) {
                    reply(ex, 200, "application/json",
                            "{\"id\":1,\"title\":\"Malgudi Days\",\"price\":250.00,\"stock\":8,\"servedBy\":\"" + name + "\"}");
                } else if (path.startsWith("/books/2/reserve")) {
                    reply(ex, 409, "application/problem+json",
                            "{\"status\":409,\"detail\":\"Only " + stockOf2.get() + " left of 'The Blue Umbrella'\"}");
                } else {
                    reply(ex, 404, "application/problem+json", "{\"status\":404,\"detail\":\"Book 99 not found\"}");
                }
            });
            s.start();
            return s;
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    private static void reply(HttpExchange ex, int status, String type, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        ex.getResponseHeaders().add("Content-Type", type);
        ex.sendResponseHeaders(status, bytes.length);
        ex.getResponseBody().write(bytes);
        ex.close();
    }
}
```

```text
catalog instance per order: [catalog-B, catalog-A, catalog-B, catalog-A]
```

The gateway test checks routing and prefix stripping against two echo servers:

```java
package com.example.gateway;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.client.RestClient;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "eureka.client.enabled=false")
class GatewayRoutingTest {

    static final List<String> received = new CopyOnWriteArrayList<>();
    static final HttpServer catalog = echo("catalog");
    static final HttpServer orders = echo("orders");

    @DynamicPropertySource
    static void services(DynamicPropertyRegistry r) {
        r.add("spring.cloud.discovery.client.simple.instances.catalog-service[0].uri",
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

    @Test
    void pathsAreRoutedToTheRightServiceWithThePrefixRemoved() {
        RestClient client = RestClient.builder().baseUrl("http://localhost:" + port)
                .defaultStatusHandler(s -> true, (req, res) -> { }).build();

        ResponseEntity<String> book = client.get().uri("/api/catalog/books/1").retrieve().toEntity(String.class);
        ResponseEntity<String> order = client.get().uri("/api/orders/7").retrieve().toEntity(String.class);
        ResponseEntity<String> unknown = client.get().uri("/api/payments/1").retrieve().toEntity(String.class);

        System.out.println("downstream saw: " + received);
        System.out.println("/api/catalog/books/1 -> " + book.getStatusCode() + " " + book.getBody()
                + " X-Served-Via=" + book.getHeaders().getFirst("X-Served-Via"));
        System.out.println("/api/payments/1 -> " + unknown.getStatusCode());

        assertThat(book.getBody()).isEqualTo("catalog got GET /books/1");
        assertThat(order.getBody()).isEqualTo("orders got GET /orders/7");
        assertThat(book.getHeaders().getFirst("X-Served-Via")).isEqualTo("api-gateway");
        assertThat(unknown.getStatusCode().value()).isEqualTo(404);
    }

    private static HttpServer echo(String name) {
        try {
            HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            s.createContext("/", ex -> {
                String text = name + " got " + ex.getRequestMethod() + " " + ex.getRequestURI().getPath();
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
}
```

```text
downstream saw: [catalog got GET /books/1, orders got GET /orders/7]
/api/catalog/books/1 -> 200 OK catalog got GET /books/1 X-Served-Via=api-gateway
/api/payments/1 -> 404 NOT_FOUND
```

**Contract testing** (Spring Cloud Contract, Pact) goes one step further: the catalog team publishes what its API promises, and the order team's tests check against that, so a breaking change fails a build instead of production.

## 16. Common Mistakes

| Mistake | Symptom | Fix |
|---|---|---|
| Splitting too early | Many services, same team, every change touches all of them | Modular monolith first |
| Sharing a database between services | Hidden coupling, changes break other services | Each service owns its data |
| State inside one copy (in-memory DB, local cache, files) | Copies disagree; overselling | Stateless services, shared stores |
| Spring Cloud version not matching Boot | Startup failure | Use the release train for your Boot version |
| No timeouts on remote calls | Threads stuck waiting | `spring.http.clients.connect-timeout/read-timeout` |
| `@Transactional` around remote calls | Connections held during HTTP calls; false sense of rollback | Local transactions + compensation |
| Hard-coded host names | Breaks when instances move | Service names with `@LoadBalanced` / `lb://` |
| Defining a plain `RestClient.Builder` and expecting `@LoadBalanced` | `UnknownHostException: catalog-service` | Put `@LoadBalanced` on the builder you use |
| Old gateway property names (`spring.cloud.gateway.mvc`) | Routes silently missing | `spring.cloud.gateway.server.webmvc` |
| Clients calling services directly | Every client knows every service | Everything through the gateway |
| Passing remote errors through blindly | Internal details leak, wrong status codes | Map errors deliberately |
| Long call chains | Slow, fragile | Events, data duplication, fewer hops |

## 17. Terms Explained

| Term | Meaning |
|---|---|
| Monolith / modular monolith | One deployable app / one app with strict internal module boundaries |
| Microservice | Small, independently deployable service owning its data |
| Bounded context | Part of the business where terms have one meaning (DDD) |
| Service registry / discovery | Live list of instances; finding services by name |
| Eureka | Netflix's service registry, integrated by Spring Cloud |
| Heartbeat / lease / eviction | "Still alive" signal / how long it counts / removing silent instances |
| Self-preservation | Eureka stops evicting when many heartbeats are missing at once |
| Client-side load balancing | The caller picks an instance itself |
| Spring Cloud LoadBalancer | Spring's client-side load balancer (round robin by default) |
| `@LoadBalanced` | Makes a `RestClient.Builder` resolve service names |
| HTTP interface (`@HttpExchange`) | A Java interface Spring turns into an HTTP client |
| API gateway | Single entry point that routes and applies cross-cutting rules |
| Predicate / filter (gateway) | Route matching rule / request-response transformation |
| Release train / BOM | Matched set of versions imported as one dependency |
| Stateless service | Keeps no client-specific state between requests in its own memory |
| Contract testing | Verifying services against an agreed API description |

## 18. Weekly Build - Bookstore in Pieces

**Requirements:**
1. A multi-module Maven project with the Spring Cloud 2026.0.x BOM.
2. `discovery-server` (Eureka), `catalog-service`, `order-service`, `api-gateway`.
3. The catalog exposes get, reserve (with row lock) and release; responses show which instance answered.
4. The order service calls the catalog through an `@HttpExchange` interface on a `@LoadBalanced` builder, with timeouts, and releases stock if saving the order fails.
5. Remote errors mapped: 404 and 409 passed on, unreachable → 503.
6. Gateway routes for `/api/catalog/**` and `/api/orders/**` with `StripPrefix` and a response header.
7. Tests per service with the simple discovery client and stub servers.
8. Run everything with two catalog copies. Reproduce the overselling bug with in-memory databases, then fix it.
9. Kill a catalog copy with `kill -9` and record how long requests fail. Keep the numbers for week 8.

**Checklist:**
- [ ] Every client request goes through port 8080
- [ ] Load balancing visible in `servedBy`
- [ ] No service reads another service's database
- [ ] You can explain each step of the failure timeline

## 19. Interview Questions

1. **When would you choose microservices over a monolith?** Independent teams, deployment or scaling needs that a modular monolith can't meet; otherwise start with a monolith.
2. **What is service discovery and why is it needed?** A live registry of instances so callers use names instead of addresses that change.
3. **Client-side vs server-side load balancing?** The caller picks an instance from the registry vs a separate load balancer in the middle.
4. **What does `@LoadBalanced` do?** Adds an interceptor that resolves a service name to an instance before each request.
5. **What does an API gateway do?** Single entry point: routing, authentication, rate limiting, CORS, request ids, aggregation.
6. **Why should each service own its database?** Loose coupling: services can change schemas and deploy independently.
7. **How do you handle a transaction across services?** You can't with a normal transaction; use sagas with compensations, outbox and idempotency.
8. **Why must service instances be stateless?** Any copy can serve any request; state in one copy makes copies disagree (the overselling bug).
9. **What happens when an instance crashes without deregistering?** It stays in registries and caches until evicted and refreshed; callers see errors meanwhile, which retries and circuit breakers mitigate.
10. **`@HttpExchange` vs OpenFeign?** Both are declarative clients; HTTP interfaces are built into Spring Framework, while OpenFeign is in maintenance mode.

## 20. Cheat Sheet

```text
BOM          spring-cloud-dependencies 2026.0.x  (Boot 4.2)  import in dependencyManagement
REGISTRY     spring-cloud-starter-netflix-eureka-server + @EnableEurekaServer, :8761
             eureka.client.register-with-eureka=false, fetch-registry=false
CLIENTS      spring-cloud-starter-netflix-eureka-client; eureka.client.service-url.defaultZone
             name = spring.application.name   tests: eureka.client.enabled=false
             spring.cloud.discovery.client.simple.instances.<name>[0].uri=http://...
HTTP CLIENT  @HttpExchange("/books") interface { @GetExchange("/{id}") Book get(@PathVariable Long id); }
             @Bean @LoadBalanced RestClient.Builder b(RestClientBuilderConfigurer c) { return c.configure(RestClient.builder()); }
             HttpServiceProxyFactory.builderFor(RestClientAdapter.create(b.baseUrl("http://name").build())).build().createClient(X.class)
TIMEOUTS     spring.http.clients.connect-timeout=1s  read-timeout=3s
GATEWAY      spring-cloud-starter-gateway-server-webmvc
             spring.cloud.gateway.server.webmvc.routes: id, uri: lb://name, predicates: Path=/api/x/**,
             filters: StripPrefix=2, AddResponseHeader=K, V
LB           round robin; spring.cloud.loadbalancer.cache.ttl (35s default)
RULES        own your data · stateless copies · timeouts everywhere · map remote errors · no tx over HTTP
```
