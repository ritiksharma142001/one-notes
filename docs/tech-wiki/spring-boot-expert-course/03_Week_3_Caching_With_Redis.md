---
mdx:
  format: md
---

# Week 3 - Caching With Redis

> **Goal of this week:** make repeated reads fast without serving stale data. Cache with Spring's annotations, store the cache in Redis so every app instance shares it, set expiry per cache, keep the app working when Redis is down, and use Redis for two more everyday jobs: rate limiting and idempotency keys.
>
> **Prerequisites:** [Week 2](02_Week_2_Transactions_in_Depth.md). `@Cacheable` is another proxy-based aspect (week 1).
>
> Previous: [Week 2 - Transactions in Depth](02_Week_2_Transactions_in_Depth.md) · Next: [Week 4 - Async, Executors and Scheduling](04_Week_4_Async_Executors_and_Scheduling.md)

## Table of Contents
1. [Why Cache, and What](#1-why-cache-and-what)
2. [Local vs Distributed Caches](#2-local-vs-distributed-caches)
3. [Redis in Ten Minutes](#3-redis-in-ten-minutes)
4. [Running Redis](#4-running-redis)
5. [The Spring Cache Abstraction](#5-the-spring-cache-abstraction)
6. [Cacheable, CachePut, CacheEvict](#6-cacheable-cacheput-cacheevict)
7. [Configuring Redis Caches](#7-configuring-redis-caches)
8. [A Boot 4 Surprise - Background Writes](#8-a-boot-4-surprise---background-writes)
9. [When Redis Is Down](#9-when-redis-is-down)
10. [Keeping the Cache Correct](#10-keeping-the-cache-correct)
11. [Rate Limiting With Redis](#11-rate-limiting-with-redis)
12. [Idempotency Keys With SETNX](#12-idempotency-keys-with-setnx)
13. [Testing With an Embedded Redis](#13-testing-with-an-embedded-redis)
14. [Common Mistakes](#14-common-mistakes)
15. [Terms Explained](#15-terms-explained)
16. [Weekly Build - Fast and Fair Bookstore](#16-weekly-build---fast-and-fair-bookstore)
17. [Interview Questions](#17-interview-questions)
18. [Cheat Sheet](#18-cheat-sheet)

---

## 1. Why Cache, and What

A **cache** keeps the result of slow work (a database query, a call to another service) somewhere fast, so the next request reuses it.

Measured in the course project: reading one book takes **3 SQL statements** (book, author, categories). With the cache, the next two reads of the same book took **0**.

**Good candidates:**
- Read often, changed rarely: book details, product catalogues, settings.
- Expensive to compute or fetch: results from an outside API (the Open Library lookup).
- Acceptable if slightly old for a short time.

**Bad candidates:**
- Data that must always be exact *right now*: account balances, stock at checkout. Read these from the database, with locking (week 2).
- Data unique to each request (rarely reused).
- Huge objects or lists.

> "There are only two hard things in Computer Science: cache invalidation and naming things." (Phil Karlton)

Caching is easy to add. The real work is deciding **when cached data becomes wrong** (section 10).

## 2. Local vs Distributed Caches

| | Local (in-process: `ConcurrentHashMap`, Caffeine) | Distributed (Redis, shared) |
|---|---|---|
| Speed | Fastest (no network) | Fast (~0.1-1 ms over the network) |
| Shared between app instances | No: each instance has its own copy | Yes |
| Survives an app restart | No | Yes |
| Invalidation across instances | Hard: instance A updates, instance B still has the old copy | One place to evict |
| Memory | Uses your app's heap | Separate server |

With more than one instance of the app (normal in production, and in weeks 7-10), a local cache means users get different answers depending on which instance serves them. **Redis** is the usual shared cache. A small local cache in front of Redis (two levels) is an optimisation for later.

## 3. Redis in Ten Minutes

**Redis** is an in-memory key-value store. Values live in RAM (with optional saving to disk), and single operations take microseconds.

| Command | Does | Used this week for |
|---|---|---|
| `SET key value EX 600` | Store with a 600-second expiry | Cache entries |
| `GET key` | Read | Cache hits |
| `DEL key` | Delete | Cache eviction |
| `TTL key` | Seconds until it expires | Checking expiry |
| `INCR key` | Add 1, atomically, and return the new value | Rate-limit counters |
| `EXPIRE key 60` | Set the expiry of an existing key | Rate-limit windows |
| `SET key v NX EX 86400` | Store **only if absent** (the old `SETNX`) | Idempotency keys |

Redis runs commands **one at a time**, so `INCR` from 20 app instances at once never loses a count. It also has lists, sets, sorted sets, hashes, streams and pub/sub, but plain strings cover this week.

## 4. Running Redis

Pick one:

```bash
docker run --name redis -p 6379:6379 -d redis:7          # Docker
sudo apt install redis-server                            # Ubuntu / Debian
brew install redis && brew services start redis          # macOS
```

Check it: `redis-cli ping` → `PONG`. Windows: use Docker or WSL.

Add to the project:

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-cache</artifactId>
</dependency>
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-data-redis</artifactId>   <!-- Lettuce client + RedisTemplate -->
</dependency>
```

```yaml
spring:
  data:
    redis:
      host: ${REDIS_HOST:localhost}
      port: ${REDIS_PORT:6379}
      connect-timeout: 500ms   # fail fast if Redis is down (the app keeps working without it)
      timeout: 500ms
  cache:
    type: redis
```

## 5. The Spring Cache Abstraction

Spring separates **what** to cache (annotations on your methods) from **where** (a `CacheManager`: Redis, Caffeine, a simple map, or none). Changing from a map to Redis is a configuration change, not a code change.

```mermaid
sequenceDiagram
    participant C as Controller
    participant P as BookService proxy
    participant R as Redis
    participant S as real BookService + DB
    C->>P: get(4)
    P->>R: GET books::4
    R-->>P: (nil) - miss
    P->>S: get(4)
    S-->>P: BookResponse (3 SQL queries)
    P->>R: SET books::4 {...} EX 600
    P-->>C: BookResponse
    C->>P: get(4) again
    P->>R: GET books::4
    R-->>P: {...} - hit
    P-->>C: BookResponse (0 SQL queries)
```

Switch it on with `@EnableCaching` on a configuration class. It's a proxy, so the self-invocation trap from week 1 applies: `this.get(id)` inside `BookService` skips the cache.

## 6. Cacheable, CachePut, CacheEvict

```java
@Cacheable(cacheNames = CacheConfig.BOOKS, key = "#id")      // 2nd call for the same id: no database query
public BookResponse get(Long id) { ... }

@Transactional
@CachePut(cacheNames = CacheConfig.BOOKS, key = "#id")       // always runs, then stores the new version
public BookResponse update(Long id, BookRequest req) { ... }

@Transactional
@CacheEvict(cacheNames = CacheConfig.BOOKS, key = "#id")     // remove it from the cache
public void delete(Long id) { ... }
```

| Annotation | Runs the method? | Then |
|---|---|---|
| `@Cacheable` | Only on a miss | Stores the result |
| `@CachePut` | Always | Stores the result (refreshes the entry) |
| `@CacheEvict` | Always | Removes the key (`allEntries = true`: the whole cache) |
| `@Caching` | - | Combines several of the above on one method |

**Keys** are SpEL expressions over the parameters: `#id`, `#req.isbn`, `#root.methodName`. With no `key`, Spring builds one from all the parameters. In Redis, the full key is `cacheName::key`: here `books::4`.

**Conditions:** `condition = "#id > 0"` (decide before the call), `unless = "#result == null"` (decide after). For `Optional` return types Spring caches the content and `#result` means the unwrapped value, so the Open Library lookup caches found books for a day and doesn't cache "not found":

```java
@Cacheable(cacheNames = CacheConfig.ISBN_LOOKUP, key = "#isbn", unless = "#result == null")
public Optional<OpenLibraryBook> lookup(String isbn) { ... }
```

**Cache DTOs, not entities.** Entities carry lazy proxies and Hibernate state that doesn't serialise cleanly. `BookResponse` is a plain record.

## 7. Configuring Redis Caches

```java
package com.example.bookstore.config;

import com.example.bookstore.client.BookInfoClient.OpenLibraryBook;
import com.example.bookstore.dto.BookResponse;
import org.springframework.boot.cache.autoconfigure.RedisCacheManagerBuilderCustomizer;
import org.springframework.cache.annotation.CachingConfigurer;
import org.springframework.cache.annotation.EnableCaching;
import org.springframework.cache.interceptor.CacheErrorHandler;
import org.springframework.cache.interceptor.LoggingCacheErrorHandler;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.cache.RedisCacheConfiguration;
import org.springframework.data.redis.cache.RedisCacheWriter;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.serializer.JacksonJsonRedisSerializer;
import org.springframework.data.redis.serializer.RedisSerializationContext.SerializationPair;

import java.time.Duration;

@Configuration
@EnableCaching   // turns on @Cacheable, @CachePut, @CacheEvict
public class CacheConfig implements CachingConfigurer {

    public static final String BOOKS = "books";
    public static final String ISBN_LOOKUP = "isbnLookup";

    /** One TTL and one exact JSON type per cache. */
    @Bean
    RedisCacheManagerBuilderCustomizer bookstoreCaches(RedisConnectionFactory redis) {
        return builder -> builder
                // Spring Data Redis 4 writes cache entries in the background by default (with Lettuce),
                // so a read straight after a miss could miss again. Write before returning instead.
                .cacheWriter(RedisCacheWriter.create(redis, writer -> writer.immediateWrites()))
                .withCacheConfiguration(BOOKS, typed(BookResponse.class, Duration.ofMinutes(10)))
                .withCacheConfiguration(ISBN_LOOKUP, typed(OpenLibraryBook.class, Duration.ofDays(1)))
                .transactionAware();   // puts/evicts wait until the database transaction commits
    }

    private static <T> RedisCacheConfiguration typed(Class<T> type, Duration ttl) {
        return RedisCacheConfiguration.defaultCacheConfig()
                .entryTtl(ttl)
                .disableCachingNullValues()
                .serializeValuesWith(SerializationPair.fromSerializer(new JacksonJsonRedisSerializer<>(type)));
    }

    /** If Redis is down, log it and carry on with the database: a cache must never break the app. */
    @Override
    public CacheErrorHandler errorHandler() {
        return new LoggingCacheErrorHandler();
    }
}
```

What's in it:

- **A TTL per cache.** Every entry expires on its own, a safety net even if an eviction is missed. Book details last 10 minutes; Open Library data, which practically never changes, a day.
- **Typed JSON.** `JacksonJsonRedisSerializer<>(BookResponse.class)` stores exactly that type as readable JSON. In Boot 4, Spring Data Redis uses **Jackson 3** (`tools.jackson`); the Jackson 2 serializers from older tutorials (`GenericJackson2JsonRedisSerializer`) no longer exist. The generic serializer (`GenericJacksonJsonRedisSerializer`) writes class names into the JSON to read any type back; only enable that with a type validator, because reading class names from data you don't control is a known security risk.
- **`disableCachingNullValues()`**: don't fill the cache with "nothing found".
- **`transactionAware()`**: a put or evict inside a transaction waits until the transaction commits, so a rolled-back update never reaches the cache.

The real entry in Redis after one read:

```text
books::4 = {"id":4,"title":"The Dark Room","isbn":"9780143039631","price":180.00,"publishedOn":null,"stock":5,"author":"R. K. Narayan","categories":[]}
TTL seconds = 600
```

Look at it yourself: `redis-cli KEYS 'books::*'`, `redis-cli GET books::4`, `redis-cli TTL books::4`. Use `KEYS` only in development; on a big production Redis it blocks the server, so use `SCAN` there.

## 8. A Boot 4 Surprise - Background Writes

The first version of `CacheConfig` didn't have the `cacheWriter(...)` line. The test read a book three times in a row and expected one database read. It got **two**:

```text
SQL statements: first read 3, next two reads 3
```

Adding any Redis call between the reads made the test pass, which pointed to timing. The cause, found in the library: with the Lettuce client, Spring Data Redis 4's cache writer **stores entries asynchronously** (`DefaultRedisCacheWriter` has an `asynchronousWrites` mode). `get` returned before the `SET` reached Redis, so the very next read missed too.

The fix, now in `CacheConfig`:

```java
.cacheWriter(RedisCacheWriter.create(redis, writer -> writer.immediateWrites()))
```

After it: `first read 3, next two reads 0`, on every run. Background writes are a fine default for throughput. Choose immediate writes when a request may read its own write straight away, or when tests depend on it.

## 9. When Redis Is Down

**A cache is an optimisation, so losing it must not break the app.** By default a Redis error inside `@Cacheable` becomes an exception and the user gets a 500.

`CacheConfig` overrides `errorHandler()` with Spring's `LoggingCacheErrorHandler`: errors are logged and the call goes to the database as if it were a cache miss. Verified by stopping Redis in the middle of the test class:

```text
WARN o.s.c.i.LoggingCacheErrorHandler : Cache 'books' failed to get entry with key '4'
Read with Redis down took 1020 ms
```

The read still returned the right book. It took about a second: a failed `GET` and a failed `SET`, each up to the 500 ms timeout. Without short timeouts, every request would hang far longer. When the server is simply not running (connection refused), failures are immediate: the live app answered in 0.1 s.

**Health checks.** Actuator adds a Redis health indicator, so with Redis down `/actuator/health` reports `DOWN` (HTTP 503). Should load balancers stop sending traffic? No: the app still works. So the project's probe groups leave Redis out:

```yaml
management:
  endpoint:
    health:
      group:
        liveness:
          include: livenessState,ping
        readiness:
          include: readinessState,db     # not redis: the app still works (slower) without its cache
```

Live result with Redis stopped: `/actuator/health` → `DOWN` 503 (so monitoring still notices), `/actuator/health/liveness` and `/readiness` → `UP` 200. Checking this also showed a security gap: the probes returned 401 until `/actuator/health/**` was permitted next to `/actuator/health`.

## 10. Keeping the Cache Correct

**Every path that changes cached data must update or evict it.** `get` is cached, so everything that changes a book's response must act:

| Change | What the project does |
|---|---|
| Update book | `@CachePut` the new response |
| Delete book | `@CacheEvict` |
| Sell copies (stock changes) | `@CacheEvict` on `sellOptimistic` and `sellPessimistic` |
| Add a review | Nothing: the review isn't part of `BookResponse` |

Verified: after `sellPessimistic(id, 2)`, the key `books::4` is gone and the next read shows the new stock, 3.

**Strategies:**

| Strategy | How | Use |
|---|---|---|
| **Cache-aside** (this course) | Read: cache, else database then cache. Write: database, then evict | The default |
| TTL only | Never evict, just expire | Data where minutes-old is fine |
| Write-through | Write to cache and database together (`@CachePut`) | Read right after write |
| Write-behind | Write to cache, database later | Rare; risks losing data |

**Changes from outside the app** (a SQL script, another service) don't trigger your evictions. Only the TTL protects you, so keep TTLs short enough for that to be acceptable.

**Cache stampede.** A popular entry expires and 1,000 requests miss at once, all hitting the database. Mitigations: `@Cacheable(sync = true)` (one caller per instance loads, the others wait), a little random jitter on TTLs, or refreshing hot entries before they expire.

**Evict the whole cache** when one change affects many entries (e.g. a list cache): `@CacheEvict(cacheNames = "bookLists", allEntries = true)`. That's why caching paged lists is usually not worth it.

## 11. Rate Limiting With Redis

**Why:** limit abuse (spam reviews, password guessing, scraping) and protect the system. With several app instances, the counter must be shared, so in Redis.

A custom annotation and an aspect (week 1 style):

```java
package com.example.bookstore.aop;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/** At most `requests` calls per user in each window of `windowSeconds`. */
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
public @interface RateLimited {
    int requests();
    int windowSeconds() default 60;
}
```

```java
package com.example.bookstore.aop;

import com.example.bookstore.exception.TooManyRequestsException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.aspectj.lang.ProceedingJoinPoint;
import org.aspectj.lang.annotation.Around;
import org.aspectj.lang.annotation.Aspect;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

import java.time.Duration;

/**
 * Fixed-window rate limiting shared by every instance of the app, because the counter lives in Redis.
 * Key: rate:{method}:{user}:{window number}
 */
@Aspect
@Component
@RequiredArgsConstructor
@Slf4j
@ConditionalOnBooleanProperty(name = "bookstore.rate-limit.enabled", matchIfMissing = true)
public class RateLimitAspect {

    private final StringRedisTemplate redis;

    @Around("@annotation(limit)")
    public Object limit(ProceedingJoinPoint jp, RateLimited limit) throws Throwable {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        String user = auth == null ? "anonymous" : auth.getName();
        long window = System.currentTimeMillis() / 1000 / limit.windowSeconds();
        String key = "rate:" + jp.getSignature().getName() + ":" + user + ":" + window;

        Long count;
        try {
            count = redis.opsForValue().increment(key);                    // INCR: atomic, even across servers
            if (count != null && count == 1) {
                redis.expire(key, Duration.ofSeconds(limit.windowSeconds()));   // first call starts the window
            }
        } catch (DataAccessException e) {
            log.warn("Rate limiter unavailable, allowing the call: {}", e.getMessage());   // fail open
            return jp.proceed();
        }
        if (count != null && count > limit.requests()) {
            throw new TooManyRequestsException("Too many requests: at most " + limit.requests()
                    + " every " + limit.windowSeconds() + " seconds");
        }
        return jp.proceed();
    }
}
```

```java
@PostMapping("/{id}/reviews")
@ResponseStatus(HttpStatus.CREATED)
@RateLimited(requests = 5, windowSeconds = 60)         // 5 reviews a minute per user
public void review(...) { ... }
```

Plus a handler mapping `TooManyRequestsException` to **429 Too Many Requests**. Verified: the user's first five reviews returned 201; the sixth:

```json
{"status":429,"error":"Too Many Requests","message":"Too many requests: at most 5 every 60 seconds", ...}
```

**Algorithms:**

| Algorithm | Idea | Trade-off |
|---|---|---|
| **Fixed window** (above) | Count per clock window (`INCR` + `EXPIRE`) | Simple; allows up to 2× the limit around a window edge |
| Sliding window | Count requests in the last N seconds (a sorted set of timestamps) | Accurate; more memory |
| Token bucket | Tokens refill at a steady rate; each request takes one | Allows short bursts; smooth average (Bucket4j, Resilience4j `RateLimiter`, gateways) |

Two design choices to notice: the limiter **fails open** (if Redis is down, calls are allowed and a warning is logged), and it's switchable with `bookstore.rate-limit.enabled`. For login endpoints you might fail closed instead. In week 7 the API gateway can rate-limit before requests even reach the services.

## 12. Idempotency Keys With SETNX

**Problem:** a mobile app sends "buy 1 copy", the network times out, the app retries. Did the first request work? Without protection, the customer may be charged twice.

**Solution:** the client sends a unique `Idempotency-Key` header per logical operation and reuses it on retries. The server remembers keys it has processed:

```java
package com.example.bookstore.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataAccessException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

import java.time.Duration;

/** Remembers request keys so a retried POST (double click, network retry) runs only once. */
@Service
@RequiredArgsConstructor
@Slf4j
public class IdempotencyService {

    private final StringRedisTemplate redis;

    /** True the first time a key is seen (SET key value NX EX 86400), false afterwards. */
    public boolean firstTime(String key) {
        try {
            return Boolean.TRUE.equals(redis.opsForValue().setIfAbsent("idem:" + key, "1", Duration.ofHours(24)));
        } catch (DataAccessException e) {
            log.warn("Idempotency store unavailable, processing request {}: {}", key, e.getMessage());
            return true;
        }
    }
}
```

```java
@PostMapping("/{id}/sell")
@ResponseStatus(HttpStatus.NO_CONTENT)
public void sell(@PathVariable Long id, @RequestParam @Positive int qty,
                 @RequestHeader(name = "Idempotency-Key", required = false) String idempotencyKey) {
    if (idempotencyKey != null && !idempotency.firstTime(idempotencyKey)) {
        throw new DuplicateResourceException("This request was already processed");   // 409, nothing sold twice
    }
    inventory.sellPessimistic(id, qty);
}
```

Verified with the same key sent three times:

```text
attempt 1 -> 204
attempt 2 -> 409
attempt 3 -> 409
```

and the stock went down by exactly 1. `setIfAbsent` is Redis `SET … NX`, which is atomic, so two identical requests arriving at the same moment on different instances can't both win.

**Production version (payments, week 6 and the capstone):** store the *response* with the key and return the same response on retries instead of 409, and mark the key "in progress" first, so a crash mid-way can be retried safely. Stripe and Razorpay APIs work this way.

## 13. Testing With an Embedded Redis

The tests need a real Redis but shouldn't need one installed. The project uses `org.signal:embedded-redis`, which contains a `redis-server` 7.0 binary and starts it on a free port for the test class:

```xml
<dependency>
    <groupId>org.signal</groupId>
    <artifactId>embedded-redis</artifactId>
    <version>0.9.1</version>
    <scope>test</scope>
</dependency>
```

```java
package com.example.bookstore.cache;

import com.example.bookstore.dto.BookRequest;
import com.example.bookstore.service.BookService;
import com.example.bookstore.service.InventoryService;
import jakarta.persistence.EntityManagerFactory;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import redis.embedded.RedisServer;

import java.io.IOException;
import java.math.BigDecimal;
import java.net.ServerSocket;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Runs against a real Redis server (embedded: a redis-server binary started for this test class). */
@SpringBootTest(properties = {
        "spring.cache.type=redis",
        "bookstore.rate-limit.enabled=true",
        "spring.jpa.properties.hibernate.generate_statistics=true"})
@AutoConfigureMockMvc
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class CachingTest {

    static final int PORT = freePort();
    static RedisServer redisServer;

    @BeforeAll
    static void startRedis() throws IOException {
        redisServer = new RedisServer(PORT);
        redisServer.start();
    }

    @AfterAll
    static void stopRedis() throws IOException {
        redisServer.stop();
    }

    @DynamicPropertySource
    static void redisPort(DynamicPropertyRegistry registry) {
        registry.add("spring.data.redis.port", () -> PORT);
    }

    @Autowired BookService books;
    @Autowired InventoryService inventory;
    @Autowired StringRedisTemplate redis;
    @Autowired EntityManagerFactory emf;
    @Autowired MockMvc mvc;

    static Long id;

    private Statistics stats() {
        return emf.unwrap(SessionFactory.class).getStatistics();
    }

    @Test
    @Order(1)
    void firstReadFillsTheCacheSecondReadSkipsTheDatabase() {
        id = books.create(new BookRequest("The Dark Room", "978-0143039631", new BigDecimal("180"), null, 5,
                "R. K. Narayan", Set.of())).id();

        stats().clear();
        books.get(id);                                            // miss: SELECT, then stored in Redis
        long afterFirst = stats().getPrepareStatementCount();
        books.get(id);                                            // hit: from Redis
        books.get(id);
        long afterThird = stats().getPrepareStatementCount();
        System.out.println("SQL statements: first read " + afterFirst + ", next two reads " + (afterThird - afterFirst));
        assertThat(afterFirst).isPositive();
        assertThat(afterThird).isEqualTo(afterFirst);

        String key = "books::" + id;
        System.out.println("Redis " + key + " = " + redis.opsForValue().get(key));
        System.out.println("TTL seconds = " + redis.getExpire(key));
        assertThat(redis.hasKey(key)).isTrue();
        assertThat(redis.getExpire(key)).isBetween(590L, 600L);
    }

    @Test
    @Order(2)
    void sellingEvictsTheCachedBook() {
        assertThat(redis.hasKey("books::" + id)).isTrue();
        inventory.sellPessimistic(id, 2);
        assertThat(redis.hasKey("books::" + id)).isFalse();        // gone after commit
        assertThat(books.get(id).stock()).isEqualTo(3);           // fresh value from the database
    }

    @Test
    @Order(3)
    @WithMockUser(username = "reader@example.com")
    void sixthReviewInAMinuteIsRejected() throws Exception {
        for (int i = 1; i <= 5; i++) {
            mvc.perform(post("/api/books/" + id + "/reviews").contentType(MediaType.APPLICATION_JSON)
                    .content("{\"rating\":4}")).andExpect(status().isCreated());
        }
        mvc.perform(post("/api/books/" + id + "/reviews").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"rating\":4}"))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.message").value("Too many requests: at most 5 every 60 seconds"));
    }

    @Test
    @Order(4)
    @WithMockUser(username = "reader@example.com")
    void sameIdempotencyKeySellsOnlyOnce() throws Exception {
        int before = books.get(id).stock();
        for (int attempt = 1; attempt <= 3; attempt++) {
            var result = mvc.perform(post("/api/books/" + id + "/sell").param("qty", "1")
                    .header("Idempotency-Key", "order-7f3a")).andReturn().getResponse();
            System.out.println("attempt " + attempt + " -> " + result.getStatus());
        }
        assertThat(books.get(id).stock()).isEqualTo(before - 1);
    }

    @Test
    @Order(5)
    void appKeepsWorkingWhenRedisIsDown() throws IOException {
        redisServer.stop();
        try {
            long start = System.currentTimeMillis();
            assertThat(books.get(id).title()).isEqualTo("The Dark Room");   // falls back to the database
            System.out.println("Read with Redis down took " + (System.currentTimeMillis() - start) + " ms");
        } finally {
            redisServer.start();
        }
    }

    private static int freePort() {
        try (ServerSocket s = new ServerSocket(0)) {
            return s.getLocalPort();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }
}
```

- `@DynamicPropertySource` points Spring at the random port.
- Hibernate statistics count SQL statements, proving cache hits.
- The last test stops Redis to prove the fallback.

The other test classes don't need Redis. A test-only `src/test/resources/config/application.yml` (files in `config/` override the main `application.yml`) switches them to a simple in-memory cache:

```yaml
# Test-only overrides (config/ beats the main application.yml).
# Most tests don't need Redis: use a simple in-memory cache and no rate limits.
# CachingTest switches Redis back on with an embedded server.
spring:
  cache:
    type: simple
bookstore:
  rate-limit:
    enabled: false
management:
  health:
    redis:
      enabled: false   # no Redis in these tests
```

With Docker available, **Testcontainers** (week 12) runs the official Redis image instead.

## 14. Common Mistakes

| Mistake | Symptom | Fix |
|---|---|---|
| Caching entities | Serialization errors, lazy-loading errors | Cache DTOs/records |
| Forgetting an eviction path | Users see old stock or prices | List every write path; short TTLs as a safety net |
| No TTL | Stale data forever, Redis fills up | `entryTtl` per cache |
| Redis error = 500 | Cache outage takes the app down | `LoggingCacheErrorHandler` + short timeouts |
| Redis in the readiness probe | Instances pulled from traffic when only the cache is down | Probe groups without `redis` |
| Expecting read-your-write with default Boot 4 writes | Next read misses | `immediateWrites()` where it matters |
| Self-invocation of a `@Cacheable` method | Never cached | Call through another bean |
| Polymorphic default typing on untrusted data | Deserialization vulnerabilities | Typed serializers per cache |
| Caching paged lists | Impossible to evict correctly | Cache single items, or short TTL |
| `KEYS *` in production | Redis blocked | `SCAN` |
| Local cache with many instances | Different answers per instance | Redis (shared) |

## 15. Terms Explained

| Term | Meaning |
|---|---|
| Cache hit / miss | Found / not found in the cache |
| TTL | Time to live: when an entry expires |
| Eviction / invalidation | Removing an entry because the data changed |
| Cache-aside | App reads cache, falls back to the database, then fills the cache |
| Write-through / write-behind | Update cache with the database / before it |
| Cache stampede | Many simultaneous misses for the same key overload the source |
| Distributed cache | One cache shared by all app instances (Redis) |
| Redis | In-memory key-value data store |
| Lettuce | The Redis client Spring Boot uses |
| `CacheManager` | Spring's pluggable cache backend |
| `RedisCacheWriter` | The part that actually reads/writes Redis for the cache |
| Serializer | Converts values to bytes for Redis (JSON here) |
| Rate limiting | Limiting how often a client may call |
| Fixed window / sliding window / token bucket | Rate-limiting algorithms |
| Idempotency | Doing an operation twice has the same effect as once |
| `SETNX` / `SET NX` | Set only if the key doesn't exist (atomic) |
| Fail open / fail closed | Allow / deny when the protecting system is unavailable |

## 16. Weekly Build - Fast and Fair Bookstore

**Requirements:**
1. Run Redis locally; add the cache and Redis starters; `@EnableCaching`.
2. Cache `get(id)` for 10 minutes and the Open Library lookup for a day, with typed serializers.
3. `@CachePut` on update; `@CacheEvict` on delete and on every stock change.
4. A `LoggingCacheErrorHandler`, 500 ms timeouts, and probe groups without Redis. Stop Redis and prove reads still work.
5. `@RateLimited` on reviews (5 a minute) returning 429.
6. `Idempotency-Key` support on `sell`.
7. `CachingTest` with embedded Redis: hits counted with Hibernate statistics, eviction, 429, idempotency, Redis down.
8. Bonus: replace the fixed window with a sliding window using a Redis sorted set (`ZADD`, `ZREMRANGEBYSCORE`, `ZCARD`) in one Lua script.

**Checklist:**
- [ ] `redis-cli GET books::1` shows readable JSON and `TTL` counts down
- [ ] Selling a copy changes what `GET /api/books/1` shows immediately
- [ ] With Redis stopped, the app still answers and readiness is `UP`
- [ ] Two identical `Idempotency-Key` requests sell once

## 17. Interview Questions

1. **What does `@Cacheable` do, and how is it implemented?** Returns the cached value for the key if present, otherwise runs the method and stores the result; it's a proxy-based aspect.
2. **`@Cacheable` vs `@CachePut` vs `@CacheEvict`?** Skip on hit / always run and store / always run and remove.
3. **Local vs distributed cache?** In-process and fastest but per instance vs shared over the network, consistent across instances.
4. **How do you keep a cache consistent with the database?** Evict or update on every write path, TTLs as a safety net, transaction-aware caching, short TTLs for data changed elsewhere.
5. **What is a cache stampede and how do you prevent it?** Many concurrent misses on one hot key; use `sync = true`, locking, jittered TTLs or early refresh.
6. **What happens if Redis goes down?** By default cache errors propagate; configure a `CacheErrorHandler` to treat them as misses, with short timeouts.
7. **How would you implement rate limiting across several instances?** Shared counters in Redis: fixed window (`INCR`+`EXPIRE`), sliding window (sorted sets) or token bucket.
8. **What is idempotency and how do you implement it for POST requests?** Same effect when repeated; client-supplied idempotency keys stored atomically (`SET NX`) with the result.
9. **Why not cache JPA entities?** Lazy proxies, Hibernate state and relationships don't serialise cleanly; cache DTOs.
10. **Why are TTLs important even with eviction?** They bound staleness when an eviction is missed or data changes outside the app, and keep memory in check.

## 18. Cheat Sheet

```text
DEPS       spring-boot-starter-cache + spring-boot-starter-data-redis   (test: org.signal:embedded-redis)
ENABLE     @EnableCaching   spring.cache.type=redis   spring.data.redis.host/port/timeout/connect-timeout
ANNOTATE   @Cacheable(cacheNames="books", key="#id", unless="#result == null", sync=true)
           @CachePut(cacheNames="books", key="#id")   @CacheEvict(cacheNames="books", key="#id" | allEntries=true)
REDIS KEY  cacheName::key   e.g. books::4
CONFIG     RedisCacheManagerBuilderCustomizer → withCacheConfiguration(name,
               defaultCacheConfig().entryTtl(d).disableCachingNullValues()
               .serializeValuesWith(fromSerializer(new JacksonJsonRedisSerializer<>(T.class))))
           .transactionAware()   .cacheWriter(RedisCacheWriter.create(cf, w -> w.immediateWrites()))
SAFETY     CachingConfigurer.errorHandler() → new LoggingCacheErrorHandler()   short timeouts
           readiness group without redis
RATE LIMIT INCR rate:{op}:{user}:{window} + EXPIRE → 429 when > limit (fail open)
IDEMPOTENT redis.opsForValue().setIfAbsent("idem:"+key, "1", 24h)  (SET NX EX)
CLI        redis-cli ping · GET k · TTL k · KEYS 'books::*' (dev only; SCAN in prod)
```
