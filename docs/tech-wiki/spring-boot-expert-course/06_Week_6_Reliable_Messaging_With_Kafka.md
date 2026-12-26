---
mdx:
  format: md
---

# Week 6 - Reliable Messaging With Kafka

> **Goal of this week:** make the event flow from week 5 survive real failures. No lost events when the app crashes or Kafka is down (transactional outbox). No double effects when a message arrives twice (idempotent consumer). Temporary errors retried without blocking everything else (retry topics), and messages that can never succeed parked where a person can look at them (dead-letter topics). Then sagas: how a multi-service operation is undone without a distributed transaction.
>
> **Prerequisites:** [Week 5](05_Week_5_Kafka_Fundamentals.md). Week 2 (transactions) and week 4 (`@Scheduled`).
>
> Previous: [Week 5 - Kafka Fundamentals](05_Week_5_Kafka_Fundamentals.md) · Next: [Week 7 - Microservices With Spring Cloud](07_Week_7_Microservices_With_Spring_Cloud.md)

## Table of Contents
1. [What Can Go Wrong](#1-what-can-go-wrong)
2. [Delivery Guarantees](#2-delivery-guarantees)
3. [The Dual-Write Problem](#3-the-dual-write-problem)
4. [Transactional Outbox - Writing](#4-transactional-outbox---writing)
5. [Transactional Outbox - Relaying](#5-transactional-outbox---relaying)
6. [Idempotent Consumers](#6-idempotent-consumers)
7. [Blocking Retries and the Default Error Handler](#7-blocking-retries-and-the-default-error-handler)
8. [Non-Blocking Retries - Retry Topics](#8-non-blocking-retries---retry-topics)
9. [Dead-Letter Topics](#9-dead-letter-topics)
10. [Poison Pills](#10-poison-pills)
11. [Exactly-Once in Kafka](#11-exactly-once-in-kafka)
12. [Sagas](#12-sagas)
13. [Testing Failure](#13-testing-failure)
14. [Common Mistakes](#14-common-mistakes)
15. [Terms Explained](#15-terms-explained)
16. [Weekly Build - Unbreakable Bookstore Events](#16-weekly-build---unbreakable-bookstore-events)
17. [Interview Questions](#17-interview-questions)
18. [Cheat Sheet](#18-cheat-sheet)

---

## 1. What Can Go Wrong

| Failure | Without this week | With this week |
|---|---|---|
| App crashes right after the database commit, before sending to Kafka | Event lost forever | Outbox row is still there; sent after restart |
| Kafka is down for 10 minutes | Events lost (`max.block.ms` expires) | Outbox rows wait; sent in order when Kafka is back |
| Consumer crashes after handling a message, before committing the offset | Handled twice (e.g. two ledger rows) | Second copy recognised and skipped |
| Email provider is down for a minute | Message logged and skipped after 2 quick retries | Retried after 200 ms, 400 ms, 800 ms, then parked |
| A message is invalid JSON | Every consumer fails on it | Each group parks it in a dead-letter topic and continues |
| Step 3 of a multi-service order fails | Steps 1-2 stay done | A saga runs compensating steps |

## 2. Delivery Guarantees

| Guarantee | Meaning | How |
|---|---|---|
| At-most-once | Never twice, maybe never | Commit offsets *before* processing |
| **At-least-once** | Never lost, maybe twice | Commit offsets *after* processing (Spring's default) |
| Exactly-once | Once, and only once | Only within Kafka (section 11), or at-least-once + idempotent effects |

The practical rule: **design for at-least-once and make every effect idempotent.** That combination gives "effectively once" everywhere, including databases, emails and other services, where Kafka's own exactly-once can't reach.

## 3. The Dual-Write Problem

Week 5 wrote to two systems, the database and Kafka, one after the other. There's no transaction spanning both, so there are always moments where one has succeeded and the other hasn't:

```mermaid
sequenceDiagram
    participant A as App
    participant D as Database
    participant K as Kafka
    A->>D: INSERT book, COMMIT
    Note over A: crash here, or Kafka unreachable
    A--xK: send BOOK_CREATED (never happens)
    Note over D,K: database has the book, Kafka never hears of it
```

Sending first and committing second is no better: then Kafka may announce a book the database rolled back. The fix is to make it **one** write.

## 4. Transactional Outbox - Writing

Write the event to an **outbox table in the same database transaction** as the business change. Either both are committed or neither is.

```java
package com.example.bookstore.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

/** A message waiting to be sent to Kafka, saved in the same transaction as the change it describes. */
@Entity
@Table(name = "outbox_events", indexes = @Index(name = "ix_outbox_unpublished", columnList = "publishedAt, id"))
@Getter
@Setter
@NoArgsConstructor
public class OutboxEvent {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;                  // increasing: the relay sends in this order

    @Column(nullable = false, unique = true, length = 36)
    private String eventId;           // UUID, travels with the message

    @Column(nullable = false)
    private String topic;

    @Column(name = "message_key", nullable = false)
    private String key;

    @Column(nullable = false, length = 4000)
    private String payload;           // the JSON that will be sent

    @Column(nullable = false)
    private Instant createdAt = Instant.now();

    private Instant publishedAt;      // null until Kafka has acknowledged it

    private int attempts;

    public OutboxEvent(String eventId, String topic, String key, String payload) {
        this.eventId = eventId;
        this.topic = topic;
        this.key = key;
        this.payload = payload;
    }
}
```

The publisher from week 5 no longer talks to Kafka. It writes outbox rows:

```java
package com.example.bookstore.messaging;

import com.example.bookstore.entity.OutboxEvent;
import com.example.bookstore.event.BookCreatedEvent;
import com.example.bookstore.event.BookSoldEvent;
import com.example.bookstore.repository.OutboxRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

import java.time.Instant;
import java.util.UUID;

/**
 * Transactional outbox, step 1: write the message to the outbox table INSIDE the business transaction.
 * The book and its event are committed together, or neither is. OutboxRelay sends it to Kafka afterwards.
 */
@Component
@RequiredArgsConstructor
@ConditionalOnBooleanProperty(name = "bookstore.kafka.enabled", matchIfMissing = true)
public class BookEventPublisher {

    private final OutboxRepository outbox;
    private final JsonMapper json;

    @EventListener                                     // runs synchronously, in the caller's transaction
    @Transactional(propagation = Propagation.MANDATORY) // fail loudly if there isn't one
    public void onCreated(BookCreatedEvent e) {
        save(new BookEvent(newId(), BookEvent.CREATED, e.bookId(), e.title(), null, null, Instant.now()));
    }

    @EventListener
    @Transactional(propagation = Propagation.MANDATORY)
    public void onSold(BookSoldEvent e) {
        save(new BookEvent(newId(), BookEvent.SOLD, e.bookId(), null, e.quantity(), e.stockLeft(), Instant.now()));
    }

    private void save(BookEvent event) {
        outbox.save(new OutboxEvent(event.eventId(), KafkaConfig.BOOK_EVENTS,
                String.valueOf(event.bookId()), json.writeValueAsString(event)));
    }

    private static String newId() {
        return UUID.randomUUID().toString();
    }
}
```

- A plain `@EventListener` runs **synchronously, inside the caller's transaction** (unlike week 5's `AFTER_COMMIT` listener, which ran after it).
- `Propagation.MANDATORY` makes publishing without a transaction an error instead of a silent auto-commit.
- `BookEvent` gained an `eventId`. Adding a field is a compatible change: old consumers ignore it. Consumers use it to detect duplicates (section 6).

Verified: when something later in the same transaction fails, there's no outbox row:

```java
assertThatThrownBy(() -> tx.executeWithoutResult(status -> {
    books.create(new BookRequest("Never Sold", ...));
    throw new IllegalStateException("payment failed");   // something later in the same transaction fails
})).hasMessage("payment failed");
assertThat(outbox.count()).isEqualTo(before);
```

## 5. Transactional Outbox - Relaying

A scheduled job (week 4) sends waiting rows to Kafka and marks them sent:

```java
package com.example.bookstore.messaging;

import com.example.bookstore.entity.OutboxEvent;
import com.example.bookstore.repository.OutboxRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

import java.time.Instant;
import java.util.concurrent.TimeUnit;

/**
 * Transactional outbox, step 2: send waiting messages to Kafka, oldest first, and mark them sent.
 * If the app crashes between "sent" and "marked", the message is sent again: at-least-once,
 * which is why every event has an id and consumers ignore ids they've already handled.
 */
@Component
@RequiredArgsConstructor
@Slf4j
@ConditionalOnBooleanProperty(name = "bookstore.kafka.enabled", matchIfMissing = true)
public class OutboxRelay {

    private final OutboxRepository outbox;
    private final KafkaTemplate<String, BookEvent> kafka;
    private final JsonMapper json;

    @Scheduled(fixedDelayString = "${bookstore.outbox.poll-ms:500}")
    public void relay() {
        for (OutboxEvent row : outbox.findTop100ByPublishedAtIsNullOrderByIdAsc()) {
            try {
                BookEvent event = json.readValue(row.getPayload(), BookEvent.class);
                var meta = kafka.send(row.getTopic(), row.getKey(), event)
                        .get(10, TimeUnit.SECONDS)               // wait for Kafka's acknowledgement
                        .getRecordMetadata();
                row.setPublishedAt(Instant.now());
                outbox.save(row);
                log.info("Relayed {} {} for book {} to partition {} at offset {}",
                        event.type(), row.getEventId(), row.getKey(), meta.partition(), meta.offset());
            } catch (Exception e) {
                row.setAttempts(row.getAttempts() + 1);
                outbox.save(row);
                log.warn("Kafka unavailable, outbox event {} stays queued (attempt {}): {}",
                        row.getEventId(), row.getAttempts(), e.getMessage());
                return;   // stop here so later events don't overtake this one; try again next run
            }
        }
    }
}
```

```yaml
bookstore:
  outbox:
    poll-ms: 500        # optional; how often the relay looks for new rows
```

A row's life, from the test:

```text
outbox row 5 eventId=2ad07046-... publishedAt=null
after relay: publishedAt=2026-12-25T22:36:18.998814Z
```

Design decisions in the relay:
- **Wait for the acknowledgement** (`.get(10, SECONDS)`) before marking the row published.
- **Stop at the first failure.** If row 7 can't be sent, rows 8 and 9 wait. Otherwise a later "sold" could overtake an earlier "created". The unit test checks this with a mock Kafka that fails once:

```java
package com.example.bookstore.messaging;

import com.example.bookstore.entity.OutboxEvent;
import com.example.bookstore.repository.OutboxRepository;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.apache.kafka.clients.producer.RecordMetadata;
import org.apache.kafka.common.TopicPartition;
import org.junit.jupiter.api.Test;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.support.SendResult;
import tools.jackson.databind.json.JsonMapper;

import java.time.Instant;
import java.util.List;
import java.util.concurrent.CompletableFuture;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

/** No broker: Kafka is a mock that fails first, then works. */
class OutboxRelayTest {

    final OutboxRepository outbox = mock(OutboxRepository.class);
    @SuppressWarnings("unchecked")
    final KafkaTemplate<String, BookEvent> kafka = mock(KafkaTemplate.class);
    final JsonMapper json = JsonMapper.builder().build();
    final OutboxRelay relay = new OutboxRelay(outbox, kafka, json);

    @Test
    void aFailedSendStaysQueuedAndBlocksLaterEventsUntilKafkaIsBack() {
        var first = row("e-1", 1L);
        var second = row("e-2", 2L);
        when(outbox.findTop100ByPublishedAtIsNullOrderByIdAsc()).thenReturn(List.of(first, second));
        when(kafka.send(anyString(), anyString(), any(BookEvent.class)))
                .thenReturn(CompletableFuture.failedFuture(new RuntimeException("broker not available")))
                .thenReturn(ok()).thenReturn(ok());

        relay.relay();   // Kafka down
        assertThat(first.getPublishedAt()).isNull();
        assertThat(first.getAttempts()).isEqualTo(1);
        assertThat(second.getPublishedAt()).isNull();
        verify(kafka, times(1)).send(anyString(), anyString(), any(BookEvent.class));   // second not even tried

        relay.relay();   // Kafka back
        assertThat(first.getPublishedAt()).isNotNull();
        assertThat(second.getPublishedAt()).isNotNull();
    }

    private OutboxEvent row(String eventId, Long bookId) {
        var e = new BookEvent(eventId, BookEvent.SOLD, bookId, null, 1, 5, Instant.now());
        return new OutboxEvent(eventId, KafkaConfig.BOOK_EVENTS, String.valueOf(bookId), json.writeValueAsString(e));
    }

    private static CompletableFuture<SendResult<String, BookEvent>> ok() {
        var meta = new RecordMetadata(new TopicPartition(KafkaConfig.BOOK_EVENTS, 0), 0, 0, 0, 0, 0);
        return CompletableFuture.completedFuture(new SendResult<>(new ProducerRecord<>(KafkaConfig.BOOK_EVENTS, "k", null), meta));
    }
}
```

- **At-least-once.** A crash after Kafka acknowledged but before `publishedAt` is saved means the row is sent again. Duplicates are expected, and consumers handle them.

**In production, also:**
- **Several instances:** each relay must take different rows. Use `SELECT … FOR UPDATE SKIP LOCKED` (PostgreSQL, MySQL 8) or a ShedLock-style lock (week 4) so only one instance relays.
- **Cleanup:** delete published rows after a few days with another scheduled job.
- **Alerting:** alert when `countByPublishedAtIsNull()` keeps growing.
- **Alternative: change data capture (CDC).** Tools such as Debezium read the database's transaction log and publish outbox rows to Kafka, with no polling code in the app.

## 6. Idempotent Consumers

An operation is **idempotent** if doing it twice has the same effect as doing it once. "Set stock to 5" is idempotent; "add a ledger row" is not.

The sales ledger records every sale, so it must ignore copies:

```java
package com.example.bookstore.entity;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;

import java.time.Instant;

/** "Consumer X has handled event Y." The primary key makes a second insert fail. */
@Entity
@Table(name = "processed_events")
@Getter
@NoArgsConstructor
public class ProcessedEvent {

    @Id
    private String id;               // consumer name + ":" + event id

    private Instant processedAt = Instant.now();

    public ProcessedEvent(String consumer, String eventId) {
        this.id = consumer + ":" + eventId;
    }
}
```

```java
package com.example.bookstore.messaging;

import com.example.bookstore.entity.ProcessedEvent;
import com.example.bookstore.entity.SaleRecord;
import com.example.bookstore.repository.ProcessedEventRepository;
import com.example.bookstore.repository.SaleRecordRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Idempotent consumer: the effect (a ledger row) and the "already handled" marker are saved
 * in ONE database transaction. A redelivered event finds the marker and is skipped.
 */
@Component
@RequiredArgsConstructor
@Slf4j
@ConditionalOnBooleanProperty(name = "bookstore.kafka.enabled", matchIfMissing = true)
public class SalesLedgerConsumer {

    static final String NAME = "sales-ledger";

    private final ProcessedEventRepository processed;
    private final SaleRecordRepository ledger;

    @KafkaListener(topics = KafkaConfig.BOOK_EVENTS, groupId = NAME)
    @Transactional
    public void on(BookEvent event) {
        if (!BookEvent.SOLD.equals(event.type())) {
            return;
        }
        String markerId = NAME + ":" + event.eventId();
        if (processed.existsById(markerId)) {
            log.info("[sales-ledger] duplicate {} ignored", event.eventId());
            return;
        }
        ledger.save(new SaleRecord(event.bookId(), event.quantity(), event.eventId()));
        // If two copies race past the check, the second insert of this primary key fails,
        // its transaction rolls back (no second ledger row) and the retry then sees the marker.
        processed.save(new ProcessedEvent(NAME, event.eventId()));
        log.info("[sales-ledger] recorded {} x book {}", event.quantity(), event.bookId());
    }
}
```

The **effect and the marker are written in one database transaction.** If the consumer crashes before committing, neither is saved and the redelivered message is processed normally. If it crashes after committing but before the Kafka offset commit, the redelivered copy finds the marker.

Verified by sending the same event three times:

```text
[sales-ledger] recorded 2 x book 4242
[sales-ledger] duplicate 827c1f66-aed6-4d04-9cfe-0473c8383343 ignored
[sales-ledger] duplicate 827c1f66-aed6-4d04-9cfe-0473c8383343 ignored
```

and `ledger.countByEventId(...)` is 1.

Other ways to be idempotent:
- **Natural idempotency:** upserts ("set the index entry for book 5 to …") are safe to repeat. The search indexer is naturally idempotent.
- **Unique constraints on the effect itself**, e.g. a unique `event_id` column on the ledger.
- **Version checks:** ignore events older than what you already have (`event.version <= stored.version`).
- **For side effects outside your database** (emails, payments): pass the event id as the idempotency key to the provider (week 3).

## 7. Blocking Retries and the Default Error Handler

When a `@KafkaListener` throws, Spring's **`DefaultErrorHandler`** retries the record on the spot, then calls a **recoverer**. Its out-of-the-box behaviour is 9 quick retries, then log and skip.

The project defines its own, which Boot plugs into every listener container:

```java
package com.example.bookstore.messaging;

import org.apache.kafka.clients.admin.NewTopic;
import org.apache.kafka.clients.producer.ProducerConfig;
import org.apache.kafka.common.TopicPartition;
import org.apache.kafka.common.serialization.ByteArraySerializer;
import org.apache.kafka.common.serialization.Serializer;
import org.apache.kafka.common.serialization.StringSerializer;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.boot.kafka.autoconfigure.KafkaProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.config.TopicBuilder;
import org.springframework.kafka.core.DefaultKafkaProducerFactory;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.listener.DeadLetterPublishingRecoverer;
import org.springframework.kafka.listener.DefaultErrorHandler;
import org.springframework.kafka.support.serializer.DelegatingByTypeSerializer;
import org.springframework.kafka.support.serializer.JacksonJsonSerializer;
import org.springframework.util.backoff.FixedBackOff;

import java.util.LinkedHashMap;
import java.util.Map;

@Configuration
@ConditionalOnBooleanProperty(name = "bookstore.kafka.enabled", matchIfMissing = true)
public class KafkaConfig {

    public static final String BOOK_EVENTS = "bookstore.book-events";
    public static final String BOOK_EVENTS_DLT = BOOK_EVENTS + "-dlt";

    /** Created at startup if missing (by Spring's KafkaAdmin). */
    @Bean
    NewTopic bookEventsTopic() {
        return TopicBuilder.name(BOOK_EVENTS)
                .partitions(3)    // up to 3 consumers in one group can share the work
                .replicas(1)      // 1 for a single local broker; 3 in production
                .build();
    }

    /** Dead-letter topic: same partition count, because a failed record keeps its partition number. */
    @Bean
    NewTopic bookEventsDeadLetterTopic() {
        return TopicBuilder.name(BOOK_EVENTS_DLT).partitions(3).replicas(1).build();
    }

    /**
     * Producer for dead letters. A record that failed deserialization is still raw bytes, so it is
     * written as bytes; anything else as JSON. defaultCandidate = false: Spring Boot would otherwise
     * see a KafkaTemplate bean and skip creating its own (the same trap as the Executor in week 4).
     */
    @Bean(defaultCandidate = false)
    KafkaTemplate<String, Object> deadLetterTemplate(KafkaProperties props) {
        Map<Class<?>, Serializer<?>> byType = new LinkedHashMap<>();
        byType.put(byte[].class, new ByteArraySerializer());
        byType.put(BookEvent.class, new JacksonJsonSerializer<BookEvent>());   // settings come from spring.kafka.producer.*
        return new KafkaTemplate<>(new DefaultKafkaProducerFactory<>(
                props.buildProducerProperties(), new StringSerializer(), new DelegatingByTypeSerializer(byType)));
    }

    /**
     * For every listener without its own retry setup: retry twice, 200 ms apart, then publish the
     * record to BOOK_EVENTS_DLT (same partition) and move on. Records that can't even be read skip the retries.
     */
    @Bean
    DefaultErrorHandler kafkaErrorHandler(KafkaProperties props) {
        var recoverer = new DeadLetterPublishingRecoverer(deadLetterTemplate(props),
                (record, ex) -> new TopicPartition(BOOK_EVENTS_DLT, record.partition()));
        return new DefaultErrorHandler(recoverer, new FixedBackOff(200, 2));
    }
}
```

- `FixedBackOff(200, 2)`: two retries, 200 ms apart. `ExponentialBackOff` grows the delay.
- `DeadLetterPublishingRecoverer`: after the last retry, the record goes to a dead-letter topic (section 9).
- Exceptions that retrying can't fix skip the retries. Deserialization errors and some others are on that list by default; add your own with `errorHandler.addNotRetryableExceptions(...)`.

**Blocking retries hold up the partition.** While one record is retried, the records behind it on that partition wait. That's fine for a few hundred milliseconds. For longer outages, use non-blocking retries.

## 8. Non-Blocking Retries - Retry Topics

`@RetryableTopic` moves a failed record to a **retry topic** and lets the main topic continue. A separate consumer picks it up after the delay:

```java
package com.example.bookstore.messaging;

import com.example.bookstore.service.EmailGateway;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.kafka.annotation.BackOff;
import org.springframework.kafka.annotation.DltHandler;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.annotation.RetryableTopic;
import org.springframework.kafka.support.KafkaHeaders;
import org.springframework.messaging.handler.annotation.Header;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Emails wishlist subscribers about new books. The email provider sometimes fails, so failures are
 * retried WITHOUT blocking the partition: the message moves to a retry topic and comes back later.
 * After the last attempt, or at once for errors that retrying can't fix, it goes to a dead-letter topic.
 */
@Component
@RequiredArgsConstructor
@Slf4j
@ConditionalOnBooleanProperty(name = "bookstore.kafka.enabled", matchIfMissing = true)
public class WishlistNotifier {

    public record DeadLetter(String title, String error) {}

    private final EmailGateway email;
    private final List<DeadLetter> deadLetters = new CopyOnWriteArrayList<>();

    @RetryableTopic(
            attempts = "4",                                          // 1 try + 3 retries
            backOff = @BackOff(delay = 200, multiplier = 2.0),       // wait 200 ms, 400 ms, 800 ms
            exclude = IllegalArgumentException.class,                // bad data: retrying won't help
            retryTopicSuffix = "-wishlist-retry",
            dltTopicSuffix = "-wishlist-dlt",
            numPartitions = "3",                                     // like the main topic, so records keep their partition
            kafkaTemplate = "deadLetterTemplate")                    // writes unreadable records as raw bytes
    @KafkaListener(topics = KafkaConfig.BOOK_EVENTS, groupId = "wishlist")
    public void on(BookEvent event, @Header(KafkaHeaders.RECEIVED_TOPIC) String topic) {
        if (!BookEvent.CREATED.equals(event.type())) {
            return;
        }
        if (event.title() == null || event.title().isBlank()) {
            throw new IllegalArgumentException("event " + event.eventId() + " has no title");
        }
        log.info("[wishlist] emailing about '{}' (from {})", event.title(), topic);
        email.send("wishlist-subscribers@bookstore.test", "Now in stock: " + event.title());
    }

    /** Records that can't be read as JSON never get here: they stay in the DLT topic, logged, for a person to inspect. */
    @DltHandler
    public void dead(BookEvent event, @Header(KafkaHeaders.EXCEPTION_MESSAGE) String error) {
        log.error("[wishlist] gave up on '{}': {}", event.title(), error);
        deadLetters.add(new DeadLetter(event.title(), error));
    }

    public List<DeadLetter> deadLetters() {
        return List.copyOf(deadLetters);
    }
}
```

```mermaid
flowchart LR
    M[bookstore.book-events] -->|fails| R1[...-wishlist-retry-200]
    R1 -->|fails after 200 ms| R2[...-wishlist-retry-400]
    R2 -->|fails after 400 ms| R3[...-wishlist-retry-800]
    R3 -->|fails after 800 ms| D[...-wishlist-dlt]
    M -->|IllegalArgumentException| D
```

Spring creates the retry topics automatically, named after the delays.

Measured, with an email gateway that fails twice and then works:

```text
3 attempts, gaps between them (ms): [586, 529]
```

The configured waits are 200 and 400 ms, and the gaps are longer. A retry topic's consumer **pauses** its partition until a record is due, and resumes on a later poll, so the **delay is a minimum, not a precise time**. That's fine for retries; don't use retry topics as a scheduler.

Three settings worth knowing:
- **Suffixes per consumer.** All four groups read `bookstore.book-events`. Retry topics with the default names would be shared by any group using `@RetryableTopic`, and each group would retry the others' failures. The `-wishlist-retry` / `-wishlist-dlt` suffixes keep them separate.
- **`numPartitions = "3"`.** The first run created retry topics with the broker's default of 1 partition. Records from partition 1 or 2 then couldn't keep their partition, and the log filled with "Destination resolver returned non-existent partition".
- **`exclude`.** A book event with no title will never succeed. `IllegalArgumentException` skips the retries and goes straight to the dead-letter topic.

**Trade-off:** retry topics break ordering. Record 2 can be processed while record 1 is still waiting to be retried. For the wishlist emails that's fine; for "created then sold" it wouldn't be.

## 9. Dead-Letter Topics

A **dead-letter topic (DLT)** holds records that failed for good, with headers describing the failure, so nothing is silently dropped and a person (or a tool) can inspect, fix and replay them.

Headers Spring adds include `kafka_dlt-original-topic`, `-partition`, `-offset`, `-consumer-group`, `kafka_dlt-exception-fqcn` and `kafka_dlt-exception-message`.

For the wishlist group, `@DltHandler` is called for each dead letter:

```text
dead letter: ' ' -> Listener failed; event ae152dc3-... has no title
dead letter: 'The Lost Child' -> Listener failed; mailbox provider down
attempts for 'The Lost Child': 4
```

**Naming changed in Spring Kafka 4.** The first version of `KafkaConfig` used `bookstore.book-events.DLT`, the default name in older versions of `DeadLetterPublishingRecoverer`. The test reading that topic found nothing, because Spring Kafka 4 wrote to `bookstore.book-events-dlt`. The config now passes an explicit destination (`BOOK_EVENTS_DLT`, same partition), so the name is visible in the code and doesn't depend on library defaults.

**What to do with dead letters:**
- Alert when anything arrives (it shouldn't, normally).
- Fix the cause (deploy a fix, repair the data), then **replay**: read the DLT and send the records back to the main topic.
- Never auto-replay in a loop: the same record fails again.

## 10. Poison Pills

A **poison pill** is a record that can't even be deserialized (corrupt, wrong format, sent by a buggy producer). Without protection, the consumer fails *before* your code runs, doesn't commit, polls the same record again, and is **stuck forever** on that partition.

The fix has two parts:

```yaml
spring:
  kafka:
    consumer:
      # Wrapper: a message that isn't valid JSON becomes an error for that record
      # instead of failing every poll forever (a "poison pill").
      value-deserializer: org.springframework.kafka.support.serializer.ErrorHandlingDeserializer
      properties:
        spring.deserializer.value.delegate.class: org.springframework.kafka.support.serializer.JacksonJsonDeserializer
```

1. `ErrorHandlingDeserializer` catches the failure and hands the error handler the original bytes.
2. The error handler sends those bytes to the DLT **as bytes**. That needs a producer that writes `byte[]` unchanged, hence the `DelegatingByTypeSerializer` in `deadLetterTemplate`.

The test sends `this is not json`, then a valid event. The valid event was processed, and every group parked the poison pill:

```text
dead letter in bookstore.book-events-dlt / sales-ledger: value='this is not json' partition=0 exception=...DeserializationException
dead letter in bookstore.book-events-dlt / search-indexer: value='this is not json' partition=0 exception=...DeserializationException
dead letter in bookstore.book-events-dlt / stock-alerts: value='this is not json' partition=0 exception=...DeserializationException
dead letter in bookstore.book-events-wishlist-dlt / wishlist: value='this is not json' partition=0 exception=-
```

Three problems came up while building this, all fixed in the code above:

| What happened | Cause | Fix |
|---|---|---|
| The wishlist DLT received the bytes as a base64 JSON string, and the DLT handler couldn't read them | `@RetryableTopic` used the normal JSON `KafkaTemplate` to forward raw bytes | `kafkaTemplate = "deadLetterTemplate"` |
| Publishing to the retry topic failed in a tight loop: "JsonSerializer must be configured with property setters, or via configuration properties; not both" | The JSON serializer was configured in code (`noTypeInfo()`) *and* by the producer's properties | Configure it one way only (the properties) |
| Adding a second `KafkaTemplate` bean would make Boot skip its own | Boot only creates `kafkaTemplate` if no `KafkaOperations` bean exists | `@Bean(defaultCandidate = false)` |

An unreadable record in the wishlist DLT can't become a `BookEvent`, so its `@DltHandler` isn't called. Spring logs it and leaves it in the topic. That's the right outcome: a person needs to look at it.

## 11. Exactly-Once in Kafka

Kafka supports **transactions** for one specific pattern: read from Kafka, process, write to Kafka (**read-process-write**). The consumed offsets and the produced messages are committed atomically, and consumers with `isolation.level=read_committed` never see aborted messages.

```yaml
spring:
  kafka:
    producer:
      transaction-id-prefix: bookstore-tx-     # turns on Kafka transactions for KafkaTemplate
    consumer:
      isolation-level: read_committed
```

It does **not** cover side effects outside Kafka: database writes, emails, HTTP calls. Those still need the outbox and idempotent consumers. Use Kafka transactions for stream processing (Kafka Streams uses them with `processing.guarantee=exactly_once_v2`), not as a substitute for this week's patterns.

## 12. Sagas

An order in a microservice system touches several services, each with its own database: reserve stock, charge payment, arrange shipping. No single transaction spans them. A **saga** is a sequence of local transactions where each step has a **compensating action** that undoes it.

```mermaid
sequenceDiagram
    participant O as Order service
    participant I as Inventory
    participant P as Payment
    O->>I: ReserveStock
    I-->>O: StockReserved
    O->>P: ChargeCard
    P-->>O: PaymentFailed
    O->>I: ReleaseStock (compensation)
    I-->>O: StockReleased
    Note over O: order marked CANCELLED
```

| Style | How | Good | Watch out |
|---|---|---|---|
| **Choreography** | Each service reacts to the previous service's event | No central coordinator, loose coupling | The flow is spread over many services; hard to follow and change |
| **Orchestration** | An orchestrator sends commands and tracks state | The whole flow in one place | The orchestrator must be persistent and reliable |

Rules for saga steps:
- Every message goes through an **outbox** and every handler is **idempotent**.
- Compensation is a new business action ("refund", "release"), not a rollback. Some steps can't be undone (an email was sent), so order steps so that irreversible ones come last.
- Persist the saga's state (an `orders` row with a status) so it can resume after a crash.
- Users see intermediate states ("payment pending"). Design the UI for them.

Frameworks such as Axon, Eventuate Tram and workflow engines such as Temporal and Camunda implement orchestration. For a few steps, a status column plus the patterns from this week is often enough.

## 13. Testing Failure

```java
package com.example.bookstore.messaging;

import com.example.bookstore.dto.BookRequest;
import com.example.bookstore.exception.EmailUnavailableException;
import com.example.bookstore.repository.OutboxRepository;
import com.example.bookstore.repository.SaleRecordRepository;
import com.example.bookstore.service.BookService;
import com.example.bookstore.service.EmailGateway;
import org.apache.kafka.clients.consumer.ConsumerConfig;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.consumer.KafkaConsumer;
import org.apache.kafka.clients.producer.KafkaProducer;
import org.apache.kafka.clients.producer.ProducerConfig;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.apache.kafka.common.serialization.ByteArrayDeserializer;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.apache.kafka.common.serialization.StringSerializer;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.support.KafkaHeaders;
import org.springframework.kafka.test.EmbeddedKafkaBroker;
import org.springframework.kafka.test.context.EmbeddedKafka;
import org.springframework.kafka.test.utils.KafkaTestUtils;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.awaitility.Awaitility.await;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.endsWith;
import static org.mockito.Mockito.doAnswer;

@SpringBootTest(properties = {"bookstore.kafka.enabled=true", "bookstore.outbox.poll-ms=200"})
@EmbeddedKafka(partitions = 3, topics = KafkaConfig.BOOK_EVENTS,
        bootstrapServersProperty = "spring.kafka.bootstrap-servers")
class ReliabilityTest {

    @Autowired BookService books;
    @Autowired OutboxRepository outbox;
    @Autowired SaleRecordRepository ledger;
    @Autowired SearchIndexConsumer indexer;
    @Autowired WishlistNotifier wishlist;
    @Autowired KafkaTemplate<String, BookEvent> kafka;
    @Autowired TransactionTemplate tx;
    @Autowired EmbeddedKafkaBroker broker;

    @MockitoBean EmailGateway email;

    @Test
    void theOutboxRowIsCommittedWithTheBookAndThenRelayed() {
        Long id = books.create(new BookRequest("Tamas", "978-0143416586", new BigDecimal("299"), null, 3,
                "Bhisham Sahni", Set.of())).id();

        var row = outbox.findAll().stream().filter(r -> r.getKey().equals(String.valueOf(id))).findFirst().orElseThrow();
        System.out.println("outbox row " + row.getId() + " eventId=" + row.getEventId() + " publishedAt=" + row.getPublishedAt());

        await().atMost(Duration.ofSeconds(20)).untilAsserted(() -> {
            assertThat(outbox.findByEventId(row.getEventId()).orElseThrow().getPublishedAt()).isNotNull();
            assertThat(indexer.seen()).anyMatch(s -> row.getEventId().equals(s.event().eventId()));
        });
        System.out.println("after relay: publishedAt=" + outbox.findByEventId(row.getEventId()).orElseThrow().getPublishedAt());
    }

    @Test
    void aRolledBackTransactionLeavesNoEventBehind() {
        long before = outbox.count();
        assertThatThrownBy(() -> tx.executeWithoutResult(status -> {
            books.create(new BookRequest("Never Sold", "978-0000000019", new BigDecimal("10"), null, 1, "Nobody", Set.of()));
            throw new IllegalStateException("payment failed");   // something later in the same transaction fails
        })).hasMessage("payment failed");
        assertThat(outbox.count()).isEqualTo(before);
    }

    @Test
    void aRedeliveredEventIsRecordedOnlyOnce() {
        var sold = new BookEvent(UUID.randomUUID().toString(), BookEvent.SOLD, 4242L, null, 2, 8, Instant.now());
        for (int i = 0; i < 3; i++) {
            kafka.send(KafkaConfig.BOOK_EVENTS, "4242", sold);    // the same event, three times
        }
        await().atMost(Duration.ofSeconds(20)).pollDelay(Duration.ofSeconds(2))
                .untilAsserted(() -> assertThat(ledger.countByEventId(sold.eventId())).isEqualTo(1));
    }

    @Test
    void temporaryEmailFailuresAreRetriedWithBackoff() {
        List<Long> attempts = new CopyOnWriteArrayList<>();
        int[] calls = {0};
        doAnswer(inv -> {
            attempts.add(System.currentTimeMillis());
            if (++calls[0] <= 2) throw new EmailUnavailableException("SMTP timeout");   // fails twice
            return null;
        }).when(email).send(anyString(), endsWith("Swami and Friends"));

        send(BookEvent.CREATED, 9001L, "Swami and Friends");

        await().atMost(Duration.ofSeconds(20)).until(() -> attempts.size() == 3);
        List<Long> gaps = new ArrayList<>();
        for (int i = 1; i < attempts.size(); i++) gaps.add(attempts.get(i) - attempts.get(i - 1));
        System.out.println("3 attempts, gaps between them (ms): " + gaps);
        assertThat(gaps.get(0)).isGreaterThanOrEqualTo(190);
        assertThat(gaps.get(1)).isGreaterThanOrEqualTo(390);
    }

    @Test
    void permanentFailuresEndInTheDeadLetterTopic() {
        List<Long> attempts = new CopyOnWriteArrayList<>();
        doAnswer(inv -> {
            attempts.add(System.currentTimeMillis());
            throw new EmailUnavailableException("mailbox provider down");
        }).when(email).send(anyString(), endsWith("The Lost Child"));

        send(BookEvent.CREATED, 9002L, "The Lost Child");   // fails every time
        send(BookEvent.CREATED, 9003L, " ");                // bad data: no retries

        await().atMost(Duration.ofSeconds(30)).untilAsserted(() -> assertThat(wishlist.deadLetters())
                .extracting(WishlistNotifier.DeadLetter::title).contains("The Lost Child", " "));
        wishlist.deadLetters().forEach(d -> System.out.println("dead letter: '" + d.title() + "' -> " + d.error()));
        System.out.println("attempts for 'The Lost Child': " + attempts.size());
        assertThat(attempts).hasSize(4);
    }

    @Test
    void aMessageThatIsNotJsonGoesToTheDeadLetterTopicAndTheRestKeepFlowing() throws Exception {
        Map<String, Object> props = new HashMap<>(KafkaTestUtils.producerProps(broker));
        props.put(ProducerConfig.KEY_SERIALIZER_CLASS_CONFIG, StringSerializer.class);
        props.put(ProducerConfig.VALUE_SERIALIZER_CLASS_CONFIG, StringSerializer.class);
        try (var raw = new KafkaProducer<String, String>(props)) {
            raw.send(new ProducerRecord<>(KafkaConfig.BOOK_EVENTS, "poison", "this is not json")).get();
        }
        String afterId = send(BookEvent.CREATED, 9004L, "After the Poison");

        await().atMost(Duration.ofSeconds(20)).untilAsserted(() ->
                assertThat(indexer.seen()).anyMatch(s -> afterId.equals(s.event().eventId())));   // not stuck

        Map<String, Object> c = KafkaTestUtils.consumerProps(broker, "dlt-reader", false);
        c.put(ConsumerConfig.AUTO_OFFSET_RESET_CONFIG, "earliest");
        String wishlistDlt = KafkaConfig.BOOK_EVENTS + "-wishlist-dlt";
        try (var consumer = new KafkaConsumer<>(c, new StringDeserializer(), new ByteArrayDeserializer())) {
            consumer.subscribe(List.of(KafkaConfig.BOOK_EVENTS_DLT, wishlistDlt));
            Map<String, ConsumerRecord<String, byte[]>> found = new TreeMap<>();   // "topic / group" -> record
            long deadline = System.currentTimeMillis() + 20_000;
            while (found.size() < 4 && System.currentTimeMillis() < deadline) {   // 3 groups + wishlist
                consumer.poll(Duration.ofMillis(500)).forEach(r -> {
                    if ("poison".equals(r.key())) {
                        found.put(r.topic() + " / " + header(r, KafkaHeaders.DLT_ORIGINAL_CONSUMER_GROUP), r);
                    }
                });
            }
            found.forEach((where, r) -> System.out.println("dead letter in " + where + ": value='"
                    + new String(r.value(), StandardCharsets.UTF_8) + "' partition=" + r.partition()
                    + " exception=" + header(r, KafkaHeaders.DLT_EXCEPTION_FQCN)));
            assertThat(found.keySet()).containsExactly(
                    KafkaConfig.BOOK_EVENTS_DLT + " / sales-ledger",
                    KafkaConfig.BOOK_EVENTS_DLT + " / search-indexer",
                    KafkaConfig.BOOK_EVENTS_DLT + " / stock-alerts",
                    wishlistDlt + " / wishlist");
            assertThat(found.values()).allMatch(r -> new String(r.value(), StandardCharsets.UTF_8).equals("this is not json"));
        }
    }

    private String send(String type, Long bookId, String title) {
        String id = UUID.randomUUID().toString();
        kafka.send(KafkaConfig.BOOK_EVENTS, String.valueOf(bookId), new BookEvent(id, type, bookId, title, null, null, Instant.now()));
        return id;
    }

    private static String header(ConsumerRecord<?, ?> r, String name) {
        var h = r.headers().lastHeader(name);
        return h == null ? "-" : new String(h.value(), StandardCharsets.UTF_8);
    }
}
```

- `@MockitoBean EmailGateway`: the real gateway is replaced by a mock that fails on command (twice, always, or never) and records when it was called.
- `KafkaTemplate` sends duplicates and malformed records on purpose.
- A raw `KafkaProducer` with `StringSerializer` sends something that isn't JSON.
- `TransactionTemplate` wraps a create in a transaction that then fails.
- Dead-letter topics are read with a plain `KafkaConsumer` and `ByteArrayDeserializer`, to see exactly what was stored.
- `OutboxRelayTest` needs no broker at all: the relay's ordering and retry logic is plain Java around a mocked `KafkaTemplate`.

## 14. Common Mistakes

| Mistake | Symptom | Fix |
|---|---|---|
| Database write and Kafka send as two steps | Lost or phantom events | Transactional outbox |
| Relay skips a failed row and continues | Events out of order | Stop at the first failure |
| Marking rows sent before Kafka acknowledges | Lost events | Wait for the send result |
| Non-idempotent consumer | Double ledger rows, double emails | Processed-events table in the same transaction, or natural idempotency |
| Idempotency check and effect in separate transactions | Duplicates slip through after a crash | One transaction |
| Long blocking retries | One bad record stalls a partition | Short blocking retries, then retry topics |
| Retrying errors that can't succeed | Wasted time, noisy logs | `exclude` / not-retryable exceptions → DLT at once |
| No `ErrorHandlingDeserializer` | Consumer stuck forever on one record | Wrap the deserializer |
| Dead letters with nobody watching | Silent data loss | Alerts on DLT traffic, a replay procedure |
| Shared retry topics across groups | Groups retry each other's failures | Per-group suffixes |
| Assuming Kafka transactions cover the database | Inconsistent state | Outbox + idempotency for anything outside Kafka |
| Compensation that assumes a step can be undone | Customer emailed about a cancelled order | Irreversible steps last |
| Relying on library default topic names | Reading the wrong DLT after an upgrade | Name DLTs explicitly |

## 15. Terms Explained

| Term | Meaning |
|---|---|
| Dual write | Writing to two systems without one transaction covering both |
| Transactional outbox | Saving outgoing messages in the business transaction, relaying them later |
| Relay | The job that sends outbox rows to the broker |
| CDC (change data capture) | Reading a database's transaction log to publish changes (Debezium) |
| At-least-once / at-most-once / exactly-once | Delivery guarantees |
| Idempotent consumer | Handles a repeated message with no extra effect |
| Processed-events table | Records which events a consumer has already handled |
| Blocking retry | Retry in place; later records on the partition wait |
| Non-blocking retry | Move the record to a retry topic; the main topic continues |
| Dead-letter topic (DLT) | Where records that failed for good are kept |
| Poison pill | A record that can't be deserialized |
| `ErrorHandlingDeserializer` | Turns deserialization failures into per-record errors |
| Recoverer | What the error handler does after the last retry |
| Kafka transaction | Atomic produce + offset commit within Kafka |
| Saga | Multi-service operation as local steps with compensations |
| Compensation | A business action that undoes an earlier step |
| Choreography / orchestration | Event-driven / centrally coordinated sagas |

## 16. Weekly Build - Unbreakable Bookstore Events

**Requirements:**
1. Outbox table and entity; `BookEventPublisher` writes rows in the business transaction (`MANDATORY`).
2. `OutboxRelay`: oldest first, waits for acknowledgement, stops at the first failure; a broker-free unit test for that.
3. `eventId` on every event.
4. `SalesLedgerConsumer` with a processed-events table; a test that sends one event three times and gets one row.
5. A `DefaultErrorHandler` with a short backoff and a dead-letter topic.
6. `WishlistNotifier` with `@RetryableTopic` (3 retries, exponential backoff, a non-retryable exception), per-group topic suffixes, and a `@DltHandler`.
7. `ErrorHandlingDeserializer`; a test that sends invalid JSON and proves the next valid message is processed and the bad one is in each group's DLT as raw bytes.
8. Bonus: a small admin endpoint that reads N records from the DLT and republishes them to the main topic.
9. Bonus: draw (as a Mermaid diagram) an orchestrated order saga for reserve stock → charge → ship, with compensations.

**Checklist:**
- [ ] Stop Kafka, create books, start Kafka: all events arrive, in order
- [ ] Kill the app mid-way through handling: no duplicate ledger rows
- [ ] One failing email doesn't delay the other groups or other books
- [ ] Every dead letter shows which group, which exception and where it came from

## 17. Interview Questions

1. **What is the dual-write problem?** Writing to a database and a broker separately; a failure between them leaves them inconsistent.
2. **How does the transactional outbox work?** Save the message in an outbox table in the same transaction as the change; a relay (polling or CDC) publishes it and marks it sent.
3. **What delivery guarantee does the outbox give, and what do consumers need?** At-least-once; consumers must be idempotent.
4. **How do you make a consumer idempotent?** Natural idempotency (upserts), a processed-events table written in the same transaction as the effect, unique constraints, version checks.
5. **Blocking vs non-blocking retries?** In place, holding up the partition, vs via retry topics so the main topic continues, at the cost of ordering.
6. **What is a dead-letter topic and what do you do with it?** Storage for permanently failed records with failure headers; alert, fix, replay.
7. **What is a poison pill and how do you handle it?** An undeserializable record; `ErrorHandlingDeserializer` plus a recoverer that sends the raw bytes to a DLT.
8. **Does Kafka support exactly-once?** Within Kafka for read-process-write with transactions and `read_committed`; not for external side effects.
9. **What is a saga, and choreography vs orchestration?** A sequence of local transactions with compensations; event-driven reactions vs a central coordinator.
10. **How would you run the outbox relay on several instances?** `SELECT … FOR UPDATE SKIP LOCKED` so instances take different rows, or a lock so only one relays, or CDC.

## 18. Cheat Sheet

```text
OUTBOX       @EventListener @Transactional(MANDATORY) → outbox.save(row)   (same tx as the change)
RELAY        @Scheduled(fixedDelay) → rows by id → send(...).get(timeout) → publishedAt=now; on error: stop
             multi-instance: FOR UPDATE SKIP LOCKED / lock   alternative: Debezium CDC
EVENT        add eventId (UUID); add fields only
IDEMPOTENT   @Transactional listener: if exists(consumer:eventId) skip; save effect + ProcessedEvent
ERRORS       @Bean DefaultErrorHandler(new DeadLetterPublishingRecoverer(tpl, (r,e) -> new TopicPartition(dlt, r.partition())),
                                       new FixedBackOff(200, 2))
RETRY TOPIC  @RetryableTopic(attempts="4", backOff=@BackOff(delay=200, multiplier=2.0), exclude=X.class,
                             retryTopicSuffix="-g-retry", dltTopicSuffix="-g-dlt", numPartitions="3")
             @DltHandler void dead(T value, @Header(KafkaHeaders.EXCEPTION_MESSAGE) String err)
POISON       value-deserializer=ErrorHandlingDeserializer + spring.deserializer.value.delegate.class=...
             DLT template: DelegatingByTypeSerializer(byte[] → ByteArraySerializer, T → JacksonJsonSerializer)
             @Bean(defaultCandidate=false) so Boot keeps its own kafkaTemplate
KAFKA TX     producer.transaction-id-prefix   consumer.isolation-level=read_committed  (Kafka-only effects)
SAGA         local tx + compensation per step · outbox + idempotency · irreversible steps last
```
