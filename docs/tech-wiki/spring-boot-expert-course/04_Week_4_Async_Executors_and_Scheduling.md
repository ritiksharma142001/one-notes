---
mdx:
  format: md
---

# Week 4 - Async, Executors and Scheduling

> **Goal of this week:** run slow work without making users wait, run independent calls in parallel, use Java 21 virtual threads, and run jobs on a timetable. You'll also see two traps that break async code silently: lost thread-local context, and the wrong executor being picked.
>
> **Prerequisites:** [Week 3](03_Week_3_Caching_With_Redis.md). Java 21. `@Async` is another proxy (week 1).
>
> Previous: [Week 3 - Caching With Redis](03_Week_3_Caching_With_Redis.md) · Next: [Week 5 - Kafka Fundamentals](05_Week_5_Kafka_Fundamentals.md)

## Table of Contents
1. [Threads in One Page](#1-threads-in-one-page)
2. [Executors and Thread Pools](#2-executors-and-thread-pools)
3. [Virtual Threads](#3-virtual-threads)
4. [Async Methods in Spring](#4-async-methods-in-spring)
5. [Returning Results - CompletableFuture](#5-returning-results---completablefuture)
6. [Errors in Async Code](#6-errors-in-async-code)
7. [Thread-Locals Don't Travel](#7-thread-locals-dont-travel)
8. [The Executor You Didn't Mean to Use](#8-the-executor-you-didnt-mean-to-use)
9. [Parallel Calls With Timeouts](#9-parallel-calls-with-timeouts)
10. [Scheduling Jobs](#10-scheduling-jobs)
11. [Scheduling With Several Instances](#11-scheduling-with-several-instances)
12. [Async vs Messaging](#12-async-vs-messaging)
13. [Testing Async Code](#13-testing-async-code)
14. [Common Mistakes](#14-common-mistakes)
15. [Terms Explained](#15-terms-explained)
16. [Weekly Build - Background Bookstore](#16-weekly-build---background-bookstore)
17. [Interview Questions](#17-interview-questions)
18. [Cheat Sheet](#18-cheat-sheet)

---

## 1. Threads in One Page

A **thread** is one sequence of instructions running inside your program. A Spring Boot web app is already multi-threaded: Tomcat handles each request on its own thread.

When a request does something slow (sending emails, calling another service), its thread **waits**. The user waits too, and that thread can't serve anyone else.

Two ways to do better:
- **Don't wait** for work the user doesn't need the result of: run it in the background (sections 4-5).
- **Wait for several things at once** instead of one after another (section 9).

Both mean handing work to *other* threads. That raises the questions this week answers: which threads, how many, what happens to errors, and what information is lost on the way.

## 2. Executors and Thread Pools

You rarely create threads with `new Thread(...)`. You hand tasks to an **executor**, which decides which thread runs them.

```java
ExecutorService pool = Executors.newFixedThreadPool(10);   // 10 threads, reused
Future<String> f = pool.submit(() -> slowCall());          // runs on one of them
String result = f.get();                                   // wait for the answer
pool.close();                                              // Java 19+: waits for tasks, then stops
```

A **thread pool** keeps a fixed set of threads and a queue. If all threads are busy, tasks wait in the queue. If the queue is full, the pool rejects new tasks.

| Setting (`ThreadPoolTaskExecutor`) | Meaning |
|---|---|
| `corePoolSize` | Threads kept alive |
| `maxPoolSize` | Upper limit, used only when the queue is full |
| `queueCapacity` | Waiting tasks allowed |
| Rejection policy | What happens when everything is full (throw, run on caller, drop) |

Platform threads (ordinary Java threads, one per operating-system thread) cost about 1 MB of stack each and are slow to create. So pools are sized carefully, and a pool of 200 threads can only have 200 blocking calls in flight.

## 3. Virtual Threads

Java 21 added **virtual threads**: very cheap threads managed by the JVM. When a virtual thread blocks (sleep, network, database), the JVM parks it and frees the underlying OS thread for other work. You can have millions of them.

Measured in the course project, 10,000 tasks that each sleep 100 ms:

```text
10,000 tasks sleeping 100 ms: 200 platform threads 5038 ms, virtual threads 212 ms
```

200 platform threads must run them in 50 rounds (50 × 100 ms ≈ 5 s). Virtual threads run all 10,000 at once.

Switch them on for the whole app with one line:

```yaml
spring:
  threads:
    virtual:
      enabled: true            # Java 21: @Async, @Scheduled and Tomcat requests run on virtual threads
```

**Good for:** blocking I/O (HTTP calls, JDBC, file access), which is most of what web apps do.
**Not faster for:** CPU-heavy work (image processing, big calculations). The CPU is the limit, not the threads.

**Things to know:**
- Don't pool virtual threads; create one per task (`Executors.newVirtualThreadPerTaskExecutor()`).
- Limits move elsewhere. With unlimited threads, the *database connection pool* (10 connections by default in Hikari) becomes the bottleneck. Week 2's deadlock came from exactly that limit. Protect scarce resources with a semaphore or Spring 7's `@ConcurrencyLimit`.
- Avoid huge `ThreadLocal` caches per thread; with millions of threads they add up.
- Since Java 24, `synchronized` no longer pins a virtual thread to its carrier. On Java 21, prefer `ReentrantLock` around long blocking calls.

## 4. Async Methods in Spring

```java
package com.example.bookstore.config;

import org.slf4j.MDC;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.task.TaskDecorator;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.Map;

@Configuration
@EnableAsync        // turns on @Async (another proxy-based aspect)
@EnableScheduling   // turns on @Scheduled
public class AsyncConfig {

    /**
     * Thread-locals (the signed-in user, MDC log fields) don't follow work onto another thread.
     * Spring Boot applies this decorator to its task executor: it copies them across and cleans up after.
     */
    @Bean
    TaskDecorator contextCopyingDecorator() {
        return task -> {
            SecurityContext security = SecurityContextHolder.getContext();     // captured on the caller's thread
            Map<String, String> mdc = MDC.getCopyOfContextMap();
            return () -> {
                SecurityContext previous = SecurityContextHolder.getContext();
                try {
                    SecurityContextHolder.setContext(security);                  // restored on the worker thread
                    if (mdc != null) MDC.setContextMap(mdc);
                    task.run();
                } finally {
                    SecurityContextHolder.setContext(previous);
                    MDC.clear();
                }
            };
        };
    }
}
```

`@EnableAsync` turns on `@Async`. Calls to an `@Async` method go through a proxy that hands the work to an executor and returns immediately.

```java
package com.example.bookstore.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Async;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;

import java.util.concurrent.CompletableFuture;

/** Slow work the user shouldn't wait for. */
@Service
@Slf4j
public class NotificationService {

    /** Fire and forget: the caller returns immediately. */
    @Async
    public void announceNewBook(String title) {
        sleep(300);   // pretend: send emails to 10,000 subscribers
        log.info("Announced '{}' on {} (virtual={})", title, Thread.currentThread(), Thread.currentThread().isVirtual());
    }

    /** With a result: the caller gets a CompletableFuture straight away. */
    @Async
    public CompletableFuture<String> receiptFor(String order) {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        String user = auth == null ? "nobody" : auth.getName();
        sleep(100);
        return CompletableFuture.completedFuture("Receipt for " + order + " sent to " + user);
    }

    @Async
    public CompletableFuture<String> failingTask() {
        throw new IllegalStateException("mail server unreachable");
    }

    private static void sleep(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
```

The week 2 listener announces every new book after the transaction commits. Announcing takes 300 ms, but `create()` shouldn't wait:

```java
@TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
public void onCreated(BookCreatedEvent e) {
    ...
    notifications.announceNewBook(e.title());    // @Async: the request doesn't wait for the emails
}
```

Measured:

```text
create() returned after 12 ms
INFO [task-5] NotificationService : Announced 'Mr. Sampath' on VirtualThread[#56,task-5]/runnable@ForkJoinPool-1-worker-...
```

The method has to be `public` and called from **another bean**. Calling `this.announceNewBook()` inside `NotificationService` runs it synchronously, because the call skips the proxy (week 1's self-invocation trap).

**Executor settings** (`spring.task.execution.*`): with virtual threads on, Boot uses a `SimpleAsyncTaskExecutor` that starts a new virtual thread per task, named `task-N`. Without them, it uses a `ThreadPoolTaskExecutor` (8 core threads, unbounded queue by default: set `queue-capacity` and `max-size` in production). To cap concurrency with virtual threads, use `spring.task.execution.simple.concurrency-limit`.

## 5. Returning Results - CompletableFuture

An `@Async` method can return `void` (fire and forget) or `CompletableFuture<T>`. The caller gets the future at once and decides when to wait:

```java
CompletableFuture<String> receipt = notifications.receiptFor("order-42");   // returns immediately
// ... do other work ...
String text = receipt.get();          // or .join(), or .thenAccept(...) to continue without blocking
```

Useful `CompletableFuture` methods:

| Method | Does |
|---|---|
| `supplyAsync(supplier, executor)` | Start work on an executor |
| `thenApply(f)` / `thenCompose(f)` | Transform the result / chain another async step |
| `thenCombine(other, f)` | Combine two results |
| `allOf(a, b, c)` | Completes when all complete |
| `anyOf(a, b, c)` | Completes when the first completes |
| `orTimeout(ms, unit)` | Fail with `TimeoutException` if too slow |
| `completeOnTimeout(value, ms, unit)` | Use a default value if too slow |
| `exceptionally(f)` / `handle(f)` | Recover from an error |
| `join()` / `get()` | Wait (`join` throws unchecked, `get` checked exceptions) |

## 6. Errors in Async Code

There's no caller waiting, so where do exceptions go?

- **Methods returning a future:** the exception is stored in the future. `get()` throws `ExecutionException` with the original as its cause. Verified: `failingTask().get()` throws `ExecutionException` whose root cause message is "mail server unreachable".
- **`void` methods:** nobody can see it. Spring passes it to an `AsyncUncaughtExceptionHandler`, which by default only logs it. Implement `AsyncConfigurer.getAsyncUncaughtExceptionHandler()` to alert or record failures.

**Transactions don't travel either.** An `@Async` method runs in a new thread with no transaction from the caller. If it needs one, annotate it `@Transactional`; it gets its own. And the caller's transaction may not have committed yet when the async method starts, which is why the listener uses `AFTER_COMMIT` before going async.

## 7. Thread-Locals Don't Travel

Spring keeps some per-request information in **thread-locals**: values tied to the current thread.
- `SecurityContextHolder`: who is signed in.
- `MDC`: extra fields in log lines (request id, user, trace id in week 8).
- The current transaction and `RequestContextHolder` (the current HTTP request).

A task on another thread starts with none of it. Verified by switching the decorator below off:

```text
expected: "Receipt for order-42 sent to asha@example.com"
 but was: "Receipt for order-42 sent to nobody"
```

The fix is a **`TaskDecorator`**: Boot applies it to its task executor. It captures values on the calling thread and restores them on the worker thread (the `contextCopyingDecorator` in `AsyncConfig` above). The `finally` block matters: pooled threads are reused, and leftover context would leak into the next, unrelated task.

Alternatives: Spring Security's `DelegatingSecurityContextExecutor`, or for observability data, Micrometer's context propagation (`spring.task.execution.propagate-context: true` in Boot 4, used in week 8).

## 8. The Executor You Didn't Mean to Use

The first version of this week's code had this bean, for the parallel lookups in section 9:

```java
@Bean(destroyMethod = "close")
ExecutorService enrichmentExecutor() {
    return Executors.newVirtualThreadPerTaskExecutor();
}
```

Every test passed. But the logs showed the `@Async` announcements running on threads named **`scheduling-3`**, the scheduler's threads, not `task-N`.

The cause: **Spring Boot only creates its own task executor if your app doesn't define an `Executor` bean.** Once one existed, Boot backed off. `@Async` then fell back to another executor it could find, the task scheduler, which was meant for scheduled jobs and has none of the `spring.task.execution.*` settings.

The fix was to keep the lookup executor private to its configuration class instead of exposing it as a bean:

```java
package com.example.bookstore.config;

import com.example.bookstore.client.BookInfoClient;
import com.example.bookstore.service.BookEnrichmentService;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Duration;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@Configuration
public class EnrichmentConfig {

    /*
     * One virtual thread per lookup: cheap, and blocking HTTP calls don't tie up platform threads.
     * Deliberately NOT a @Bean: any Executor bean makes Spring Boot skip its own task executor,
     * and @Async would quietly fall back to the scheduler's threads.
     */
    private final ExecutorService lookups = Executors.newVirtualThreadPerTaskExecutor();

    @Bean(destroyMethod = "")   // the executor is closed below, not by Spring guessing a close() method
    BookEnrichmentService bookEnrichmentService(BookInfoClient client) {
        return new BookEnrichmentService(client, lookups, Duration.ofSeconds(3));
    }

    @jakarta.annotation.PreDestroy
    void close() {
        lookups.close();   // waits for running lookups, then stops
    }
}
```

And the test now checks the thread name, so this can't come back silently:

```java
assertThat(out.getOut()).containsPattern("Announced 'Mr. Sampath' on VirtualThread\\[#\\d+,task-\\d+]");
```

If you need several executors, name them and choose explicitly: `@Async("reportsExecutor")`, and make sure one is called `applicationTaskExecutor` or `taskExecutor` (the names `@Async` looks for by default).

## 9. Parallel Calls With Timeouts

Looking up five ISBNs one after another takes five times as long as one. Started together, they take about as long as the slowest:

```java
package com.example.bookstore.service;

import com.example.bookstore.client.BookInfoClient;
import com.example.bookstore.client.BookInfoClient.OpenLibraryBook;

import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executor;
import java.util.concurrent.TimeUnit;

/** Looks up many ISBNs at once: one slow call each, run in parallel. */
public class BookEnrichmentService {

    private final BookInfoClient client;
    private final Executor executor;
    private final Duration timeoutPerBook;

    public BookEnrichmentService(BookInfoClient client, Executor executor, Duration timeoutPerBook) {
        this.client = client;
        this.executor = executor;
        this.timeoutPerBook = timeoutPerBook;
    }

    public List<Optional<OpenLibraryBook>> sequential(List<String> isbns) {
        return isbns.stream().map(client::lookup).toList();
    }

    public List<Optional<OpenLibraryBook>> parallel(List<String> isbns) {
        List<CompletableFuture<Optional<OpenLibraryBook>>> futures = isbns.stream()
                .map(isbn -> CompletableFuture.supplyAsync(() -> client.lookup(isbn), executor)
                        .orTimeout(timeoutPerBook.toMillis(), TimeUnit.MILLISECONDS)   // don't wait forever
                        .exceptionally(ex -> Optional.empty()))                       // one failure doesn't sink the rest
                .toList();
        return futures.stream().map(CompletableFuture::join).toList();                 // wait for all
    }
}
```

The test points the real `BookInfoClient` at a small local HTTP server that takes 300 ms per answer:

```text
5 lookups x 300 ms: sequential 1974 ms, parallel 351 ms
with one 5 s lookup and a 1 s timeout: 1000 ms, results present=[true, false, true]
```

Three rules visible in the code:
1. **Start everything, then wait.** Creating all the futures first (`.toList()`) and only then calling `join` is what makes it parallel. Calling `join` inside the same stream step would make it sequential again.
2. **Always set a timeout** (`orTimeout`). One slow dependency must not hold the whole request.
3. **Decide what a failure means** (`exceptionally`). Here a failed lookup becomes "no data", and the other results are still used.

`orTimeout` stops *waiting*; it doesn't stop the HTTP call itself. That's why the client also has its own read timeout (`spring.http.clients.read-timeout`, from 0-to-1 week 7).

Java 21 also has **structured concurrency** (`StructuredTaskScope`) as a preview feature: it ties child tasks to a scope so they're cancelled together. Watch for it becoming final.

## 10. Scheduling Jobs

`@EnableScheduling` turns on `@Scheduled`:

```java
package com.example.bookstore.service;

import com.example.bookstore.repository.BookRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

@Service
@RequiredArgsConstructor
@Slf4j
public class LowStockReport {

    private final BookRepository books;
    private final AtomicInteger runs = new AtomicInteger();

    @Value("${bookstore.jobs.low-stock-threshold}")
    private int threshold;

    /** Cron from configuration, in Indian time regardless of the server's time zone. */
    @Scheduled(cron = "${bookstore.jobs.low-stock-cron}", zone = "Asia/Kolkata")
    @Transactional(readOnly = true)
    public void run() {
        List<String> low = books.findAll().stream()
                .filter(b -> b.getStock() < threshold)
                .map(b -> b.getTitle() + " (" + b.getStock() + ")")
                .toList();
        runs.incrementAndGet();
        log.info("Low-stock report #{}: {} book(s) below {}: {}", runs.get(), low.size(), threshold, low);
    }

    public int runs() {
        return runs.get();
    }
}
```

```yaml
bookstore:
  jobs:
    low-stock-cron: "0 0 8 * * *"     # every day at 08:00
    low-stock-threshold: 3
```

Output when the test sets the cron to every second:

```text
INFO [scheduling-3] LowStockReport : Low-stock report #2: 1 book(s) below 3: [Mr. Sampath (2)]
```

| Option | Meaning |
|---|---|
| `fixedRate = 5000` | Start every 5 s, measured start to start |
| `fixedDelay = 5000` | Wait 5 s after the previous run *finishes* |
| `initialDelay = 10000` | Wait before the first run |
| `cron = "..."` | Calendar-based |
| `zone = "Asia/Kolkata"` | Time zone for the cron (servers often run in UTC) |
| `fixedRateString = "${...}"` | Values from configuration |

**Spring cron has six fields:** second, minute, hour, day of month, month, day of week.

| Expression | Runs |
|---|---|
| `0 0 8 * * *` | 08:00:00 every day |
| `0 */15 * * * *` | Every 15 minutes |
| `0 0 9 * * MON-FRI` | 09:00 on weekdays |
| `0 0 0 1 * *` | Midnight on the 1st of each month |
| `0 0 2 * * SUN` | 02:00 every Sunday |
| `@daily`, `@hourly` | Shortcuts |

Linux crontab has five fields (no seconds). Copying one into Spring shifts every field by one, so always check.

Make scheduled methods `void`, with no parameters, and catch exceptions inside if one bad run shouldn't be logged as an error. A failing run doesn't stop later runs.

## 11. Scheduling With Several Instances

Run three instances of the app and the 08:00 report runs **three times**. Options:

| Approach | How |
|---|---|
| A distributed lock | **ShedLock**: `@SchedulerLock(name = "lowStock")`; a row in the database (or a Redis key) ensures one instance runs it |
| One dedicated worker | Only one deployment has scheduling enabled (a profile or property) |
| Kubernetes CronJob | The platform starts a short-lived job on schedule (week 10) |
| A job framework | Quartz in clustered mode, JobRunr, db-scheduler, for retries, history and dashboards |

The Redis `SET NX` from week 3 is the core of a simple lock. ShedLock adds expiry handling and is the common choice.

## 12. Async vs Messaging

`@Async` work lives only in memory. If the app crashes or is redeployed, queued and running tasks are **lost**, and nothing retries them.

| Use `@Async` when | Use a message broker (weeks 5-6) when |
|---|---|
| Losing the occasional task is acceptable (a log entry, a cache warm-up) | The work must happen (payments, order emails) |
| It's within one app | Other services need to react |
| No retries needed | You need retries, ordering, replay |

The book announcements are a good example of something that **should** move to Kafka in week 5: subscribers would rather not miss them.

## 13. Testing Async Code

```java
package com.example.bookstore.async;

import com.example.bookstore.dto.BookRequest;
import com.example.bookstore.service.BookService;
import com.example.bookstore.service.LowStockReport;
import com.example.bookstore.service.NotificationService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.security.test.context.support.WithMockUser;

import java.math.BigDecimal;
import java.time.Duration;
import java.util.Set;
import java.util.concurrent.ExecutionException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.awaitility.Awaitility.await;

@SpringBootTest(properties = "bookstore.jobs.low-stock-cron=*/1 * * * * *")   // every second, for the test
@ExtendWith(OutputCaptureExtension.class)
class AsyncAndSchedulingTest {

    @Autowired BookService books;
    @Autowired NotificationService notifications;
    @Autowired LowStockReport report;

    @Test
    void creatingABookDoesNotWaitForTheAnnouncement(CapturedOutput out) {
        long start = System.nanoTime();
        books.create(new BookRequest("Mr. Sampath", "978-0143039624", new BigDecimal("150"), null, 2,
                "R. K. Narayan", Set.of()));
        long ms = (System.nanoTime() - start) / 1_000_000;
        System.out.println("create() returned after " + ms + " ms");
        assertThat(ms).isLessThan(300);                                    // the 300 ms announcement runs elsewhere

        await().atMost(Duration.ofSeconds(5)).untilAsserted(() ->
                assertThat(out.getOut()).containsPattern("Announced 'Mr. Sampath' on VirtualThread\\[#\\d+,task-\\d+]"));
    }

    @Test
    @WithMockUser(username = "asha@example.com")
    void signedInUserFollowsTheTaskToTheOtherThread() throws Exception {
        assertThat(notifications.receiptFor("order-42").get())
                .isEqualTo("Receipt for order-42 sent to asha@example.com");
    }

    @Test
    void exceptionsArriveThroughTheFuture() {
        assertThatThrownBy(() -> notifications.failingTask().get())
                .isInstanceOf(ExecutionException.class)
                .hasRootCauseMessage("mail server unreachable");
    }

    @Test
    void scheduledJobRunsByItself(CapturedOutput out) {
        int before = report.runs();
        await().atMost(Duration.ofSeconds(5)).until(() -> report.runs() >= before + 2);
        assertThat(out.getOut()).containsPattern("Low-stock report #\\d+: \\d+ book\\(s\\) below 3");
    }
}
```

- **Never `Thread.sleep(2000)` and hope.** Slow machines fail, fast ones waste time. **Awaitility** (`await().atMost(...).until(...)`) checks repeatedly and continues the moment the condition is true. It's managed by Spring Boot; add `org.awaitility:awaitility` in test scope.
- `OutputCaptureExtension` captures log output to assert on.
- The test overrides the cron to run every second, through the same property the app uses.
- For a scheduled job's *logic*, call the method directly (`report.run()`) in a unit test. Test the timing only once.

The plain-Java test for parallel calls and virtual threads starts a local HTTP server with the JDK's `HttpServer` (no Spring context):

```java
package com.example.bookstore.async;

import com.example.bookstore.client.BookInfoClient;
import com.example.bookstore.config.BookstoreProperties;
import com.example.bookstore.service.BookEnrichmentService;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.web.client.RestClient;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;

/** Plain Java, no Spring context: a local fake "Open Library" that takes 300 ms per request. */
class ParallelAndVirtualThreadsTest {

    static HttpServer slowServer;

    @BeforeAll
    static void start() throws IOException {
        slowServer = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        slowServer.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
        slowServer.createContext("/isbn/", exchange -> {
            try { Thread.sleep(exchange.getRequestURI().getPath().contains("999") ? 5_000 : 300); }
            catch (InterruptedException ignored) { }
            byte[] body = "{\"title\":\"Some book\"}".getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        slowServer.start();
    }

    @AfterAll
    static void stop() {
        slowServer.stop(0);
    }

    private BookInfoClient client() {
        String base = "http://127.0.0.1:" + slowServer.getAddress().getPort();
        return new BookInfoClient(RestClient.builder(),
                new BookstoreProperties("Bookstore", 50, null, new BookstoreProperties.BookInfo(base)));
    }

    @Test
    void fiveLookupsInParallelTakeAboutAsLongAsOne() {
        List<String> isbns = List.of("1", "2", "3", "4", "5");
        try (ExecutorService pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var service = new BookEnrichmentService(client(), pool, Duration.ofSeconds(2));

            long t0 = System.nanoTime();
            var seq = service.sequential(isbns);
            long seqMs = (System.nanoTime() - t0) / 1_000_000;

            long t1 = System.nanoTime();
            var par = service.parallel(isbns);
            long parMs = (System.nanoTime() - t1) / 1_000_000;

            System.out.printf("5 lookups x 300 ms: sequential %d ms, parallel %d ms%n", seqMs, parMs);
            assertThat(seq).allMatch(java.util.Optional::isPresent);
            assertThat(par).allMatch(java.util.Optional::isPresent);
            assertThat(seqMs).isGreaterThanOrEqualTo(1500);
            assertThat(parMs).isLessThan(900);
        }
    }

    @Test
    void oneSlowLookupTimesOutWithoutSinkingTheRest() {
        try (ExecutorService pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var service = new BookEnrichmentService(client(), pool, Duration.ofMillis(1000));
            long t0 = System.nanoTime();
            var results = service.parallel(List.of("1", "999", "3"));       // 999 takes 5 s
            long ms = (System.nanoTime() - t0) / 1_000_000;
            System.out.printf("with one 5 s lookup and a 1 s timeout: %d ms, results present=%s%n",
                    ms, results.stream().map(java.util.Optional::isPresent).toList());
            assertThat(results.get(0)).isPresent();
            assertThat(results.get(1)).isEmpty();
            assertThat(results.get(2)).isPresent();
            assertThat(ms).isLessThan(2000);
        }
    }

    @Test
    void tenThousandBlockingTasks() {
        Runnable task = () -> {
            try { Thread.sleep(100); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
        };
        long platformMs = time(Executors.newFixedThreadPool(200), task);
        long virtualMs = time(Executors.newVirtualThreadPerTaskExecutor(), task);
        System.out.printf("10,000 tasks sleeping 100 ms: 200 platform threads %d ms, virtual threads %d ms%n",
                platformMs, virtualMs);
        assertThat(virtualMs).isLessThan(platformMs);
    }

    private static long time(ExecutorService pool, Runnable task) {
        long t0 = System.nanoTime();
        try (pool) {
            IntStream.range(0, 10_000).forEach(i -> pool.submit(task));
        }   // close() waits for every task
        return (System.nanoTime() - t0) / 1_000_000;
    }
}
```

## 14. Common Mistakes

| Mistake | Symptom | Fix |
|---|---|---|
| Calling an `@Async` method from the same class | Runs synchronously | Call it through another bean |
| `@Async` on a private method | Runs synchronously | Public method |
| Forgetting `@EnableAsync` / `@EnableScheduling` | Annotations ignored, no error | Add them |
| Defining any `Executor` bean | `@Async` silently uses another executor | Keep extra executors private, or name them and use `@Async("name")` |
| Exceptions in `void` async methods | Lost in a log | `AsyncUncaughtExceptionHandler`, or return a future |
| Expecting the signed-in user or MDC in async code | `null` user, missing log fields | `TaskDecorator` that copies and cleans up |
| Unbounded queue with a thread pool | Memory grows under load, no backpressure | Set `queue-capacity` and `max-size` |
| `join` inside the loop that starts tasks | Not parallel | Start all, then join |
| No timeout on parallel calls | One slow service stalls everything | `orTimeout` plus client timeouts |
| Unlimited virtual threads against 10 DB connections | Connection timeouts | Limit concurrency to the resource |
| Five-field crontab in Spring | Job runs at the wrong time | Spring uses six fields (seconds first) |
| Same job on every instance | Duplicate emails/reports | ShedLock or a single worker |
| Important work in `@Async` | Lost on restart | A message broker (week 5) |
| `Thread.sleep` in tests | Flaky or slow tests | Awaitility |

## 15. Terms Explained

| Term | Meaning |
|---|---|
| Thread | One sequence of execution inside a program |
| Platform thread | A Java thread backed by one operating-system thread |
| Virtual thread | A cheap JVM-managed thread (Java 21) that releases its OS thread while blocked |
| Carrier thread | The OS thread a virtual thread is running on at the moment |
| Executor / thread pool | Runs submitted tasks on managed threads |
| `@Async` | Run a method on an executor; the caller doesn't wait |
| `CompletableFuture` | A result that will be available later, with methods to combine and transform |
| `TaskDecorator` | Wraps every task an executor runs (used to copy context) |
| Thread-local | A value tied to the current thread |
| MDC | Mapped Diagnostic Context: extra fields added to log lines |
| `@Scheduled` | Run a method on a timetable |
| Cron expression | Calendar-based schedule ("0 0 8 * * *") |
| `fixedRate` / `fixedDelay` | Start-to-start / end-to-start interval |
| ShedLock | Library that makes a scheduled job run on only one instance |
| Awaitility | Test library for waiting on async results |
| Structured concurrency | Treating a group of related tasks as one unit (preview in Java 21) |

## 16. Weekly Build - Background Bookstore

**Requirements:**
1. Java 21; virtual threads on; `@EnableAsync` and `@EnableScheduling`.
2. An `@Async` announcement after a book is created; `create()` returns in well under 300 ms.
3. An `@Async` method returning `CompletableFuture`, and one that fails, with tests for both.
4. A `TaskDecorator` that copies the security context and MDC; prove with a test that the user arrives.
5. Parallel ISBN lookups with a per-call timeout, against a slow local server: sequential ≥ 1.5 s, parallel < 0.9 s.
6. The daily low-stock report with a configurable cron and time zone.
7. A test that asserts `@Async` work runs on `task-` threads.
8. Bonus: add ShedLock with its JDBC provider so the report runs once across two instances (start the jar twice on different ports and check the logs).

**Checklist:**
- [ ] No `Thread.sleep` waits in tests (only inside the fake slow services)
- [ ] `@Async` thread names are `task-N`, scheduled ones `scheduling-N`
- [ ] Every async failure ends up somewhere you would notice
- [ ] The cron is in configuration, not hard-coded

## 17. Interview Questions

1. **How does `@Async` work?** A proxy submits the call to a `TaskExecutor` and returns immediately (`void` or a future). Needs `@EnableAsync`, a public method and a call from another bean.
2. **What are virtual threads and when do they help?** Cheap JVM-managed threads that free their OS thread while blocked; they help I/O-bound work with many concurrent blocking calls, not CPU-bound work.
3. **What happens to an exception thrown in an `@Async` method?** Stored in the returned future (surfacing as `ExecutionException`), or given to the `AsyncUncaughtExceptionHandler` for `void` methods.
4. **Why is the security context missing in async code, and how do you fix it?** It's thread-local; copy it with a `TaskDecorator` or `DelegatingSecurityContextExecutor`.
5. **`fixedRate` vs `fixedDelay` vs `cron`?** Start-to-start interval / delay after completion / calendar schedule.
6. **How do you stop a scheduled job running on every instance?** A distributed lock (ShedLock), a single worker instance, or a platform scheduler such as a Kubernetes CronJob.
7. **How do you call three services in parallel and combine the results?** `CompletableFuture.supplyAsync` for each, timeouts and fallbacks per call, then `allOf`/`join` or `thenCombine`.
8. **How would you size a thread pool?** I/O-bound: more threads than cores, bounded by downstream limits; CPU-bound: about the number of cores. Always bound the queue, and with virtual threads limit by the scarce resource instead.
9. **Is `@Async` a good way to send order confirmation emails?** Only if losing some is acceptable; tasks vanish on restart. Use a message broker or an outbox for must-happen work.
10. **Why can defining an `Executor` bean change `@Async` behaviour?** Boot only auto-configures its task executor when none exists, so `@Async` may pick a different one; name executors and select them explicitly.

## 18. Cheat Sheet

```text
ENABLE      @EnableAsync  @EnableScheduling   spring.threads.virtual.enabled=true (Java 21)
ASYNC       @Async public void x()   @Async public CompletableFuture<T> y()   @Async("executorName")
EXECUTOR    spring.task.execution.thread-name-prefix / pool.core-size / pool.max-size / pool.queue-capacity
            spring.task.execution.simple.concurrency-limit (virtual threads)
            Boot's executor bean: applicationTaskExecutor (backs off if you define any Executor bean)
CONTEXT     @Bean TaskDecorator → capture on caller, set on worker, clear in finally
ERRORS      future.get() → ExecutionException   void → AsyncUncaughtExceptionHandler
PARALLEL    futures = list.map(x -> supplyAsync(() -> call(x), exec).orTimeout(..).exceptionally(..)).toList()
            then futures.map(CompletableFuture::join)
VIRTUAL     Executors.newVirtualThreadPerTaskExecutor()  (try-with-resources: close() waits)
SCHEDULE    @Scheduled(fixedRate=5000 | fixedDelay=5000 | cron="0 0 8 * * *", zone="Asia/Kolkata")
CRON        sec min hour day-of-month month day-of-week   (Spring: 6 fields)
CLUSTER     ShedLock @SchedulerLock(name="job")   or one worker   or Kubernetes CronJob
TEST        await().atMost(Duration.ofSeconds(5)).until(() -> ...)   OutputCaptureExtension
```
