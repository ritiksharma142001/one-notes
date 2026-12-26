---
mdx:
  format: md
---

# Week 11 - Reactive Spring: WebFlux and R2DBC

> **Goal of this week:** understand reactive programming well enough to use it, and to know when *not* to. Learn Reactor's `Mono` and `Flux`, build a non-blocking catalog with WebFlux and R2DBC, call other services with `WebClient`, stream live updates with Server-Sent Events, and test it all with `StepVerifier` and `WebTestClient`.
>
> **Prerequisites:** [Week 4](04_Week_4_Async_Executors_and_Scheduling.md) (threads, virtual threads). Weeks 9-10 are not needed. This is a new, small project.
>
> Previous: [Week 10 - Kubernetes](10_Week_10_Kubernetes.md) · Next: [Week 12 - Testcontainers, CI/CD and Capstone](12_Week_12_Testcontainers_CI_CD_and_Capstone.md)

## Table of Contents
1. [Why Reactive](#1-why-reactive)
2. [Mono and Flux](#2-mono-and-flux)
3. [Operators You'll Use Daily](#3-operators-youll-use-daily)
4. [Errors, Empty Results and Backpressure](#4-errors-empty-results-and-backpressure)
5. [Testing Reactor Code with StepVerifier](#5-testing-reactor-code-with-stepverifier)
6. [The Project](#6-the-project)
7. [R2DBC - A Reactive Database](#7-r2dbc---a-reactive-database)
8. [WebFlux Controllers](#8-webflux-controllers)
9. [WebClient - Calling Other Services](#9-webclient---calling-other-services)
10. [Server-Sent Events](#10-server-sent-events)
11. [Never Block the Event Loop - Measured](#11-never-block-the-event-loop---measured)
12. [Testing WebFlux](#12-testing-webflux)
13. [Reactive or Virtual Threads?](#13-reactive-or-virtual-threads)
14. [Common Mistakes](#14-common-mistakes)
15. [Terms Explained](#15-terms-explained)
16. [Weekly Build - A Live Catalog](#16-weekly-build---a-live-catalog)
17. [Interview Questions](#17-interview-questions)
18. [Cheat Sheet](#18-cheat-sheet)

---

## 1. Why Reactive

In Spring MVC, each request gets a thread, and that thread **waits** whenever the code waits: for the database, for another service. With 200 threads, the 201st simultaneous request queues, even if all 200 are just waiting.

**Reactive** code doesn't wait on a thread. It says "when the answer arrives, do this", and the thread moves on to other work. A few threads (one per CPU core) can serve thousands of slow requests.

| | Spring MVC (blocking) | Spring WebFlux (reactive) |
|---|---|---|
| Server | Tomcat, a thread per request | Netty, a few event-loop threads |
| Return types | `Book`, `List<Book>` | `Mono<Book>`, `Flux<Book>` |
| Database | JDBC / JPA | R2DBC (or reactive MongoDB, Redis, Cassandra) |
| HTTP client | `RestClient` | `WebClient` |
| Good at | Most applications; simple code | Many slow I/O operations at once, streaming |
| Cost | Threads while waiting | Harder code, harder debugging, everything must be non-blocking |

Since Java 21, **virtual threads** (week 4) give blocking code much of the same scalability. Section 13 compares them; the honest answer for most new services is "virtual threads". Reactive still shines for **streaming** (SSE, WebSockets, Kafka streams) and for composing many concurrent calls, and you will meet it in existing code and in Spring Cloud Gateway's reactive version.

## 2. Mono and Flux

Reactor's two types, both **publishers** of values over time:

| Type | Emits | Like |
|---|---|---|
| `Mono<T>` | 0 or 1 value, then completes (or an error) | `Optional<T>`, but asynchronous |
| `Flux<T>` | 0 to N values, then completes (or an error) | `Stream<T>` / `List<T>`, but asynchronous and possibly endless |

The most important rule: **nothing happens until someone subscribes.** A `Mono` is a *description* of work. In a WebFlux app, the framework subscribes to what your controller returns.

```java
AtomicInteger calls = new AtomicInteger();
Mono<Integer> mono = Mono.fromCallable(calls::incrementAndGet);   // nothing runs yet
// subscribe twice -> runs twice
```

```text
calls before subscribing: 0, after two subscriptions: 2
```

**Cold vs hot.** Most publishers are *cold*: each subscriber gets the whole sequence from the start (like a recorded video). A *hot* publisher broadcasts live (like TV): late subscribers miss what came before.

```text
hot stream: early subscriber [1, 2], late subscriber [2]
```

## 3. Operators You'll Use Daily

| Operator | Does | Example |
|---|---|---|
| `map` | Transforms each value (synchronously) | `book -> book.title()` |
| `filter` | Keeps matching values | `book -> book.stock() < 3` |
| `flatMap` | Each value starts another async operation; results merge **as they complete** | for each order, look up its book |
| `concatMap` | Like `flatMap` but one at a time, **in order** | when order matters |
| `zip` | Waits for several, combines them | book + discount |
| `switchIfEmpty` | An alternative if nothing was emitted | empty → 404 |
| `collectList` | `Flux<T>` → `Mono<List<T>>` | |
| `timeout`, `retryWhen` | Give up / try again | calls to other services |
| `doOnNext`, `doOnError` | Side effects (logging) without changing values | |

`flatMap` vs `concatMap`, measured (three lookups taking 300, 100 and 200 ms):

```text
flatMap:   [took 100, took 200, took 300]     <- all at once, fastest first; ~300 ms in total
concatMap: [took 300, took 100, took 200]     <- one after another, original order; ~600 ms
```

`zip` runs both at once:

```text
two 300 ms calls with zip took 306 ms
```

The mental switch: **`map` when the function returns a value, `flatMap` when it returns a `Mono`/`Flux`.** Using `map` with a function that returns a `Mono` gives you a `Mono<Mono<T>>` whose inner work never runs.

## 4. Errors, Empty Results and Backpressure

Errors are **signals** that travel down the chain, just like values. You handle them with operators, not try/catch:

```java
failing.onErrorReturn("fallback")                        // a fixed value
failing.onErrorResume(e -> Mono.just("from cache"))      // another publisher
Mono.empty().switchIfEmpty(Mono.just("default"))        // "no value" isn't an error, handle it separately
```

A `Mono` that completes without a value is **empty**. That's how `findById` says "not found", so `switchIfEmpty(Mono.error(...))` is how you turn it into a 404.

**Backpressure**: the subscriber tells the publisher how many values it can take (`request(n)`), so a fast producer can't flood a slow consumer:

```text
demand signalled to the source: [2, 3]     <- the subscriber asked for 2, then 3, and got exactly that
```

Operators like `limitRate`, `onBackpressureBuffer` and `onBackpressureDrop` control what happens when demand runs short.

## 5. Testing Reactor Code with StepVerifier

`StepVerifier` (from `reactor-test`) subscribes and checks each signal in order:

```java
package com.example.reactive;

import org.junit.jupiter.api.Test;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.core.publisher.Sinks;
import reactor.test.StepVerifier;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;

/** Reactor on its own, no Spring. StepVerifier subscribes and checks each signal in order. */
class ReactorBasicsTest {

    @Test
    void nothingHappensUntilSomeoneSubscribes() {
        AtomicInteger calls = new AtomicInteger();
        Mono<Integer> mono = Mono.fromCallable(calls::incrementAndGet);   // only a description of work

        assertThat(calls.get()).isZero();
        StepVerifier.create(mono).expectNext(1).verifyComplete();
        StepVerifier.create(mono).expectNext(2).verifyComplete();          // each subscription runs it again
        System.out.println("calls before subscribing: 0, after two subscriptions: " + calls.get());
    }

    @Test
    void mapFilterAndFlatMap() {
        Flux<String> titles = Flux.just("Malgudi Days", "Wings of Fire", "The Blue Umbrella")
                .filter(t -> t.length() > 12)
                .map(String::toUpperCase);
        StepVerifier.create(titles).expectNext("WINGS OF FIRE", "THE BLUE UMBRELLA").verifyComplete();

        // flatMap: each value starts another async operation; results arrive in completion order
        Flux<String> lookups = Flux.just(300, 100, 200)
                .flatMap(ms -> Mono.delay(Duration.ofMillis(ms)).thenReturn("took " + ms));
        // concatMap: one at a time, original order
        Flux<String> ordered = Flux.just(300, 100, 200)
                .concatMap(ms -> Mono.delay(Duration.ofMillis(ms)).thenReturn("took " + ms));

        List<String> flat = lookups.collectList().block();
        List<String> concat = ordered.collectList().block();
        System.out.println("flatMap:   " + flat);
        System.out.println("concatMap: " + concat);
        assertThat(flat).containsExactly("took 100", "took 200", "took 300");
        assertThat(concat).containsExactly("took 300", "took 100", "took 200");
    }

    @Test
    void zipWaitsForBoth() {
        long start = System.nanoTime();
        Mono<String> both = Mono.zip(
                        Mono.delay(Duration.ofMillis(300)).thenReturn("book"),
                        Mono.delay(Duration.ofMillis(300)).thenReturn("discount"))
                .map(t -> t.getT1() + "+" + t.getT2());
        StepVerifier.create(both).expectNext("book+discount").verifyComplete();
        long ms = (System.nanoTime() - start) / 1_000_000;
        System.out.println("two 300 ms calls with zip took " + ms + " ms");
        assertThat(ms).isLessThan(550);
    }

    @Test
    void errorsAreSignalsToo() {
        Mono<String> failing = Mono.error(new IllegalStateException("pricing down"));

        StepVerifier.create(failing).expectErrorMessage("pricing down").verify();
        StepVerifier.create(failing.onErrorReturn("fallback")).expectNext("fallback").verifyComplete();
        StepVerifier.create(failing.onErrorResume(e -> Mono.just("from cache")))
                .expectNext("from cache").verifyComplete();
        StepVerifier.create(Mono.empty().switchIfEmpty(Mono.just("default")))
                .expectNext("default").verifyComplete();
    }

    @Test
    void virtualTimeSkipsTheWaiting() {
        long start = System.nanoTime();
        StepVerifier.withVirtualTime(() -> Flux.interval(Duration.ofHours(1)).take(3))
                .expectSubscription()
                .thenAwait(Duration.ofHours(3))
                .expectNext(0L, 1L, 2L)
                .verifyComplete();
        System.out.println("3 hours of intervals verified in " + (System.nanoTime() - start) / 1_000_000 + " ms");
    }

    @Test
    void coldVersusHot() {
        Flux<Integer> cold = Flux.range(1, 3);                    // every subscriber gets everything from the start
        List<Integer> a = new ArrayList<>(), b = new ArrayList<>();
        cold.subscribe(a::add);
        cold.subscribe(b::add);
        assertThat(a).isEqualTo(b).containsExactly(1, 2, 3);

        Sinks.Many<Integer> sink = Sinks.many().multicast().directBestEffort();   // hot: live values only
        List<Integer> early = new ArrayList<>(), late = new ArrayList<>();
        sink.asFlux().subscribe(early::add);
        sink.tryEmitNext(1);
        sink.asFlux().subscribe(late::add);
        sink.tryEmitNext(2);
        System.out.println("hot stream: early subscriber " + early + ", late subscriber " + late);
        assertThat(early).containsExactly(1, 2);
        assertThat(late).containsExactly(2);
    }

    @Test
    void backpressureLetsTheSubscriberSetThePace() {
        List<Long> requests = new ArrayList<>();
        Flux<Integer> source = Flux.range(1, 100).doOnRequest(requests::add);

        StepVerifier.create(source, 0)          // request nothing at first
                .thenRequest(2).expectNext(1, 2)
                .thenRequest(3).expectNext(3, 4, 5)
                .thenCancel()
                .verify();
        System.out.println("demand signalled to the source: " + requests);
        assertThat(requests).containsExactly(2L, 3L);
    }
}
```

**Virtual time** replaces the clock, so a test of "every hour" doesn't take hours:

```text
3 hours of intervals verified in 16 ms
```

## 6. The Project

A small reactive catalog. New project from start.spring.io with **Spring Reactive Web**, **Spring Data R2DBC**, **H2**, **Validation** and **Actuator**:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
         xsi:schemaLocation="http://maven.apache.org/POM/4.0.0 https://maven.apache.org/xsd/maven-4.0.0.xsd">
    <modelVersion>4.0.0</modelVersion>
    <parent>
        <groupId>org.springframework.boot</groupId>
        <artifactId>spring-boot-starter-parent</artifactId>
        <version>4.2.1</version>
        <relativePath/>
    </parent>
    <groupId>com.example</groupId>
    <artifactId>reactive-catalog</artifactId>
    <version>0.0.1-SNAPSHOT</version>
    <properties>
        <java.version>21</java.version>
    </properties>
    <dependencies>
        <dependency>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-starter-webflux</artifactId>   <!-- Netty + Reactor + WebClient -->
        </dependency>
        <dependency>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-starter-webclient</artifactId>  <!-- Boot 4: WebClient.Builder is a separate starter -->
        </dependency>
        <dependency>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-starter-data-r2dbc</artifactId>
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
            <groupId>io.r2dbc</groupId>
            <artifactId>r2dbc-h2</artifactId>                       <!-- reactive driver; r2dbc-postgresql / r2dbc-mysql in production -->
            <scope>runtime</scope>
        </dependency>

        <dependency>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-starter-webflux-test</artifactId>  <!-- WebTestClient -->
            <scope>test</scope>
        </dependency>
        <dependency>
            <groupId>org.springframework.boot</groupId>
            <artifactId>spring-boot-starter-data-r2dbc-test</artifactId>
            <scope>test</scope>
        </dependency>
        <dependency>
            <groupId>io.projectreactor</groupId>
            <artifactId>reactor-test</artifactId>                   <!-- StepVerifier -->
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

**A Boot 4 surprise found while building it:** the first start failed with

```text
Parameter 0 of constructor in com.example.reactive.PricingClient required a bean of type
'org.springframework.web.reactive.function.client.WebClient$Builder' that could not be found.
```

The `WebClient` class is in the WebFlux starter, but the auto-configured `WebClient.Builder` is in **`spring-boot-starter-webclient`**, now a separate starter.

```yaml
spring:
  application:
    name: reactive-catalog
  r2dbc:
    url: r2dbc:h2:mem:///catalog;DB_CLOSE_DELAY=-1   # reactive driver URL: r2dbc:, not jdbc:
  sql:
    init:
      mode: always              # run schema.sql and data.sql at startup (works with R2DBC too)

server:
  port: ${PORT:8085}

pricing:
  url: ${PRICING_URL:http://localhost:8099}   # an external discount service (stubbed in tests)
  timeout: 500ms
```

## 7. R2DBC - A Reactive Database

JDBC is blocking by design: every call holds a thread until the database answers. **R2DBC** is a non-blocking driver API; Spring Data R2DBC builds repositories on it.

```sql
CREATE TABLE IF NOT EXISTS book (
    id      BIGINT AUTO_INCREMENT PRIMARY KEY,
    title   VARCHAR(200)  NOT NULL,
    author  VARCHAR(200)  NOT NULL,
    price   DECIMAL(10,2) NOT NULL,
    stock   INT           NOT NULL,
    version BIGINT        NOT NULL DEFAULT 0
);
```

```java
package com.example.reactive;

import jakarta.validation.constraints.*;
import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.Version;
import org.springframework.data.relational.core.mapping.Table;

import java.math.BigDecimal;

/**
 * R2DBC maps plain objects (records work) to tables. No lazy loading, no relationships: one table, one type.
 * No explicit name: Spring Data derives "BOOK" and quotes it. An explicit @Table("book") is quoted exactly as
 * written, and H2 stores the unquoted names in schema.sql in upper case, so "book" would not be found.
 */
@Table
public record Book(
        @Id Long id,
        @NotBlank String title,
        @NotBlank String author,
        @NotNull @Positive BigDecimal price,
        @PositiveOrZero int stock,
        @Version Long version) {

    Book withStock(int newStock) {
        return new Book(id, title, author, price, newStock, version);
    }
}
```

```java
package com.example.reactive;

import org.springframework.data.r2dbc.repository.Modifying;
import org.springframework.data.r2dbc.repository.Query;
import org.springframework.data.repository.reactive.ReactiveCrudRepository;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** Like a JPA repository, but every method returns Mono (0..1) or Flux (0..N) instead of values. */
public interface BookRepository extends ReactiveCrudRepository<Book, Long> {

    Flux<Book> findByStockLessThanOrderByStock(int below);

    /** One atomic statement: takes the copies only if enough are left. Returns the rows changed (0 or 1). */
    @Modifying
    @Query("UPDATE book SET stock = stock - :qty, version = version + 1 WHERE id = :id AND stock >= :qty")
    Mono<Integer> take(long id, int qty);
}
```

R2DBC is **not JPA**:

| JPA / Hibernate | Spring Data R2DBC |
|---|---|
| `@Entity`, relationships (`@OneToMany`, …), lazy loading | `@Table`, one table per type, no relationships |
| Persistence context, dirty checking, automatic updates | You call `save()` explicitly |
| Generates tables (`ddl-auto`) | You write `schema.sql`, or use Flyway/Liquibase |
| JPQL | SQL in `@Query`, derived queries, `R2dbcEntityTemplate`, `DatabaseClient` |

**A naming trap found here.** With `@Table("book")`, every query failed:

```text
Table "book" not found (candidates are: "BOOK")
```

Spring Data quotes identifiers. A name you write is quoted **exactly as written** (`"book"`); names it derives are upper-cased for H2 (`"BOOK"`, `"TITLE"`). The `schema.sql` names are unquoted, so H2 stored them as `BOOK`. The fix was plain `@Table` without a name. On PostgreSQL, which lower-cases unquoted names, it's the other way round. Know your database's rules.

**Selling safely:** the `take` query does the check and the update in one statement (`... WHERE stock >= :qty`), like week 2's atomic update. `@Transactional` works on reactive methods. Here it is in the service:

```java
package com.example.reactive;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import reactor.core.publisher.Mono;

@Service
public class BookService {

    private final BookRepository books;
    private final StockEvents events;

    BookService(BookRepository books, StockEvents events) {
        this.books = books;
        this.events = events;
    }

    public Mono<Book> get(long id) {
        return books.findById(id)
                .switchIfEmpty(Mono.error(() -> new BookNotFoundException(id)));   // empty Mono -> 404
    }

    /** @Transactional works on methods returning Mono/Flux (a reactive transaction manager is configured for R2DBC). */
    @Transactional
    public Mono<Book> sell(long id, int qty) {
        return books.take(id, qty)
                .flatMap(changed -> changed == 1
                        ? get(id)
                        : get(id).flatMap(book -> Mono.error(new OutOfStockException(book, qty))))
                .doOnNext(book -> events.publish(new StockChanged(book.id(), book.title(), book.stock())));
    }
}
```

Verified with 20 simultaneous sales of a book with 5 copies:

```text
20 parallel sales of 5 copies: 5 sold, 15 refused (409), stock left 0
```

## 8. WebFlux Controllers

The annotations are the same as Spring MVC:

```java
package com.example.reactive;

import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.codec.ServerSentEvent;
import org.springframework.web.bind.annotation.*;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** Same annotations as Spring MVC. The difference: methods return Mono/Flux, and must never block. */
@RestController
@RequestMapping("/books")
public class BookController {

    private final BookRepository books;
    private final BookService service;
    private final PricingClient pricing;
    private final StockEvents events;

    BookController(BookRepository books, BookService service, PricingClient pricing, StockEvents events) {
        this.books = books;
        this.service = service;
        this.pricing = pricing;
        this.events = events;
    }

    @GetMapping
    Flux<Book> all() {
        return books.findAll();
    }

    @GetMapping("/{id}")
    Mono<Book> one(@PathVariable long id) {
        return service.get(id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    Mono<Book> create(@Valid @RequestBody Book book) {
        return books.save(new Book(null, book.title(), book.author(), book.price(), book.stock(), null));
    }

    @PostMapping("/{id}/sell")
    Mono<Book> sell(@PathVariable long id, @RequestParam(defaultValue = "1") int qty) {
        return service.sell(id, qty);
    }

    /** The book and its discount are fetched at the same time, then combined. */
    @GetMapping("/{id}/offer")
    Mono<Offer> offer(@PathVariable long id) {
        return Mono.zip(service.get(id), pricing.discountFor(id))
                .map(t -> Offer.of(t.getT1(), t.getT2()));
    }

    /** Server-Sent Events: the response stays open and each stock change is written as it happens. */
    @GetMapping(value = "/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    Flux<ServerSentEvent<StockChanged>> events() {
        return events.stream()
                .map(e -> ServerSentEvent.builder(e).event("stock").id(String.valueOf(e.bookId())).build());
    }

    @ExceptionHandler(OutOfStockException.class)
    ProblemDetail outOfStock(OutOfStockException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, e.getMessage());
    }
}
```

- Return `Mono`/`Flux`; WebFlux subscribes and writes the result.
- `@Valid`, `@ExceptionHandler`, `ProblemDetail`, `@ResponseStatus` all work as in MVC.
- **`offer`** fetches the book and the discount **at the same time** with `zip`.

The other style is **functional endpoints**: routes as code, handlers as functions. Useful for small services or when routes are built dynamically:

```java
package com.example.reactive;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.reactive.function.server.RouterFunction;
import org.springframework.web.reactive.function.server.ServerResponse;

import static org.springframework.web.reactive.function.server.RouterFunctions.route;

/** The other WebFlux style: functional endpoints. Routes are plain code; handlers take a request, return a response. */
@Configuration
class LowStockRoutes {

    @Bean
    RouterFunction<ServerResponse> lowStock(BookRepository books) {
        return route()
                .GET("/reports/low-stock", request -> {
                    int below = request.queryParam("below").map(Integer::parseInt).orElse(5);
                    return ServerResponse.ok().body(books.findByStockLessThanOrderByStock(below), Book.class);
                })
                .build();
    }
}
```

## 9. WebClient - Calling Other Services

```java
package com.example.reactive;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.reactive.function.client.WebClientResponseException;
import reactor.core.publisher.Mono;
import reactor.util.retry.Retry;

import java.time.Duration;

/** Calls the discount service without blocking a thread while waiting for the answer. */
@Component
public class PricingClient {

    private static final Logger log = LoggerFactory.getLogger(PricingClient.class);

    private final WebClient web;
    private final Duration timeout;

    PricingClient(WebClient.Builder builder,
                  @Value("${pricing.url}") String url,
                  @Value("${pricing.timeout}") Duration timeout) {
        this.web = builder.baseUrl(url).build();
        this.timeout = timeout;
    }

    public Mono<Discount> discountFor(long bookId) {
        return web.get().uri("/discounts/{id}", bookId)
                .retrieve()
                .bodyToMono(Discount.class)
                .timeout(timeout)                                    // per attempt
                .retryWhen(Retry.backoff(2, Duration.ofMillis(100))  // 2 retries, 100 ms then ~200 ms (+ jitter)
                        .filter(PricingClient::worthRetrying))
                .doOnError(e -> log.warn("No discount for book {}: {}", bookId, e.toString()))
                .onErrorReturn(Discount.NONE);                       // a missing discount must not break the page
    }

    private static boolean worthRetrying(Throwable e) {
        return !(e instanceof WebClientResponseException r && r.getStatusCode().is4xxClientError());
    }
}
```

This combines week 8's patterns in a few operators: timeout per attempt, retry with exponential backoff (with jitter by default) that skips 4xx, and a fallback. Tested against a stub server:

```text
calls to pricing: 3 (503, 503, 200)                    <- two retries, then success
404: 1 call, fallback                                   <- client errors aren't retried
slow pricing: fallback after 1840 ms and 3 attempts    <- 3 x 500 ms timeouts + backoff
```

Order matters: `timeout` **before** `retryWhen` limits each attempt; after it, it would limit the total. For a circuit breaker, Resilience4j has Reactor operators (`CircuitBreakerOperator`), or use `@CircuitBreaker` on methods returning `Mono`.

`WebClient` also works in blocking applications (`.block()`), but in Spring MVC apps `RestClient` is simpler.

## 10. Server-Sent Events

**SSE** keeps an HTTP response open and writes events as they happen. Browsers support it natively (`new EventSource("/books/events")`). It is one-way, server to client; for two-way communication use WebSockets.

The stream comes from a **Sink**, a way to push values into a hot `Flux`:

```java
package com.example.reactive;

import org.springframework.stereotype.Component;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Sinks;

/**
 * A hot stream of stock changes. A Sink is a way to push values into a Flux by hand.
 * multicast: every current subscriber gets every value; values sent while nobody listens are dropped.
 */
@Component
public class StockEvents {

    private final Sinks.Many<StockChanged> sink = Sinks.many().multicast().directBestEffort();

    void publish(StockChanged event) {
        sink.tryEmitNext(event);   // never blocks; a slow subscriber misses values instead of slowing sellers
    }

    public Flux<StockChanged> stream() {
        return sink.asFlux();
    }
}
```

With the app running, one terminal listens with `curl -N localhost:8085/books/events` while another sells copies of The Blue Umbrella (2 in stock) three times:

```text
id:3
event:stock
data: {"bookId":3,"title":"The Blue Umbrella","stockLeft":1}

id:3
event:stock
data: {"bookId":3,"title":"The Blue Umbrella","stockLeft":0}
```

The third sale returned `409 "Only 0 left of 'The Blue Umbrella', wanted 1"` and produced no event.

This sink is in memory, so with several instances each one only streams its own sales. Across instances you'd feed the sink from Kafka (week 5) or Redis pub/sub.

## 11. Never Block the Event Loop - Measured

Netty uses **one event-loop thread per CPU core**. The test machine has 8 cores, and the running app had exactly 8 `reactor-http-epoll` threads. If code on those threads blocks, every request waiting behind it waits too.

Two endpoints, both taking 200 ms:

```java
package com.example.reactive;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;

import java.time.Duration;

/** Two endpoints that both take 200 ms: one waits without a thread, one blocks the event loop (never do this). */
@RestController
class DemoController {

    @GetMapping("/demo/non-blocking")
    Mono<String> nonBlocking() {
        return Mono.delay(Duration.ofMillis(200)).map(x -> "done");      // a timer, no thread is held
    }

    @GetMapping("/demo/blocking")
    String blocking() throws InterruptedException {
        Thread.sleep(200);                                                 // holds one of the few event-loop threads
        return "done";
    }
}
```

Measured with `curl --parallel`:

| Endpoint | 100 concurrent | 500 concurrent |
|---|---|---|
| `/demo/non-blocking` (`Mono.delay`) | 519 ms | 832 ms |
| `/demo/blocking` (`Thread.sleep`) | 2,920 ms | **13,141 ms** |

13.1 s is almost exactly 500 × 200 ms ÷ 8 threads = 12.5 s: the requests were served 8 at a time. Real blocking calls (JDBC, `RestClient`, file reads, `.block()`) cause the same thing.

**If you must call blocking code** from a reactive app:

```java
Mono.fromCallable(() -> legacyClient.lookup(id))     // the blocking call
    .subscribeOn(Schedulers.boundedElastic())        // run it on a thread pool meant for blocking
```

**And a newer option, verified:** with `spring.threads.virtual.enabled=true`, Spring Boot runs WebFlux controller methods that return plain values (not `Mono`/`Flux`) on **virtual threads**:

```text
virtual threads on, blocking x500:     856 ms
virtual threads on, non-blocking x500: 729 ms
```

That applies only to whole handler methods with non-reactive return types. Blocking *inside* a `Mono` chain still blocks the event loop. **BlockHound** (a Java agent from the Reactor team) detects blocking calls on non-blocking threads in tests.

## 12. Testing WebFlux

`WebTestClient` is the reactive counterpart of MockMvc. In Boot 4 it comes from `spring-boot-starter-webflux-test`, with `@AutoConfigureWebTestClient`:

```java
package com.example.reactive;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webtestclient.autoconfigure.AutoConfigureWebTestClient;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.MediaType;
import org.springframework.http.codec.ServerSentEvent;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.reactive.server.WebTestClient;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

import java.math.BigDecimal;
import java.time.Duration;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureWebTestClient
class BookApiTest {

    static final PricingStub pricing = new PricingStub(n -> PricingStub.ok(20));

    @DynamicPropertySource
    static void pricingUrl(DynamicPropertyRegistry registry) {
        registry.add("pricing.url", pricing::url);
    }

    @AfterAll
    static void stop() {
        pricing.close();
    }

    @Autowired WebTestClient web;
    @Autowired BookRepository books;

    @Test
    void listsAndFindsBooks() {
        web.get().uri("/books").exchange()
                .expectStatus().isOk()
                .expectBodyList(Book.class).value(list -> assertThat(list).hasSizeGreaterThanOrEqualTo(3));

        web.get().uri("/books/1").exchange()
                .expectStatus().isOk()
                .expectBody().jsonPath("$.title").isEqualTo("Malgudi Days");

        web.get().uri("/books/999").exchange().expectStatus().isNotFound();
    }

    @Test
    void validatesNewBooks() {
        web.post().uri("/books").contentType(MediaType.APPLICATION_JSON)
                .bodyValue(Map.of("title", "", "author", "Ruskin Bond", "price", -5, "stock", 1))
                .exchange()
                .expectStatus().isBadRequest();

        web.post().uri("/books").contentType(MediaType.APPLICATION_JSON)
                .bodyValue(Map.of("title", "Rusty Runs Away", "author", "Ruskin Bond", "price", 150, "stock", 4))
                .exchange()
                .expectStatus().isCreated()
                .expectBody().jsonPath("$.id").isNumber().jsonPath("$.version").isEqualTo(0);
    }

    @Test
    void offerCombinesBookAndDiscount() {
        web.get().uri("/books/2/offer").exchange()
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.book.title").isEqualTo("Wings of Fire")
                .jsonPath("$.discount.percent").isEqualTo(20)
                .jsonPath("$.finalPrice").isEqualTo(256.0);
    }

    @Test
    void concurrentSalesNeverOversell() {
        long id = books.save(new Book(null, "Limited Edition", "Anon", BigDecimal.TEN, 5, null)).block().id();
        WebClient client = WebClient.create("http://localhost:" + port());

        List<Integer> statuses = Flux.range(1, 20)
                .flatMap(i -> client.post().uri("/books/{id}/sell?qty=1", id)
                        .exchangeToMono(r -> r.releaseBody().thenReturn(r.statusCode().value())))
                .collectList().block();

        long sold = statuses.stream().filter(s -> s == 200).count();
        long refused = statuses.stream().filter(s -> s == 409).count();
        System.out.println("20 parallel sales of 5 copies: " + sold + " sold, " + refused + " refused (409), stock left "
                + books.findById(id).block().stock());
        assertThat(sold).isEqualTo(5);
        assertThat(refused).isEqualTo(15);
        assertThat(books.findById(id).block().stock()).isZero();

        web.post().uri("/books/{id}/sell?qty=1", id).exchange()
                .expectStatus().isEqualTo(409)
                .expectBody().jsonPath("$.detail").isEqualTo("Only 0 left of 'Limited Edition', wanted 1");
    }

    @Test
    void streamsStockChangesAsServerSentEvents() {
        WebClient client = WebClient.create("http://localhost:" + port());
        Flux<ServerSentEvent<StockChanged>> stream = client.get().uri("/books/events")
                .accept(MediaType.TEXT_EVENT_STREAM)
                .retrieve()
                .bodyToFlux(new ParameterizedTypeReference<>() {});

        StepVerifier.create(stream.take(2))
                .then(() -> Mono.delay(Duration.ofMillis(300))      // give the subscription time to connect
                        .then(client.post().uri("/books/1/sell?qty=1").retrieve().toBodilessEntity())
                        .then(client.post().uri("/books/1/sell?qty=2").retrieve().toBodilessEntity())
                        .subscribe())
                .assertNext(e -> {
                    System.out.println("SSE event=" + e.event() + " id=" + e.id() + " data=" + e.data());
                    assertThat(e.event()).isEqualTo("stock");
                    assertThat(e.data().title()).isEqualTo("Malgudi Days");
                })
                .assertNext(e -> System.out.println("SSE event=" + e.event() + " id=" + e.id() + " data=" + e.data()))
                .expectComplete()
                .verify(Duration.ofSeconds(5));
    }

    @Test
    void functionalRoute() {
        web.get().uri("/reports/low-stock?below=3").exchange()
                .expectStatus().isOk()
                .expectBody().jsonPath("$[0].title").isEqualTo("The Blue Umbrella");
    }

    @org.springframework.boot.test.web.server.LocalServerPort int port;

    int port() {
        return port;
    }
}
```

The SSE test subscribes to the stream, then sells twice:

```text
SSE event=stock id=1 data=StockChanged[bookId=1, title=Malgudi Days, stockLeft=9]
SSE event=stock id=1 data=StockChanged[bookId=1, title=Malgudi Days, stockLeft=7]
```

The pricing stub is a real HTTP server, built with Reactor Netty (already on the classpath) on a random port:

```java
package com.example.reactive;

import reactor.core.publisher.Mono;
import reactor.netty.DisposableServer;
import reactor.netty.http.server.HttpServer;

import java.time.Duration;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.IntFunction;

/** A tiny HTTP server playing the discount service. behaviour(n) decides how call number n is answered. */
class PricingStub implements AutoCloseable {

    record Reply(int status, String body, Duration delay) {}

    final AtomicInteger calls = new AtomicInteger();
    private final DisposableServer server;

    PricingStub(IntFunction<Reply> behaviour) {
        server = HttpServer.create().port(0)
                .route(routes -> routes.get("/discounts/{id}", (req, res) -> {
                    Reply r = behaviour.apply(calls.incrementAndGet());
                    return Mono.delay(r.delay()).then(res.status(r.status())
                            .header("Content-Type", "application/json")
                            .sendString(Mono.just(r.body())).then());
                }))
                .bindNow();
    }

    String url() {
        return "http://localhost:" + server.port();
    }

    static Reply ok(int percent) {
        return new Reply(200, "{\"percent\":" + percent + ",\"source\":\"pricing\"}", Duration.ZERO);
    }

    @Override
    public void close() {
        server.disposeNow();
    }
}
```

```java
package com.example.reactive;

import org.junit.jupiter.api.Test;
import org.springframework.web.reactive.function.client.WebClient;
import reactor.test.StepVerifier;

import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;

class PricingClientTest {

    private PricingClient client(PricingStub stub) {
        return new PricingClient(WebClient.builder(), stub.url(), Duration.ofMillis(500));
    }

    @Test
    void returnsTheDiscount() {
        try (var stub = new PricingStub(n -> PricingStub.ok(10))) {
            StepVerifier.create(client(stub).discountFor(1))
                    .expectNext(new Discount(10, "pricing")).verifyComplete();
        }
    }

    @Test
    void retriesServerErrorsThenSucceeds() {
        try (var stub = new PricingStub(n -> n < 3
                ? new PricingStub.Reply(503, "{}", Duration.ZERO) : PricingStub.ok(15))) {
            StepVerifier.create(client(stub).discountFor(1))
                    .expectNext(new Discount(15, "pricing")).verifyComplete();
            System.out.println("calls to pricing: " + stub.calls.get() + " (503, 503, 200)");
            assertThat(stub.calls).hasValue(3);
        }
    }

    @Test
    void doesNotRetryClientErrors() {
        try (var stub = new PricingStub(n -> new PricingStub.Reply(404, "{}", Duration.ZERO))) {
            StepVerifier.create(client(stub).discountFor(99)).expectNext(Discount.NONE).verifyComplete();
            assertThat(stub.calls).hasValue(1);
        }
    }

    @Test
    void slowServiceTimesOutAndFallsBack() {
        try (var stub = new PricingStub(n -> new PricingStub.Reply(200, "{\"percent\":50,\"source\":\"pricing\"}",
                Duration.ofSeconds(3)))) {
            long start = System.nanoTime();
            StepVerifier.create(client(stub).discountFor(1)).expectNext(Discount.NONE).verifyComplete();
            long ms = (System.nanoTime() - start) / 1_000_000;
            System.out.println("slow pricing: fallback after " + ms + " ms and " + stub.calls.get() + " attempts");
            assertThat(stub.calls).hasValue(3);
            assertThat(ms).isBetween(1500L, 2500L);   // 3 x 500 ms timeouts + ~300 ms of backoff
        }
    }
}
```

All 17 tests pass: 7 Reactor basics, 4 WebClient, 6 API.

For slices, `@WebFluxTest(BookController.class)` loads only the web layer (mock the rest with `@MockitoBean`), and `@DataR2dbcTest` only the repositories.

## 13. Reactive or Virtual Threads?

| Question | Lean towards |
|---|---|
| A typical CRUD service with a relational database and a team used to MVC | **MVC + virtual threads** |
| Your libraries are blocking (JDBC, most SDKs) | **MVC + virtual threads** |
| Streaming: SSE, WebSockets, endless event flows | **WebFlux** |
| Composing many concurrent calls with timeouts, retries and fallbacks | WebFlux is expressive; structured concurrency is the blocking-style alternative |
| Backpressure between producer and consumer | **WebFlux** / Reactor |
| An existing reactive codebase, or the reactive Spring Cloud Gateway | WebFlux |
| Easy debugging and readable stack traces | **MVC + virtual threads** |

Week 4 measured 10,000 sleeping tasks: 5,038 ms on 200 platform threads vs 212 ms on virtual threads. Section 11 showed the same effect in WebFlux. Virtual threads remove the main *performance* reason to go reactive. They don't replace reactive's *programming model* for streams.

Don't mix both styles in one request path: blocking JDBC calls inside WebFlux, or `.block()` inside an MVC app's reactive client, give you the downsides of both.

## 14. Common Mistakes

| Mistake | Symptom | Fix |
|---|---|---|
| Nobody subscribes | Code "does nothing" (e.g. a `save()` whose `Mono` is ignored) | Return it, or chain it into what you return |
| `map` with a function returning `Mono` | `Mono<Mono<T>>`; inner work never runs | `flatMap` |
| Blocking calls on the event loop | Throughput collapses under load | Non-blocking libraries, `boundedElastic`, or MVC + virtual threads |
| `.block()` inside reactive code | "block()/blockFirst()/blockLast() are blocking, which is not supported in thread reactor-http-..." or stalls | Compose with operators |
| Expecting JPA features in R2DBC | No relationships, no lazy loading, no dirty checking | Model per table; explicit `save` |
| Explicit table names with the wrong case | `Table "book" not found` | Match the database's case rules, or let Spring derive names |
| `flatMap` where order matters | Results out of order | `concatMap` / `flatMapSequential` |
| `timeout` after `retryWhen` | Limits the total, not each attempt | Put `timeout` first |
| Thread-locals (MDC, security context) | Lost between operators | Reactor Context; Micrometer context propagation |
| Hot sink with no subscribers | Events silently dropped | Expected for `directBestEffort`; use `replay()` to keep recent ones |
| Missing `spring-boot-starter-webclient` (Boot 4) | No `WebClient.Builder` bean | Add the starter |

## 15. Terms Explained

| Term | Meaning |
|---|---|
| Reactive programming | Composing asynchronous streams of data with operators |
| Reactive Streams | The standard interfaces (Publisher, Subscriber, Subscription) with backpressure |
| Project Reactor | The reactive library Spring uses |
| `Mono` / `Flux` | 0-1 / 0-N asynchronous values |
| Subscribe | Start the work and receive the signals |
| Cold / hot publisher | Replays from the start per subscriber / broadcasts live values |
| Operator | A method that returns a new publisher (`map`, `flatMap`, …) |
| Backpressure | The subscriber controlling how much it receives |
| Event loop | A few threads that handle all I/O events, never waiting |
| Scheduler | Where work runs (`parallel`, `boundedElastic`, `single`) |
| Sink | Pushes values into a Flux programmatically |
| WebFlux | Spring's reactive web framework |
| R2DBC | Reactive relational database connectivity |
| WebClient | Reactive HTTP client |
| SSE | Server-Sent Events: a long-lived HTTP response with a stream of events |
| StepVerifier / WebTestClient | Tests for publishers / for WebFlux endpoints |
| BlockHound | Detects blocking calls on non-blocking threads |

## 16. Weekly Build - A Live Catalog

**Requirements:**
1. A WebFlux + R2DBC project with `schema.sql`, `data.sql` and a `Book` record.
2. List, get (404 when missing), create (validated), sell (atomic, 409 when short).
3. `/books/{id}/offer`: book and discount fetched concurrently with `zip`; `WebClient` with timeout, retry (not on 4xx) and fallback.
4. `/books/events`: SSE stream of stock changes from a sink.
5. A functional endpoint for low stock.
6. Tests: `StepVerifier` (lazy subscription, `flatMap` vs `concatMap`, errors, virtual time, backpressure), WebClient against a stub server, `WebTestClient` for the API including concurrent sales and SSE.
7. Repeat section 11's measurement on your machine; then turn on virtual threads and measure again.
8. Bonus: a tiny HTML page with `new EventSource('/books/events')` that updates stock live.
9. Bonus: add BlockHound to the tests and watch it catch `/demo/blocking`.

**Checklist:**
- [ ] 20 parallel sales of 5 copies sell exactly 5
- [ ] A slow pricing service never makes `/offer` slower than ~2 s
- [ ] You can explain why 500 blocking requests took ~12.5 s on 8 cores

## 17. Interview Questions

1. **Mono vs Flux?** 0-1 vs 0-N asynchronous values, each ending with completion or an error.
2. **What does "nothing happens until you subscribe" mean?** Publishers describe work; subscription triggers it, and each subscription can run it again (cold).
3. **map vs flatMap?** `map` applies a synchronous function; `flatMap` subscribes to the publisher a function returns and merges the results.
4. **flatMap vs concatMap?** Concurrent and unordered vs sequential and ordered.
5. **What is backpressure?** The subscriber signalling demand so producers don't overwhelm it.
6. **Why must you not block in WebFlux?** A few event-loop threads serve all requests; blocking one stalls everything queued on it.
7. **How do you call a blocking API from reactive code?** `Mono.fromCallable(...).subscribeOn(Schedulers.boundedElastic())`, or keep that code in MVC.
8. **How does R2DBC differ from JPA?** Non-blocking, no ORM features (relationships, lazy loading, dirty checking), explicit SQL and saves.
9. **When would you choose WebFlux over MVC with virtual threads?** Streaming, backpressure, heavy composition of concurrent calls, or an existing reactive stack.
10. **How do you test reactive code?** `StepVerifier` (with virtual time), `WebTestClient`, stub servers, BlockHound.

## 18. Cheat Sheet

```text
DEPS         spring-boot-starter-webflux  + spring-boot-starter-webclient (Boot 4)  + spring-boot-starter-data-r2dbc
             r2dbc-h2 / r2dbc-postgresql    tests: spring-boot-starter-webflux-test, reactor-test
CREATE       Mono.just / empty / error / fromCallable / delay      Flux.just / range / interval / fromIterable
TRANSFORM    map  filter  flatMap  concatMap  zip  switchIfEmpty  collectList  take
ERRORS       onErrorReturn  onErrorResume  timeout  retryWhen(Retry.backoff(n, d).filter(...))
THREADS      subscribeOn(Schedulers.boundedElastic())  for blocking calls;   never .block() on the event loop
R2DBC        spring.r2dbc.url=r2dbc:h2:mem:///db   ReactiveCrudRepository<T, ID>   @Query + @Modifying   schema.sql
WEB          @RestController returning Mono/Flux    RouterFunction + route().GET(...)
CLIENT       WebClient.Builder → .get().uri(...).retrieve().bodyToMono(T.class)
SSE          produces = TEXT_EVENT_STREAM_VALUE, Flux<ServerSentEvent<T>>    Sinks.many().multicast().directBestEffort()
TEST         StepVerifier.create(p).expectNext(..).verifyComplete()   withVirtualTime   WebTestClient + @AutoConfigureWebTestClient
VIRTUAL      spring.threads.virtual.enabled=true → non-reactive WebFlux handlers run on virtual threads
```
