---
mdx:
  format: md
---

# Week 2 - Transactions in Depth

> **Goal of this week:** go beyond "put `@Transactional` on the service". Control what joins or starts a transaction, decide what rolls back, understand isolation levels, and stop two users from overwriting each other or selling the same last copy, with optimistic and pessimistic locking measured under real concurrency.
>
> **Prerequisites:** [Week 1](01_Week_1_Aspect_Oriented_Programming.md): `@Transactional` is an aspect on a proxy.
>
> Previous: [Week 1 - AOP](01_Week_1_Aspect_Oriented_Programming.md) · Next: [Week 3 - Caching With Redis](03_Week_3_Caching_With_Redis.md)

## Table of Contents
1. [Quick Recap - What a Transaction Guarantees](#1-quick-recap---what-a-transaction-guarantees)
2. [How Transactional Works](#2-how-transactional-works)
3. [Propagation](#3-propagation)
4. [Rollback Rules](#4-rollback-rules)
5. [The Rollback-Only Trap](#5-the-rollback-only-trap)
6. [Isolation Levels](#6-isolation-levels)
7. [The Lost Update Problem](#7-the-lost-update-problem)
8. [Optimistic Locking With Version](#8-optimistic-locking-with-version)
9. [Pessimistic Locking](#9-pessimistic-locking)
10. [Twenty Buyers, Five Copies - Measured](#10-twenty-buyers-five-copies---measured)
11. [Retrying Conflicts With Spring 7 Retryable](#11-retrying-conflicts-with-spring-7-retryable)
12. [REQUIRES_NEW and the Connection Pool](#12-requires_new-and-the-connection-pool)
13. [Programmatic Transactions - TransactionTemplate](#13-programmatic-transactions---transactiontemplate)
14. [Events After Commit](#14-events-after-commit)
15. [The Complete Code](#15-the-complete-code)
16. [Common Mistakes](#16-common-mistakes)
17. [Terms Explained](#17-terms-explained)
18. [Weekly Build - Safe Checkout](#18-weekly-build---safe-checkout)
19. [Interview Questions](#19-interview-questions)
20. [Cheat Sheet](#20-cheat-sheet)

---

## 1. Quick Recap - What a Transaction Guarantees

**ACID:**

| Letter | Guarantee | Bookstore example |
|---|---|---|
| **A**tomic | All or nothing | Order saved *and* stock reduced, or neither |
| **C**onsistent | Rules (constraints) hold before and after | Stock never negative, ISBN unique |
| **I**solated | Concurrent transactions don't see each other's half-done work (to a chosen degree) | Two buyers don't both see "1 left" and both buy it |
| **D**urable | Committed data survives crashes | A paid order stays paid |

Atomicity and durability come from the database. **Isolation is where application developers make mistakes**, and most of this week is about it.

## 2. How Transactional Works

`@Transactional` is an `@Around` aspect (week 1). The proxy, roughly:

```java
TransactionStatus tx = transactionManager.getTransaction(definition);  // begin, or join an existing one
try {
    Object result = method.proceed();
    transactionManager.commit(tx);                                     // flush Hibernate changes, COMMIT
    return result;
} catch (RuntimeException | Error e) {
    transactionManager.rollback(tx);                                   // ROLLBACK
    throw e;
}
```

The transaction is bound to the **current thread**. Everything that thread does with the same `DataSource` while it's open joins it. Consequences:
- Self-invocation skips it (week 1, section 10).
- A new thread (`@Async`, `CompletableFuture.supplyAsync`, an executor) does **not** share it.
- Only `public` methods called through the proxy are transactional.

## 3. Propagation

**Propagation** answers: *"a transaction is already running; what should this method do?"*

| Propagation | If a transaction exists | If none exists | Use |
|---|---|---|---|
| `REQUIRED` (default) | Join it | Start one | Almost everything |
| `REQUIRES_NEW` | **Pause** it and start a separate one | Start one | Audit logs and other work that must commit even if the caller fails |
| `SUPPORTS` | Join it | Run without | Reads that don't care |
| `MANDATORY` | Join it | **Throw** | "Must be called inside a transaction" (internal helpers) |
| `NOT_SUPPORTED` | Pause it, run without | Run without | Slow non-database work you don't want inside a transaction |
| `NEVER` | **Throw** | Run without | Rare |
| `NESTED` | Savepoint inside it | Start one | Partial rollback. Works with JDBC (`DataSourceTransactionManager`); `JpaTransactionManager` doesn't support it by default |

**Joining** means sharing fate: if any participant fails, the whole transaction rolls back.

The project's audit service uses `REQUIRES_NEW`:

```java
package com.example.bookstore.service;

import com.example.bookstore.entity.AuditLog;
import com.example.bookstore.repository.AuditLogRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class AuditLogService {

    private final AuditLogRepository logs;

    /**
     * REQUIRES_NEW pauses the caller's transaction and runs in a fresh one that commits on its own.
     * The audit row is kept even if the caller later rolls back: we want a record of failed attempts too.
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void record(String action, String detail) {
        logs.save(new AuditLog(action, detail));
    }
}
```

Tested: a method renames a book, records an audit row, then throws. The rename is rolled back, **but the audit row is kept**, because it committed in its own transaction:

```java
@Transactional
public void renameThenFail(Long id, String title) {
    books.findById(id).orElseThrow().setTitle(title);
    audit.record("RENAME", "book " + id);          // REQUIRES_NEW: commits on its own
    throw new IllegalStateException("payment service down");
}
// after the call: title unchanged, RENAME audit count + 1
```

## 4. Rollback Rules

By default Spring rolls back for **unchecked** exceptions (`RuntimeException`, `Error`) and **commits** for checked exceptions (`Exception`, `IOException`…). The rule comes from old EJB conventions, and it surprises almost everyone. Verified in the project's tests:

```java
@Transactional
public void renameThenCheckedFailure(Long id, String title) throws Exception {
    books.findById(id).orElseThrow().setTitle(title);
    throw new Exception("checked: no rollback by default!");
}
// result: the new title IS saved, even though the method threw

@Transactional(rollbackFor = Exception.class)
public void renameThenCheckedFailureWithRollbackFor(Long id, String title) throws Exception { ... }
// result: rolled back
```

Options: `rollbackFor = X.class`, `noRollbackFor = Y.class` (for example, a "not found" that shouldn't undo earlier work). Most Spring code avoids the question by using unchecked domain exceptions, as this project does.

## 5. The Rollback-Only Trap

An inner `@Transactional` method (propagation `REQUIRED`) throws. Its proxy marks the **shared** transaction *rollback-only* before the exception reaches you. Catching the exception doesn't undo that mark. When the outer method finishes "successfully", Spring can't commit:

```java
@Transactional
public void swallowInnerFailure(InventoryService inventory, Long id) {
    books.findById(id).orElseThrow().setTitle("Changed");
    try {
        inventory.sellOptimistic(id, 1_000);          // @Transactional, throws "Not enough stock"
    } catch (DuplicateResourceException ignored) {
        // "it's fine, carry on"
    }
}
```

Real result:

```text
org.springframework.transaction.UnexpectedRollbackException:
    Transaction silently rolled back because it has been marked as rollback-only
```

and the title change is gone. Fixes:
- Don't catch-and-continue across transactional calls. Check first (`if (stock < qty) …`) instead of using exceptions for flow.
- If the inner work really is independent, give it `REQUIRES_NEW` so its failure doesn't doom the outer transaction.
- Mark expected exceptions with `noRollbackFor` on the inner method.

## 6. Isolation Levels

**Isolation** decides how much concurrent transactions see of each other. Weaker isolation is faster and allows these anomalies:

| Anomaly | What happens |
|---|---|
| **Dirty read** | You read another transaction's uncommitted change, which it then rolls back |
| **Non-repeatable read** | You read a row twice in one transaction and get different values (someone committed in between) |
| **Phantom read** | You run the same query twice and get extra or missing rows |
| **Lost update** | Two transactions read the same value, both write; one write silently disappears (section 7) |

| Level | Dirty | Non-repeatable | Phantom | Default in |
|---|---|---|---|---|
| `READ_UNCOMMITTED` | possible | possible | possible | - |
| `READ_COMMITTED` | prevented | possible | possible | PostgreSQL, Oracle, SQL Server, H2 |
| `REPEATABLE_READ` | prevented | prevented | possible in the standard (InnoDB prevents most) | **MySQL InnoDB** |
| `SERIALIZABLE` | prevented | prevented | prevented | - |

```java
@Transactional(isolation = Isolation.SERIALIZABLE)   // rarely: slowest, more deadlocks and retries
```

`Isolation.DEFAULT` (the default) means "whatever the database uses". **No standard isolation level except `SERIALIZABLE` prevents lost updates in a read-then-write flow on every database.** That's why applications use explicit locking for things like stock and balances.

## 7. The Lost Update Problem

Two admins edit the same book at once:

```text
Alice reads stock = 10           Bob reads stock = 10
Alice sets stock = 9, saves
                                 Bob sets stock = 5, saves     ← Alice's change is gone
```

Nothing failed and nothing was logged. The data is just wrong. Two cures: detect it (optimistic) or prevent it (pessimistic).

## 8. Optimistic Locking With Version

**Idea:** assume conflicts are rare. Don't lock anything; instead, detect a conflict when saving.

```java
@Version
private Long version;      // in Book
```

Hibernate now writes every update as:

```sql
update books set ..., stock=?, version=1 where id=? and version=0
```

If someone else already moved the version to 1, the `where` matches **0 rows**, and Spring throws `ObjectOptimisticLockingFailureException`. The project's test reproduces Alice and Bob exactly:

```java
Book aliceCopy = tx.execute(s -> books.findById(id).orElseThrow());   // both read version 0
Book bobCopy   = tx.execute(s -> books.findById(id).orElseThrow());
aliceCopy.setStock(9);
tx.executeWithoutResult(s -> books.save(aliceCopy));                  // version 0 → 1
bobCopy.setStock(5);
assertThatThrownBy(() -> tx.executeWithoutResult(s -> books.save(bobCopy)))
        .isInstanceOf(ObjectOptimisticLockingFailureException.class);
// stock is 9: Bob didn't overwrite Alice
```

Turn it into a useful HTTP answer in the global handler:

```java
@ExceptionHandler(ObjectOptimisticLockingFailureException.class)
public ResponseEntity<ApiError> conflict(ObjectOptimisticLockingFailureException ex, HttpServletRequest req) {
    return build(HttpStatus.CONFLICT, "This book was changed by someone else. Reload it and try again.", req);
}
```

**Across HTTP requests:** include `version` in the response DTO and require it in update requests (or as an `If-Match` ETag header), so a client editing a stale copy gets 409 instead of overwriting newer data.

| Optimistic is good for | Not good for |
|---|---|
| Edits that rarely collide (profiles, book details) | Hot rows many users change at once (the last copies of a bestseller) |

## 9. Pessimistic Locking

**Idea:** assume conflicts happen. Lock the row when reading it; others wait.

```java
@Lock(LockModeType.PESSIMISTIC_WRITE)
@Query("select b from Book b where b.id = :id")
Optional<Book> findByIdForUpdate(@Param("id") Long id);     // SELECT ... FOR UPDATE
```

The lock lasts **until the transaction ends**, so keep those transactions short: no HTTP calls, no emails, nothing slow while holding it.

| Lock mode | SQL (typical) | Others can |
|---|---|---|
| `PESSIMISTIC_READ` | `FOR SHARE` | Read-lock too, but not write |
| `PESSIMISTIC_WRITE` | `FOR UPDATE` | Neither lock nor write; they wait |
| `PESSIMISTIC_FORCE_INCREMENT` | `FOR UPDATE` + version bump | Same, and optimistic readers see a change |

Waiting has limits: the database gives up after a **lock timeout** (MySQL InnoDB: `innodb_lock_wait_timeout`, 50 s by default). H2 gives up much sooner by default, so the project's dev URL raises it: `jdbc:h2:mem:bookstore;LOCK_TIMEOUT=10000`. Before that change, the race below failed with `CannotAcquireLockException`. You can also set a timeout per query with `@QueryHints(@QueryHint(name = "jakarta.persistence.lock.timeout", value = "3000"))`.

**Deadlocks:** transaction A locks book 1 then wants book 2; B locks book 2 then wants book 1. The database kills one of them. Always lock rows in the same order (for example, by id) and keep transactions short.

## 10. Twenty Buyers, Five Copies - Measured

The project's test starts 20 threads at the same instant, each buying 1 copy of a book with 5 in stock:

```java
package com.example.bookstore.service;

import com.example.bookstore.entity.Book;
import com.example.bookstore.exception.DuplicateResourceException;
import com.example.bookstore.exception.ResourceNotFoundException;
import com.example.bookstore.repository.BookRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Selling copies: two ways to stop two buyers taking the same last copy. */
@Service
@RequiredArgsConstructor
public class InventoryService {

    private final BookRepository books;

    /** Optimistic: read without locking; @Version makes a conflicting UPDATE fail at commit. */
    @Transactional
    public void sellOptimistic(Long bookId, int qty) {
        Book b = books.findById(bookId).orElseThrow(() -> new ResourceNotFoundException("Book", bookId));
        take(b, qty);
    }

    /** Pessimistic: lock the row first; other buyers wait their turn. */
    @Transactional
    public void sellPessimistic(Long bookId, int qty) {
        Book b = books.findByIdForUpdate(bookId).orElseThrow(() -> new ResourceNotFoundException("Book", bookId));
        take(b, qty);
    }

    private void take(Book b, int qty) {
        // No REQUIRES_NEW audit call in here: under load it needs a second connection per buyer
        // and can exhaust the pool (see week 2, "REQUIRES_NEW and the connection pool").
        if (b.getStock() < qty) {
            throw new DuplicateResourceException("Not enough stock");   // 409
        }
        b.setStock(b.getStock() - qty);                                // written at commit (dirty checking)
    }
}
```

Real results from two runs:

```text
run 1  optimistic:              sold=4 conflicts=16 outOfStock=0  stockLeft=1
       pessimistic:             sold=5 conflicts=0  outOfStock=15 stockLeft=0
       optimistic + @Retryable: sold=5 conflicts=0  outOfStock=15 stockLeft=0
run 2  optimistic:              sold=3 conflicts=17 outOfStock=0  stockLeft=2
       pessimistic:             sold=5 conflicts=0  outOfStock=15 stockLeft=0
       optimistic + @Retryable: sold=5 conflicts=0  outOfStock=15 stockLeft=0
```

- **No one oversold**, in any mode. That's the point of both techniques.
- **Optimistic alone** turned most buyers away with a conflict even though copies were left: correct data, poor experience under contention. The numbers vary from run to run.
- **Pessimistic** made buyers queue: exactly 5 sold, the other 15 got a clear "out of stock".
- **Optimistic + retry** reached the same result as pessimistic, without holding locks.

The atomic `UPDATE … SET stock = stock - :qty WHERE id = :id AND stock >= :qty` from the 0-to-1 course is a third option: one statement, no read, no lock held across Java code. It's often the best for simple counters.

## 11. Retrying Conflicts With Spring 7 Retryable

Spring Framework 7 has retries built in (`org.springframework.resilience`); no extra library is needed:

```java
package com.example.bookstore.service;

import lombok.RequiredArgsConstructor;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.resilience.annotation.Retryable;
import org.springframework.stereotype.Service;

/**
 * Retries optimistic conflicts. It's a separate bean on purpose: each retry must call
 * InventoryService through its proxy, so every attempt runs in a NEW transaction.
 */
@Service
@RequiredArgsConstructor
public class RetryingInventory {

    private final InventoryService inventory;

    @Retryable(includes = ObjectOptimisticLockingFailureException.class,
               maxRetries = 20, delay = 5, jitter = 5, multiplier = 1.5, maxDelay = 100)
    public void sell(Long bookId, int qty) {
        inventory.sellOptimistic(bookId, qty);
    }
}
```

Switch it on once with `@EnableResilientMethods` on a configuration class (the project puts it on `AppConfig`).

**Why a separate bean?** The retry must wrap the transaction, not sit inside it. A retry inside the same transaction would reuse the same stale data and the same doomed transaction. Calling `InventoryService` through its proxy gives every attempt a fresh transaction and a fresh read.

`jitter` adds randomness to the delay, so 16 conflicting threads don't all retry at the same millisecond and collide again. Week 8 covers Resilience4j for retries around remote calls.

## 12. REQUIRES_NEW and the Connection Pool

The first version of `InventoryService` called the `REQUIRES_NEW` audit service inside every sale. Under the 20-thread race the test hung for 30 seconds and failed with:

```text
CannotCreateTransactionException / SQLTransientConnectionException:
HikariPool-1 - Connection is not available, request timed out after 30000ms (total=10, active=10, idle=0, waiting=12)
```

**Why:** `REQUIRES_NEW` needs a **second** database connection while the first is still held. Hikari's default pool has 10 connections. Ten buyers each held one connection and waited for a second, which no one could release: a pool deadlock.

**Rules:**
- Use `REQUIRES_NEW` sparingly and never in high-traffic paths.
- Do such work after the main transaction (an after-commit event, section 14), or asynchronously.
- Size the pool for the peak number of connections one request can hold at the same time, times concurrent requests. Or better, reduce what one request holds.

## 13. Programmatic Transactions - TransactionTemplate

When an annotation is awkward (a transaction around part of a method, in a test, or in a loop with one transaction per item), use `TransactionTemplate` (auto-configured by Boot):

```java
Book b = tx.execute(status -> books.findById(id).orElseThrow());     // returns a value
tx.executeWithoutResult(status -> books.save(b));                    // no value
tx.executeWithoutResult(status -> {
    ...
    if (problem) status.setRollbackOnly();                           // roll back without throwing
});
```

The tests in this week use it to run Alice's and Bob's transactions one after another in a single test method.

## 14. Events After Commit

**Problem:** sending a "new book!" email inside the transaction is wrong twice. If the transaction rolls back, the email already went out. And while the email is sending, the transaction holds its connection and locks.

**Fix:** publish an event, and handle it **after commit**:

```java
events.publishEvent(new BookCreatedEvent(saved.getId(), saved.getTitle()));   // in BookService.create
```

```java
package com.example.bookstore.event;

import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

@Component
@Slf4j
public class BookEventsListener {

    private final List<String> announced = Collections.synchronizedList(new ArrayList<>());

    /** Runs only after the creating transaction COMMITS. A rollback means no announcement. */
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onCreated(BookCreatedEvent e) {
        log.info("New book committed: {} ({}) - safe to email subscribers now", e.title(), e.bookId());
        announced.add(e.title());
    }

    public List<String> announced() {
        return List.copyOf(announced);
    }
}
```

Verified: a book created normally is announced (`New book committed: Test book 9780000000007 (4) - safe to email subscribers now`). A book created inside a transaction that then rolls back is neither saved nor announced.

Phases: `BEFORE_COMMIT`, `AFTER_COMMIT` (default), `AFTER_ROLLBACK`, `AFTER_COMPLETION`. Two caveats:
- After commit, the transaction is over. Database writes in the listener need their own transaction (`@Transactional(propagation = REQUIRES_NEW)` on the listener), or should go to `@Async` work.
- If the app crashes between the commit and the listener, the event is lost. For "must never be lost" messages (payments, Kafka), use the **outbox pattern** (week 6).

## 15. The Complete Code

The full test, which runs real commits and rollbacks (the test class itself is not transactional):

```java
package com.example.bookstore.tx;

import com.example.bookstore.dto.BookRequest;
import com.example.bookstore.entity.Book;
import com.example.bookstore.event.BookEventsListener;
import com.example.bookstore.exception.DuplicateResourceException;
import com.example.bookstore.repository.AuditLogRepository;
import com.example.bookstore.repository.BookRepository;
import com.example.bookstore.service.AuditLogService;
import com.example.bookstore.service.BookService;
import com.example.bookstore.service.InventoryService;
import com.example.bookstore.service.RetryingInventory;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.transaction.UnexpectedRollbackException;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.util.Set;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Real commits and rollbacks: the test itself is NOT transactional. */
@SpringBootTest
class TransactionsTest {

    /** Helper bean: @Transactional needs a proxy, so these methods live in a Spring bean. */
    static class TxDemo {
        private final BookRepository books;
        private final AuditLogService audit;

        TxDemo(BookRepository books, AuditLogService audit) {
            this.books = books;
            this.audit = audit;
        }

        @Transactional
        public void renameThenFail(Long id, String title) {
            books.findById(id).orElseThrow().setTitle(title);
            audit.record("RENAME", "book " + id);          // REQUIRES_NEW: commits on its own
            throw new IllegalStateException("payment service down");
        }

        @Transactional
        public void renameThenCheckedFailure(Long id, String title) throws Exception {
            books.findById(id).orElseThrow().setTitle(title);
            throw new Exception("checked: no rollback by default!");
        }

        @Transactional(rollbackFor = Exception.class)
        public void renameThenCheckedFailureWithRollbackFor(Long id, String title) throws Exception {
            books.findById(id).orElseThrow().setTitle(title);
            throw new Exception("checked, but rollbackFor says roll back");
        }

        /** Catches an exception from an inner @Transactional call - which already marked the transaction rollback-only. */
        @Transactional
        public void swallowInnerFailure(InventoryService inventory, Long id) {
            books.findById(id).orElseThrow().setTitle("Changed");
            try {
                inventory.sellOptimistic(id, 1_000);          // throws "Not enough stock" inside the SAME transaction
            } catch (DuplicateResourceException ignored) {
                // "it's fine, carry on" ... but the shared transaction is already doomed
            }
        }
    }

    @TestConfiguration
    static class Config {
        @Bean TxDemo txDemo(BookRepository books, AuditLogService audit) { return new TxDemo(books, audit); }
    }

    @Autowired TxDemo demo;
    @Autowired BookRepository books;
    @Autowired AuditLogRepository auditLogs;
    @Autowired InventoryService inventory;
    @Autowired RetryingInventory retrying;
    @Autowired BookService bookService;
    @Autowired BookEventsListener listener;
    @Autowired TransactionTemplate tx;

    private Long newBook(String isbn, int stock) {
        var req = new BookRequest("Test book " + isbn, isbn, new BigDecimal("100"), null, stock, "Test Author", Set.of());
        return bookService.create(req).id();
    }

    private String title(Long id) {
        return books.findById(id).orElseThrow().getTitle();
    }

    @Test
    void runtimeExceptionRollsBackButRequiresNewSurvives() {
        Long id = newBook("9780000000001", 1);
        long before = auditLogs.countByAction("RENAME");
        assertThatThrownBy(() -> demo.renameThenFail(id, "Renamed")).isInstanceOf(IllegalStateException.class);
        assertThat(title(id)).isEqualTo("Test book 9780000000001");           // rolled back
        assertThat(auditLogs.countByAction("RENAME")).isEqualTo(before + 1);    // kept
    }

    @Test
    void checkedExceptionsCommitUnlessRollbackFor() {
        Long id = newBook("9780000000002", 1);
        assertThatThrownBy(() -> demo.renameThenCheckedFailure(id, "Committed anyway")).isInstanceOf(Exception.class);
        assertThat(title(id)).isEqualTo("Committed anyway");                    // surprise: saved

        assertThatThrownBy(() -> demo.renameThenCheckedFailureWithRollbackFor(id, "Never saved")).isInstanceOf(Exception.class);
        assertThat(title(id)).isEqualTo("Committed anyway");                    // rolled back this time
    }

    @Test
    void swallowingAnInnerFailureStillRollsBack() {
        Long id = newBook("9780000000003", 1);
        assertThatThrownBy(() -> demo.swallowInnerFailure(inventory, id))
                .isInstanceOf(UnexpectedRollbackException.class)
                .hasMessageContaining("rollback-only");
        assertThat(title(id)).isEqualTo("Test book 9780000000003");
    }

    @Test
    void optimisticLockingCatchesALostUpdate() {
        Long id = newBook("9780000000004", 10);
        Book aliceCopy = tx.execute(s -> books.findById(id).orElseThrow());   // both read version 0
        Book bobCopy = tx.execute(s -> books.findById(id).orElseThrow());

        aliceCopy.setStock(9);
        tx.executeWithoutResult(s -> books.save(aliceCopy));                 // version 0 → 1
        bobCopy.setStock(5);
        assertThatThrownBy(() -> tx.executeWithoutResult(s -> books.save(bobCopy)))   // still says version 0
                .isInstanceOf(ObjectOptimisticLockingFailureException.class);
        assertThat(books.findById(id).orElseThrow().getStock()).isEqualTo(9);  // Bob didn't overwrite Alice
    }

    @Test
    void twentyBuyersFiveCopies() throws Exception {
        Long optimisticId = newBook("9780000000005", 5);
        Long pessimisticId = newBook("9780000000006", 5);

        Long retryId = newBook("9780000000009", 5);

        int[] opt = race(() -> inventory.sellOptimistic(optimisticId, 1));
        int[] pes = race(() -> inventory.sellPessimistic(pessimisticId, 1));
        int[] retry = race(() -> retrying.sell(retryId, 1));

        System.out.printf("optimistic:  sold=%d conflicts=%d outOfStock=%d stockLeft=%d%n",
                opt[0], opt[1], opt[2], books.findById(optimisticId).orElseThrow().getStock());
        System.out.printf("pessimistic: sold=%d conflicts=%d outOfStock=%d stockLeft=%d%n",
                pes[0], pes[1], pes[2], books.findById(pessimisticId).orElseThrow().getStock());

        System.out.printf("optimistic + @Retryable: sold=%d conflicts=%d outOfStock=%d stockLeft=%d%n",
                retry[0], retry[1], retry[2], books.findById(retryId).orElseThrow().getStock());

        assertThat(opt[0] + opt[1] + opt[2]).isEqualTo(20);
        assertThat(books.findById(optimisticId).orElseThrow().getStock()).isEqualTo(5 - opt[0]).isNotNegative();
        assertThat(retry[0]).isEqualTo(5);         // retries turn conflicts into sales
        assertThat(retry[2]).isEqualTo(15);
        assertThat(books.findById(retryId).orElseThrow().getStock()).isZero();
        assertThat(pes[0]).isEqualTo(5);           // every copy sold, none twice
        assertThat(pes[1]).isZero();               // nobody had to retry
        assertThat(pes[2]).isEqualTo(15);          // the rest were told "out of stock"
        assertThat(books.findById(pessimisticId).orElseThrow().getStock()).isZero();
    }

    /** 20 threads try at the same moment. Returns {sold, version conflicts, out of stock}. */
    private int[] race(Runnable buy) throws Exception {
        AtomicInteger sold = new AtomicInteger(), conflicts = new AtomicInteger(), noStock = new AtomicInteger();
        CountDownLatch go = new CountDownLatch(1);
        try (ExecutorService pool = Executors.newFixedThreadPool(20)) {
            for (int i = 0; i < 20; i++) {
                pool.submit(() -> {
                    go.await();
                    try {
                        buy.run();
                        sold.incrementAndGet();
                    } catch (ObjectOptimisticLockingFailureException e) {
                        conflicts.incrementAndGet();
                    } catch (DuplicateResourceException e) {
                        noStock.incrementAndGet();
                    }
                    return null;
                });
            }
            go.countDown();
        }   // close() waits for all tasks (Java 19+)
        return new int[]{sold.get(), conflicts.get(), noStock.get()};
    }

    @Test
    void afterCommitListenerSkipsRolledBackWork() {
        newBook("9780000000007", 1);
        assertThat(listener.announced()).contains("Test book 9780000000007");

        assertThatThrownBy(() -> tx.executeWithoutResult(s -> {
            newBook("9780000000008", 1);           // joins the outer transaction (REQUIRED)
            throw new IllegalStateException("abort");
        })).isInstanceOf(IllegalStateException.class);
        assertThat(listener.announced()).doesNotContain("Test book 9780000000008");
        assertThat(books.findByIsbn("9780000000008")).isEmpty();
    }
}
```

Also changed this week: `@Version` on `Book`, `findByIdForUpdate` in `BookRepository`, `AuditLog` + its repository, the 409 handler for optimistic conflicts, and `POST /api/books/{id}/sell?qty=` calling `sellPessimistic`.

## 16. Common Mistakes

| Mistake | Symptom | Fix |
|---|---|---|
| Expecting checked exceptions to roll back | Data saved after an error | `rollbackFor`, or unchecked exceptions |
| Catching an exception from an inner `@Transactional` call | `UnexpectedRollbackException … rollback-only` | Check instead of catch; or `REQUIRES_NEW`/`noRollbackFor` |
| `REQUIRES_NEW` in a busy path | Pool exhausted: "Connection is not available" | Move it after commit or async |
| Read-modify-write on hot rows without locking | Lost updates, overselling | `@Version`, `FOR UPDATE`, or an atomic `UPDATE` |
| Holding a pessimistic lock while calling another service | Long waits, timeouts | Lock late, commit early |
| Retry inside the transaction | Retries fail the same way | Retry outside, around a new transaction |
| Work in a new thread expecting the caller's transaction | Changes not rolled back together | Transactions are per thread |
| Email or Kafka publish inside the transaction | Messages for rolled-back data | `@TransactionalEventListener(AFTER_COMMIT)` or outbox |
| `SERIALIZABLE` everywhere "to be safe" | Slow, many deadlocks | Default isolation + targeted locking |

## 17. Terms Explained

| Term | Meaning |
|---|---|
| Propagation | What a transactional method does when a transaction already exists |
| `REQUIRES_NEW` | Suspend the current transaction and run in a new, independent one |
| Rollback-only | A transaction marked so it can only roll back |
| `UnexpectedRollbackException` | Thrown when a commit is requested on a rollback-only transaction |
| Isolation level | How much concurrent transactions can see of each other |
| Dirty / non-repeatable / phantom read | Reading uncommitted data / changed rows / changed result sets |
| Lost update | One of two concurrent writes silently overwritten |
| Optimistic locking | Detect conflicts at write time with a version column |
| Pessimistic locking | Lock rows on read (`SELECT … FOR UPDATE`) so others wait |
| Lock timeout | How long a transaction waits for a lock before failing |
| Deadlock | Two transactions each waiting for a lock the other holds |
| `TransactionTemplate` | Programmatic transaction API |
| `@TransactionalEventListener` | Event listener tied to a transaction phase (e.g. after commit) |
| Outbox pattern | Store messages in the same transaction, send them later (week 6) |

## 18. Weekly Build - Safe Checkout

**Requirements:**
1. Add `@Version` to `Book`; return 409 on conflicts; put `version` in the response DTO and check it on updates.
2. Add `AuditLogService` with `REQUIRES_NEW` and prove an audit row survives a rollback.
3. Add `findByIdForUpdate` and a `sell` endpoint that can't oversell.
4. Write the 20-buyer race test for optimistic, pessimistic and optimistic + `@Retryable`.
5. Reproduce the rollback-only trap in a test, then fix the code that caused it.
6. Publish `BookCreatedEvent` and handle it `AFTER_COMMIT`; prove a rolled-back create isn't announced.
7. Bonus: an `Order` entity with order lines; checkout reduces the stock of several books in one transaction, locking them in id order.

**Checklist:**
- [ ] No test sells more copies than exist, in any mode
- [ ] You can explain the 30-second hang in section 12
- [ ] No `REQUIRES_NEW` call is on a high-traffic path
- [ ] No slow work (HTTP, email) runs while a row lock is held

## 19. Interview Questions

1. **What is transaction propagation? Name the common types.** Behaviour when a transaction exists: REQUIRED (join or create), REQUIRES_NEW (suspend and create), SUPPORTS, MANDATORY, NOT_SUPPORTED, NEVER, NESTED.
2. **Which exceptions roll back by default?** Unchecked exceptions and errors; checked exceptions commit unless `rollbackFor` says otherwise.
3. **What causes `UnexpectedRollbackException`?** An inner participant marked the shared transaction rollback-only, but the outer code tried to commit, usually after catching the inner exception.
4. **Explain the isolation levels and the anomalies each prevents.** READ_UNCOMMITTED (none), READ_COMMITTED (dirty reads), REPEATABLE_READ (also non-repeatable reads), SERIALIZABLE (also phantoms).
5. **Default isolation of MySQL and PostgreSQL?** InnoDB: REPEATABLE_READ; PostgreSQL: READ_COMMITTED.
6. **Optimistic vs pessimistic locking?** A version check at write time (no locks, conflicts need a retry) vs row locks at read time (others wait; risk of contention and deadlocks).
7. **How does `@Version` work?** Hibernate adds `where version = ?` and increments it; 0 rows updated means a conflict exception.
8. **Why can `REQUIRES_NEW` exhaust a connection pool?** Each call holds a second connection while the outer one stays open; enough concurrent callers deadlock the pool.
9. **How do you run code only after a successful commit?** `@TransactionalEventListener(phase = AFTER_COMMIT)` or `TransactionSynchronization.afterCommit`.
10. **Why must a retry wrap the transaction rather than run inside it?** Each attempt needs a fresh transaction and fresh data; inside, it reuses the failed state.

## 20. Cheat Sheet

```text
ANNOTATION  @Transactional(propagation=REQUIRED, isolation=DEFAULT, readOnly=false,
                           rollbackFor=…, noRollbackFor=…, timeout=…)
PROPAGATION REQUIRED · REQUIRES_NEW (2nd connection!) · SUPPORTS · MANDATORY · NOT_SUPPORTED · NEVER · NESTED (JDBC)
ROLLBACK    RuntimeException/Error → rollback · checked → COMMIT unless rollbackFor
TRAP        catching an inner @Transactional exception → UnexpectedRollbackException (rollback-only)
ISOLATION   READ_UNCOMMITTED < READ_COMMITTED (PG) < REPEATABLE_READ (MySQL) < SERIALIZABLE
OPTIMISTIC  @Version Long version → ObjectOptimisticLockingFailureException → 409 / retry
PESSIMISTIC @Lock(PESSIMISTIC_WRITE) @Query("select b from Book b where b.id=:id")  → SELECT … FOR UPDATE
ATOMIC      @Modifying update … set stock = stock - :q where id=:id and stock >= :q
RETRY       @EnableResilientMethods + @Retryable(includes=X.class, maxRetries=…, delay=…, jitter=…)  (Spring 7)
            on a SEPARATE bean around the transactional call
PROGRAMMATIC tx.execute(s -> …)  tx.executeWithoutResult(s -> …)  s.setRollbackOnly()
AFTER COMMIT publishEvent(e) + @TransactionalEventListener(phase = AFTER_COMMIT)
H2 TESTS    jdbc:h2:mem:x;LOCK_TIMEOUT=10000
```
