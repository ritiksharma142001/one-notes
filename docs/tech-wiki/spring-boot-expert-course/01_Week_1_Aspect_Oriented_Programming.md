---
mdx:
  format: md
---

# Week 1 - Aspect-Oriented Programming (AOP)

> **Goal of this week:** add behaviour such as timing, auditing and logging across many classes without editing those classes, and understand the proxies Spring uses for this. The same mechanism is behind `@Transactional`, `@Cacheable`, `@Async` and `@PreAuthorize`, so this week explains how the rest of the course works.
>
> **Prerequisites:** the [Spring Boot 0 to 1 course](../spring-boot-course/00_Spring_Boot_Course_Index.md), or equivalent experience. This course continues its bookstore project, now on **Java 21**.
>
> Back to the [course index](00_Spring_Boot_Expert_Course_Index.md) · Next: [Week 2 - Transactions in Depth](02_Week_2_Transactions_in_Depth.md)

## Table of Contents
1. [The Problem - Cross-Cutting Concerns](#1-the-problem---cross-cutting-concerns)
2. [AOP Vocabulary](#2-aop-vocabulary)
3. [How Spring Does It - Proxies](#3-how-spring-does-it---proxies)
4. [Setup](#4-setup)
5. [Pointcut Expressions](#5-pointcut-expressions)
6. [The Five Advice Types](#6-the-five-advice-types)
7. [Example 1 - Timing With a Custom Annotation](#7-example-1---timing-with-a-custom-annotation)
8. [Example 2 - Auditing Writes](#8-example-2---auditing-writes)
9. [Ordering Aspects](#9-ordering-aspects)
10. [The Self-Invocation Trap](#10-the-self-invocation-trap)
11. [Weaving - Spring AOP vs AspectJ](#11-weaving---spring-aop-vs-aspectj)
12. [When Not to Use AOP](#12-when-not-to-use-aop)
13. [Common Mistakes](#13-common-mistakes)
14. [Terms Explained](#14-terms-explained)
15. [Weekly Build - Observability Aspects](#15-weekly-build---observability-aspects)
16. [Interview Questions](#16-interview-questions)
17. [Cheat Sheet](#17-cheat-sheet)

---

## 1. The Problem - Cross-Cutting Concerns

Some jobs belong to no single class but touch many: logging, timing, auditing, security checks, transactions, retries, caching. Written by hand they look like this in every method:

```java
public BookResponse create(BookRequest req) {
    long start = System.nanoTime();                       // timing
    log.info("AUDIT start create by {}", currentUser());  // auditing
    try {
        ...                                               // the actual business logic: 5 lines
    } finally {
        log.info("create took {} ms", ...);               // timing again
    }
}
```

The business logic gets buried, the same code is copied into dozens of methods, and someone always forgets one. These are **cross-cutting concerns**: they cut across the normal layered structure.

**AOP (Aspect-Oriented Programming)** lets you write each concern **once**, in an *aspect*, and declare *where* it applies. The business classes stay clean.

## 2. AOP Vocabulary

| Term | Meaning | In this week's code |
|---|---|---|
| **Aspect** | A class holding one cross-cutting concern | `PerformanceAspect`, `AuditAspect` |
| **Join point** | A point in the program where an aspect could run. In Spring: **a method call** on a bean | `BookService.create(...)` being called |
| **Pointcut** | An expression selecting join points | "every `create*`/`update*`/`delete*` in the service package" |
| **Advice** | The code that runs at the selected join points, and when (before, after, around) | `@Around` timing code |
| **Target** | The real object being advised | the real `BookService` |
| **Proxy** | The wrapper Spring creates around the target | `BookService$$SpringCGLIB$$0` |
| **Weaving** | Connecting aspects to targets | Spring does it at runtime by creating proxies |

## 3. How Spring Does It - Proxies

When a bean matches a pointcut, Spring doesn't give other beans the real object. It gives them a **proxy**, a generated subclass that runs the advice and then calls the real method.

```mermaid
sequenceDiagram
    participant C as BookController
    participant P as BookService proxy<br/>(BookService$$SpringCGLIB$$0)
    participant A as Aspects
    participant T as real BookService
    C->>P: create(req)
    P->>A: PerformanceAspect: start timer
    A->>A: AuditAspect @Before: log "start"
    A->>T: create(req)
    T-->>A: BookResponse
    A->>A: AuditAspect @AfterReturning: log "ok"
    A-->>P: stop timer, log time
    P-->>C: BookResponse
```

Proof from the course project's test:

```text
BookService bean class: com.example.bookstore.service.BookService$$SpringCGLIB$$0
```

- **CGLIB proxies** (Spring Boot's default) are generated subclasses, so they work for classes without interfaces. That's also why advised classes and methods can't be `final`.
- **JDK dynamic proxies** implement the bean's interfaces instead (`spring.aop.proxy-target-class: false`); then you must inject the interface type.
- `@Transactional`, `@Cacheable`, `@Async`, `@PreAuthorize`, `@Retryable` and many more are all aspects on proxies. Everything in this section explains how they behave too.

## 4. Setup

In Spring Boot 4 the starter is **`spring-boot-starter-aspectj`**. The Boot 3 name `spring-boot-starter-aop` stops at version 4.0.0-M2 on Maven Central.

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-aspectj</artifactId>
</dependency>
```

It brings AspectJ's annotations (`@Aspect`, `@Around`…) and its pointcut language. Boot switches on auto-proxying, so no `@EnableAspectJAutoProxy` is needed. An aspect is an ordinary bean marked `@Aspect` and `@Component`.

## 5. Pointcut Expressions

| Designator | Matches | Example |
|---|---|---|
| `execution(...)` | Method signatures | `execution(public * com.example.bookstore.service..*(..))` |
| `within(...)` | All methods of matching types | `within(com.example.bookstore.service..*)` |
| `@annotation(...)` | Methods carrying an annotation | `@annotation(com.example.bookstore.aop.LogExecutionTime)` |
| `@within(...)` | Methods of classes carrying an annotation | `@within(org.springframework.stereotype.Service)` |
| `bean(...)` | Spring beans by name | `bean(*Service)` |
| `args(...)` | Methods by argument types (and binds them) | `args(com.example.bookstore.dto.BookRequest, ..)` |

**Reading `execution`:**

```text
execution( public   *          com.example.bookstore.service..*   .create*  (..)  )
           ↑        ↑          ↑                                  ↑         ↑
         modifier  return     package and any sub-package (..),  method    any arguments
        (optional) type (any) any class (*)                       name
```

Combine with `&&`, `||` and `!`. Give pointcuts names with `@Pointcut` and reuse them:

```java
package com.example.bookstore.aop;

import org.aspectj.lang.annotation.Pointcut;

/** Named pointcuts, so aspects can say "service layer" instead of repeating expressions. */
public final class Pointcuts {

    private Pointcuts() {}

    /** Every public method of every class in the service package. */
    @Pointcut("execution(public * com.example.bookstore.service..*(..))")
    public static void serviceLayer() {}

    /** Every method of every @RestController. */
    @Pointcut("within(@org.springframework.web.bind.annotation.RestController *)")
    public static void controllers() {}

    /** Service methods whose name starts with create, update or delete. */
    @Pointcut("serviceLayer() && (execution(* create*(..)) || execution(* update*(..)) || execution(* delete*(..)))")
    public static void writeOperations() {}
}
```

## 6. The Five Advice Types

| Advice | Runs | Can change the outcome? | Typical use |
|---|---|---|---|
| `@Before` | Before the method | Only by throwing | Checks, logging the input |
| `@AfterReturning` | After a normal return; can read the result | No | Audit "success", metrics |
| `@AfterThrowing` | After an exception; can read it | No (it still propagates) | Audit "failure", alerting |
| `@After` | After either (like `finally`) | No | Cleanup |
| `@Around` | **Instead of** the method; you call `proceed()` | **Yes**: change arguments, return value, skip the call, retry | Timing, caching, retries, transactions |

Use the weakest advice that does the job. `@Around` is powerful but easy to get wrong: forget `proceed()` and the method never runs; forget to return its result and callers get `null`.

## 7. Example 1 - Timing With a Custom Annotation

Opt-in, explicit and easy to read: put an annotation on the methods you want timed.

```java
package com.example.bookstore.aop;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/** Put this on a method to log how long it takes. PerformanceAspect does the work. */
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)   // must survive to runtime so the aspect can see it
public @interface LogExecutionTime {
    /** Calls slower than this many milliseconds are logged as WARN. */
    long warnAboveMs() default 500;
}
```

```java
package com.example.bookstore.aop;

import lombok.extern.slf4j.Slf4j;
import org.aspectj.lang.ProceedingJoinPoint;
import org.aspectj.lang.annotation.Around;
import org.aspectj.lang.annotation.Aspect;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

/** Times every method annotated with @LogExecutionTime. */
@Aspect
@Component
@Order(1)   // outermost: also times the other aspects
@Slf4j
public class PerformanceAspect {

    @Around("@annotation(timed)")   // binds the annotation, so we can read warnAboveMs
    public Object time(ProceedingJoinPoint jp, LogExecutionTime timed) throws Throwable {
        long start = System.nanoTime();
        try {
            return jp.proceed();                        // run the real method
        } finally {
            long ms = (System.nanoTime() - start) / 1_000_000;
            String method = jp.getSignature().toShortString();
            if (ms > timed.warnAboveMs()) {
                log.warn("SLOW {} took {} ms (limit {} ms)", method, ms, timed.warnAboveMs());
            } else {
                log.info("{} took {} ms", method, ms);
            }
        }
    }
}
```

Use it:

```java
@LogExecutionTime(warnAboveMs = 200)
public PageResponse<BookResponse> list(String author, Pageable pageable) { ... }

@LogExecutionTime
public List<BookResponse> search(String q) { ... }
```

Real log lines:

```text
INFO c.e.bookstore.aop.PerformanceAspect : BookService.list(..) took 48 ms
INFO c.e.bookstore.aop.PerformanceAspect : BookService.search(..) took 18 ms
```

`@annotation(timed)` with a parameter named `timed` **binds** the annotation instance, so the advice can read `warnAboveMs`. `try/finally` makes the time get logged even when the method throws. For production metrics, Micrometer's `@Timed`/`@Observed` do the same and publish to `/actuator/metrics` (week 8).

## 8. Example 2 - Auditing Writes

This one selects methods by **name pattern**, so new `create…`/`update…`/`delete…` service methods are audited automatically:

```java
package com.example.bookstore.aop;

import lombok.extern.slf4j.Slf4j;
import org.aspectj.lang.JoinPoint;
import org.aspectj.lang.annotation.AfterReturning;
import org.aspectj.lang.annotation.AfterThrowing;
import org.aspectj.lang.annotation.Aspect;
import org.aspectj.lang.annotation.Before;
import org.springframework.core.annotation.Order;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;

import java.util.Arrays;

/** Records who changed what, without touching the service code. */
@Aspect
@Component
@Order(2)
@Slf4j
public class AuditAspect {

    @Before("com.example.bookstore.aop.Pointcuts.writeOperations()")
    public void before(JoinPoint jp) {
        log.info("AUDIT start {} by {} args={}", jp.getSignature().getName(), currentUser(), Arrays.toString(jp.getArgs()));
    }

    @AfterReturning(pointcut = "com.example.bookstore.aop.Pointcuts.writeOperations()", returning = "result")
    public void success(JoinPoint jp, Object result) {
        log.info("AUDIT ok    {} by {} -> {}", jp.getSignature().getName(), currentUser(), result);
    }

    @AfterThrowing(pointcut = "com.example.bookstore.aop.Pointcuts.writeOperations()", throwing = "ex")
    public void failure(JoinPoint jp, Exception ex) {
        log.warn("AUDIT fail  {} by {}: {}", jp.getSignature().getName(), currentUser(), ex.getMessage());
    }

    private static String currentUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return auth == null ? "system" : auth.getName();
    }
}
```

Real log when an admin creates a book, then tries the same ISBN again (shortened):

```text
INFO AuditAspect : AUDIT start create by admin@bookstore.test args=[BookRequest[title=The Guide, isbn=978-0143039648, ...]]
INFO AuditAspect : AUDIT ok    create by admin@bookstore.test -> BookResponse[id=4, title=The Guide, ...]
INFO AuditAspect : AUDIT start create by admin@bookstore.test args=[BookRequest[title=The Guide, ...]]
WARN AuditAspect : AUDIT fail  create by admin@bookstore.test: A book with ISBN 9780143039648 already exists
```

At startup, the seeder's creates show `by system`: no one is signed in. `JoinPoint` gives the method name, arguments and target. **Be careful logging arguments**: never let an audit aspect log passwords or tokens (a pointcut on `AuthController` would).

The tests check the log text with Boot's `OutputCaptureExtension`:

```java
package com.example.bookstore.aop;

import com.example.bookstore.dto.BookRequest;
import com.example.bookstore.exception.DuplicateResourceException;
import com.example.bookstore.service.BookService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.aop.support.AopUtils;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.data.domain.PageRequest;
import org.springframework.security.test.context.support.WithMockUser;

import java.math.BigDecimal;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@ExtendWith(OutputCaptureExtension.class)   // lets the test read what was logged
class AspectsTest {

    @Autowired BookService service;

    @Test
    void theServiceIsAProxy() {
        assertThat(AopUtils.isAopProxy(service)).isTrue();
        System.out.println("BookService bean class: " + service.getClass().getName());
    }

    @Test
    void annotatedMethodsAreTimed(CapturedOutput out) {
        service.list(null, PageRequest.of(0, 5));
        assertThat(out.getOut()).containsPattern("BookService\\.list\\(\\.\\.\\) took \\d+ ms");
    }

    @Test
    @WithMockUser(username = "admin@bookstore.test", roles = "ADMIN")
    void writesAreAudited(CapturedOutput out) {
        var req = new BookRequest("The Guide", "978-0143039648", new BigDecimal("199"), null, 4, "R. K. Narayan", Set.of());
        service.create(req);
        assertThatThrownBy(() -> service.create(req)).isInstanceOf(DuplicateResourceException.class);
        assertThat(out.getOut())
                .contains("AUDIT start create by admin@bookstore.test")
                .contains("AUDIT ok    create by admin@bookstore.test -> BookResponse[")
                .contains("AUDIT fail  create by admin@bookstore.test: A book with ISBN 9780143039648 already exists");
    }

    @Test
    void readsAreNotAudited(CapturedOutput out) {
        service.search("malgudi");
        assertThat(out.getOut()).doesNotContain("AUDIT start search");
    }
}
```

## 9. Ordering Aspects

When several aspects match the same method, `@Order` decides nesting: **lower number = outer**. Its `@Before` runs first and its `@After…` runs last.

```text
PerformanceAspect (@Order(1))          ← starts timer first, logs time last
  └ AuditAspect (@Order(2))            ← logs start, then ok/fail
      └ BookService.create()
```

This matters with built-in aspects too. For a retry aspect around `@Transactional`, the retry must be **outside** the transaction, so each attempt gets a fresh transaction.

## 10. The Self-Invocation Trap

The proxy only sees calls that come **through** it. A method calling another method on `this` goes straight to the real object, so no advice runs. Verified:

```java
package com.example.bookstore.aop;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Bean;

import static org.assertj.core.api.Assertions.assertThat;

/** Calls from inside the same object skip the proxy, so the aspect never runs. */
@SpringBootTest
@ExtendWith(OutputCaptureExtension.class)
class SelfInvocationTest {

    static class ReportService {
        @LogExecutionTime
        public String build() { return "report"; }

        public String buildTwice() {           // calls build() on "this", not on the proxy
            return build() + build();
        }
    }

    @TestConfiguration
    static class Config {
        @Bean ReportService reportService() { return new ReportService(); }
    }

    @Autowired ReportService reports;

    @Test
    void outsideCallGoesThroughTheProxy(CapturedOutput out) {
        reports.build();
        assertThat(out.getOut()).contains("ReportService.build() took");
    }

    @Test
    void internalCallSkipsTheAspect(CapturedOutput out) {
        reports.buildTwice();
        assertThat(out.getOut()).doesNotContain("ReportService.build() took");
    }
}
```

Both tests pass: `reports.build()` from outside is timed; `buildTwice()` calling `build()` internally is not.

This is the single most common surprise with `@Transactional`, `@Cacheable` and `@Async` too. Fixes:
1. **Move the method to another bean** and inject it (clearest).
2. Inject the bean into itself lazily (`@Lazy` self-reference) and call through that. It works but hides the problem.
3. Use AspectJ weaving instead of proxies (section 11).

Also not advised by Spring AOP: `private` and `final` methods, `static` methods, constructors, and objects you create with `new`.

## 11. Weaving - Spring AOP vs AspectJ

**Weaving** is attaching aspects to code. There are three moments it can happen:

| Kind | When | Who | Can advise |
|---|---|---|---|
| **Runtime (proxies)** | When beans are created | **Spring AOP** (this course) | Public calls into Spring beans through the proxy |
| Compile-time | When `javac` runs, using the AspectJ compiler `ajc` | AspectJ | Any method, field, constructor, even `private`, and self-calls |
| Load-time (LTW) | When the JVM loads classes, via a Java agent | AspectJ | Same as compile-time |

Spring AOP uses AspectJ's *annotations and pointcut language* but not its compiler. It covers almost every application need with no build changes. Reach for full AspectJ only when you must advise non-Spring objects or internal calls.

## 12. When Not to Use AOP

- **Business rules** ("orders over ₹5,000 need approval") belong in visible code, not in an aspect someone has to know exists.
- **One-off behaviour** for a single method: just write it in the method.
- When a **framework feature already exists**: Spring Security for authorization, Micrometer `@Observed` for metrics, Spring Retry or Resilience4j (week 8) for retries.

AOP works best for a few, well-named, infrastructure concerns. Too many aspects make code hard to follow: "what runs when I call this?"

## 13. Common Mistakes

| Mistake | Symptom | Fix |
|---|---|---|
| Expecting advice on `this.method()` calls | Nothing happens | Call through another bean |
| Advising `private`/`final` methods | Silently ignored | Public, non-final methods on beans |
| `@Around` without `return jp.proceed()` | Method never runs, or returns `null` | Always proceed and return its result |
| Catching and hiding exceptions in `@Around` | Failures look like successes | Rethrow (or let `finally` do the work) |
| Pointcut too broad (`execution(* *(..))`) | Advises Spring's own beans; slow, weird errors | Restrict to your packages |
| Forgetting `@Component` on the aspect | Aspect never applied | `@Aspect` **and** `@Component` |
| Annotation without `RUNTIME` retention | `@annotation(...)` never matches | `@Retention(RetentionPolicy.RUNTIME)` |
| Logging all arguments everywhere | Passwords and tokens in logs | Exclude sensitive methods; log ids only |
| Old starter name | `spring-boot-starter-aop` not found for Boot 4 | `spring-boot-starter-aspectj` |

## 14. Terms Explained

| Term | Meaning |
|---|---|
| Cross-cutting concern | Behaviour needed in many places (logging, security, transactions) |
| AOP | Programming style that puts such concerns in separate modules |
| Aspect | A class containing advice and pointcuts |
| Join point | A place advice could run; in Spring, a method execution on a bean |
| Pointcut | Expression that selects join points |
| Advice | Code run at a join point: before, after returning, after throwing, after, around |
| `ProceedingJoinPoint` | Handle in `@Around` advice; `proceed()` calls the real method |
| Proxy | Generated wrapper that runs advice and then delegates |
| CGLIB / JDK proxy | Subclass-based / interface-based proxy |
| Weaving | Linking aspects with code: runtime, compile time or load time |
| AspectJ | The full AOP framework whose annotations Spring AOP uses |
| Self-invocation | A bean calling its own method, bypassing the proxy |

## 15. Weekly Build - Observability Aspects

**Requirements:**
1. Add `spring-boot-starter-aspectj`, `@LogExecutionTime` and `PerformanceAspect`; time `list` and `search`.
2. Add `AuditAspect` for create/update/delete with the signed-in user.
3. Add a `@Around` aspect for every `@RestController` method that logs `METHOD /path -> status in N ms`, using `RequestContextHolder` for the request.
4. Write `AspectsTest` and `SelfInvocationTest`; make them pass.
5. Bonus: a `@RateLimited(perMinute = 10)` annotation whose aspect throws a 429 exception when a user calls too often (an in-memory map is fine; week 3 moves it to Redis).

**Checklist:**
- [ ] The service classes contain no logging or timing code
- [ ] You can explain why `buildTwice()` isn't timed
- [ ] Your aspects never log passwords or tokens
- [ ] All tests pass

## 16. Interview Questions

1. **What is AOP and why use it?** Modularising cross-cutting concerns (logging, security, transactions) so they're written once and applied declaratively.
2. **Join point vs pointcut vs advice?** A possible interception point / an expression selecting some of them / the code that runs there.
3. **How does Spring implement AOP?** Runtime proxies (CGLIB subclasses by default in Boot, or JDK interface proxies) wrapping matching beans.
4. **Name the advice types.** Before, AfterReturning, AfterThrowing, After (finally), Around.
5. **Why doesn't `@Transactional` work when called from the same class?** Self-invocation bypasses the proxy, so the transaction advice never runs.
6. **Spring AOP vs AspectJ?** Spring AOP is proxy-based, method-level on beans only; AspectJ weaves bytecode and can advise anything, including private methods and constructors.
7. **What is weaving?** Linking aspects with target code: at compile time, load time or runtime.
8. **How do you control the order of aspects?** `@Order` (or `Ordered`); lower values wrap outermost.
9. **Which Spring features are built on AOP?** Transactions, caching, async, method security, retry, observability annotations.
10. **When should you avoid AOP?** For business logic, one-off code, or when a dedicated framework feature exists.

## 17. Cheat Sheet

```text
DEP        spring-boot-starter-aspectj   (Boot 3 name: spring-boot-starter-aop)
ASPECT     @Aspect @Component @Order(n)  class X { ... }
POINTCUT   @Pointcut("execution(public * com.x.service..*(..))") void svc() {}
           within(com.x..*)  @annotation(com.x.Timed)  @within(Service)  bean(*Service)  args(Long,..)
           combine: a() && (b() || !c())
ADVICE     @Before  @AfterReturning(returning="r")  @AfterThrowing(throwing="ex")  @After
           @Around → Object a(ProceedingJoinPoint jp) throws Throwable { return jp.proceed(); }
BIND       @Around("@annotation(t)") a(ProceedingJoinPoint jp, Timed t)
INFO       jp.getSignature().toShortString()  jp.getArgs()  jp.getTarget()
PROXY      CGLIB subclass by default: no final classes/methods; public calls through the proxy only
TRAP       this.method() → no advice (also @Transactional, @Cacheable, @Async)
ORDER      lower @Order = outer
TEST       @ExtendWith(OutputCaptureExtension.class) + CapturedOutput   AopUtils.isAopProxy(bean)
```
