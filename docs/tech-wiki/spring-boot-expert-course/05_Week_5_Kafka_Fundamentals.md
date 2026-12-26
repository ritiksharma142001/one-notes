---
mdx:
  format: md
---

# Week 5 - Kafka Fundamentals

> **Goal of this week:** let parts of a system react to each other's changes without calling each other directly. Learn what Kafka is (topics, partitions, offsets, consumer groups), run it, publish the bookstore's events after each database commit, consume them in two independent groups, and test it all against a real broker started inside the test.
>
> **Prerequisites:** [Week 4](04_Week_4_Async_Executors_and_Scheduling.md) (section 12 explains why in-memory `@Async` isn't enough for must-happen work). Week 2's `@TransactionalEventListener`.
>
> Previous: [Week 4 - Async, Executors and Scheduling](04_Week_4_Async_Executors_and_Scheduling.md) · Next: [Week 6 - Reliable Messaging With Kafka](06_Week_6_Reliable_Messaging_With_Kafka.md)

## Table of Contents
1. [Why Messaging](#1-why-messaging)
2. [Kafka's Building Blocks](#2-kafkas-building-blocks)
3. [Partitions, Keys and Ordering](#3-partitions-keys-and-ordering)
4. [Consumer Groups and Offsets](#4-consumer-groups-and-offsets)
5. [Running Kafka](#5-running-kafka)
6. [Spring for Apache Kafka - Setup](#6-spring-for-apache-kafka---setup)
7. [Creating Topics](#7-creating-topics)
8. [Producing Events After Commit](#8-producing-events-after-commit)
9. [Consuming Events](#9-consuming-events)
10. [Designing Events](#10-designing-events)
11. [Testing With an Embedded Broker](#11-testing-with-an-embedded-broker)
12. [Kafka vs Other Brokers](#12-kafka-vs-other-brokers)
13. [Common Mistakes](#13-common-mistakes)
14. [Terms Explained](#14-terms-explained)
15. [Weekly Build - Event-Driven Bookstore](#15-weekly-build---event-driven-bookstore)
16. [Interview Questions](#16-interview-questions)
17. [Cheat Sheet](#17-cheat-sheet)

---

## 1. Why Messaging

When a book sells, several things should happen: update the search index, alert staff if stock is low, update analytics, perhaps email a wishlist user. Two ways to wire it:

**Direct calls:** `InventoryService` calls the search service, then the alert service, then analytics.
- The sale is slow (it waits for all of them).
- It fails if any of them is down.
- Every new feature means changing `InventoryService`.

**Events through a broker:** `InventoryService` announces "book 5 sold, 1 left" to Kafka and is done. Anyone interested subscribes.
- The sale stays fast.
- Subscribers can be down for a while and catch up later, because Kafka keeps the messages.
- A new feature is a new subscriber; the producer doesn't change.

```mermaid
flowchart LR
    S[Bookstore API] -- "BOOK_SOLD" --> T[(Kafka topic<br/>bookstore.book-events)]
    T --> A[search-indexer group]
    T --> B[stock-alerts group]
    T -.-> C[analytics group<br/>added later, reads history too]
```

The cost: the system becomes **eventually consistent**. For a moment the search index doesn't show the sale yet. And you now run, monitor and secure a broker.

## 2. Kafka's Building Blocks

**Apache Kafka** is a distributed, durable **log**: an append-only list of messages, stored on disk, that many readers can read at their own pace.

| Term | Meaning |
|---|---|
| **Broker** | A Kafka server. Production clusters have 3 or more |
| **Topic** | A named stream of messages, like `bookstore.book-events` |
| **Partition** | A topic is split into partitions; each is an ordered log |
| **Record / message** | Key (optional), value, headers, timestamp |
| **Offset** | A message's position within its partition: 0, 1, 2, … |
| **Producer** | Writes messages |
| **Consumer** | Reads messages |
| **Consumer group** | Consumers sharing the work of reading a topic |
| **Replication factor** | Copies of each partition on different brokers |
| **Retention** | How long messages are kept (7 days by default), whether read or not |
| **KRaft** | Kafka's built-in cluster coordination. Kafka 4 removed ZooKeeper entirely |

The key difference from a classic queue: **reading doesn't delete.** Messages stay until retention expires. Each group just remembers how far it has read, so a new group can read history, and a group can rewind to reprocess.

## 3. Partitions, Keys and Ordering

A topic's partitions are what let Kafka scale: different partitions live on different brokers and are read by different consumers in parallel.

**Ordering is guaranteed only within a partition.** So which partition a message goes to matters:
- **With a key:** `hash(key) % partitions`. The same key always goes to the same partition.
- **Without a key:** the producer spreads messages across partitions.

The bookstore uses the **book id as the key**, so all events for one book arrive in order. Measured, 5 rounds of events for 6 keys over 3 partitions:

```text
partitions used by each key: {101=[2], 102=[0], 103=[2], 104=[2], 105=[2], 106=[0]}
```

Each key used exactly one partition. The spread is uneven with only six keys; with thousands of books it evens out. And for one real book:

```text
search-indexer got BOOK_CREATED book=5 partition=0 offset=11
search-indexer got BOOK_SOLD    book=5 partition=0 offset=12
search-indexer got BOOK_SOLD    book=5 partition=0 offset=13
```

Created, then sold, then sold: never "sold" before "created".

**Choosing a key:** the thing whose events must stay in order (an order id, an account id, a book id). Avoid keys where a few values get most of the traffic: one partition then does most of the work (a "hot partition").

**Choosing the partition count:** it caps parallelism within one group (see next section). You can add partitions later but not remove them, and adding changes `hash % partitions`, so existing keys move. Pick generously at the start: 3-12 for most services.

## 4. Consumer Groups and Offsets

Consumers with the same **group id** share a topic's partitions: **each partition goes to exactly one consumer in the group**.

| Partitions | Consumers in the group | Result |
|---|---|---|
| 3 | 1 | One consumer reads all 3 |
| 3 | 3 | One partition each |
| 3 | 5 | 3 busy, 2 idle: more consumers than partitions don't help |

**Different groups are independent**: each gets every message. `search-indexer` and `stock-alerts` both received all events. That's how one event feeds many features.

The `search-indexer` listener runs with `concurrency = "3"`: three consumer threads in one group. Measured:

```text
consumer thread for each partition: {0=[kafka-1], 2=[kafka-3]}
```

Each partition was handled by a single thread. (Partition 1 had no messages for those keys.)

**Offsets** record progress. After handling messages, the consumer **commits** the next offset it will read for each partition. The group's committed offsets after the test:

```text
search-indexer committed offsets: {bookstore.book-events-0=11, bookstore.book-events-1=1, bookstore.book-events-2=22} (messages handled: 34)
```

11 + 1 + 22 = 34, every message handled. If the app restarts, the group continues from these positions.

**Rebalancing:** when a consumer joins or leaves the group, Kafka redistributes partitions. Processing pauses briefly. Frequent rebalances (crashing consumers, processing slower than `max.poll.interval.ms`, 5 minutes by default) are a common production problem.

**Lag** = latest offset − committed offset: how far behind a group is. It's the main thing to monitor.

**`auto-offset-reset`** decides where a group with no committed offset starts: `earliest` (from the oldest message kept) or `latest` (only new ones, the default).

## 5. Running Kafka

Pick one:

```bash
# Docker: a single broker in KRaft mode, listening on localhost:9092
docker run -d --name kafka -p 9092:9092 apache/kafka:latest

# Or download from kafka.apache.org (needs Java 17+), then:
bin/kafka-storage.sh random-uuid                                   # prints an id
bin/kafka-storage.sh format --standalone -t <that-id> -c config/server.properties
bin/kafka-server-start.sh config/server.properties
```

Useful commands (inside the container they're in `/opt/kafka/bin`):

```bash
kafka-topics.sh --bootstrap-server localhost:9092 --list
kafka-topics.sh --bootstrap-server localhost:9092 --describe --topic bookstore.book-events
kafka-console-consumer.sh --bootstrap-server localhost:9092 --topic bookstore.book-events \
    --from-beginning --property print.key=true --property print.partition=true
kafka-consumer-groups.sh --bootstrap-server localhost:9092 --describe --group search-indexer   # offsets and LAG
```

For a web UI, tools such as Kafka UI or Redpanda Console show topics, messages and groups.

The project runs without a broker too: `KAFKA_ENABLED=false` (or `--bookstore.kafka.enabled=false`) switches off all Kafka beans.

## 6. Spring for Apache Kafka - Setup

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-kafka</artifactId>
</dependency>
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-kafka-test</artifactId>
    <scope>test</scope>
</dependency>
```

```yaml
spring:
  kafka:
    bootstrap-servers: ${KAFKA_SERVERS:localhost:9092}
    producer:
      value-serializer: org.springframework.kafka.support.serializer.JacksonJsonSerializer
      acks: all                # the write counts only when every in-sync replica has it
      properties:
        spring.json.add.type.headers: false   # plain JSON; consumers say which type they expect
        max.block.ms: 5000                    # if Kafka is down, give up after 5 s instead of 60
    consumer:
      auto-offset-reset: earliest   # a brand-new consumer group starts from the oldest message
      value-deserializer: org.springframework.kafka.support.serializer.JacksonJsonDeserializer
      properties:
        spring.json.value.default.type: com.example.bookstore.messaging.BookEvent
        spring.json.trusted.packages: com.example.bookstore.messaging

logging:
  level:
    org.apache.kafka: WARN     # the Kafka client logs every config value at INFO
```

Notes:
- **Jackson 3.** Spring Kafka 4 has `JacksonJsonSerializer`/`JacksonJsonDeserializer` for Jackson 3. Older tutorials use `JsonSerializer`, the Jackson 2 version.
- **Type headers off.** By default the serializer adds a header with the Java class name, which ties consumers to the producer's package names. Other services (maybe not even Java) shouldn't need that, so the project sends plain JSON and each consumer names the type it expects.
- **Trusted packages.** The deserializer only creates classes from packages you list. Never use `*` with messages from outside your control.
- Keys use the default `StringSerializer`.

## 7. Creating Topics

```java
package com.example.bookstore.messaging;

import org.apache.kafka.clients.admin.NewTopic;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.config.TopicBuilder;

@Configuration
@ConditionalOnBooleanProperty(name = "bookstore.kafka.enabled", matchIfMissing = true)
public class KafkaConfig {

    public static final String BOOK_EVENTS = "bookstore.book-events";

    /** Created at startup if missing (by Spring's KafkaAdmin). */
    @Bean
    NewTopic bookEventsTopic() {
        return TopicBuilder.name(BOOK_EVENTS)
                .partitions(3)    // up to 3 consumers in one group can share the work
                .replicas(1)      // 1 for a single local broker; 3 in production
                .build();
    }
}
```

Spring's `KafkaAdmin` creates `NewTopic` beans at startup if they don't exist, and never deletes or shrinks them. Many companies disable automatic topic creation in production and create topics through infrastructure code instead; the bean then documents what the app expects.

Topic naming: pick a convention and keep it, for example `<domain>.<entity>-events`.

## 8. Producing Events After Commit

Week 2 already publishes `BookCreatedEvent` inside `BookService.create`. Selling now publishes one too:

```java
package com.example.bookstore.event;

/** Published when copies are sold. */
public record BookSoldEvent(Long bookId, int quantity, int stockLeft) {}
```

```java
b.setStock(b.getStock() - qty);                                // written at commit (dirty checking)
events.publishEvent(new BookSoldEvent(b.getId(), qty, b.getStock()));   // delivered after commit
```

A publisher bridges these in-app events to Kafka:

```java
package com.example.bookstore.messaging;

import com.example.bookstore.event.BookCreatedEvent;
import com.example.bookstore.event.BookSoldEvent;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import java.time.Instant;

/** Bridges in-app events to Kafka, only after the database transaction has committed. */
@Component
@RequiredArgsConstructor
@Slf4j
@ConditionalOnBooleanProperty(name = "bookstore.kafka.enabled", matchIfMissing = true)
public class BookEventPublisher {

    private final KafkaTemplate<String, BookEvent> kafka;

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onCreated(BookCreatedEvent e) {
        send(new BookEvent(BookEvent.CREATED, e.bookId(), e.title(), null, null, Instant.now()));
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onSold(BookSoldEvent e) {
        send(new BookEvent(BookEvent.SOLD, e.bookId(), null, e.quantity(), e.stockLeft(), Instant.now()));
    }

    private void send(BookEvent event) {
        String key = String.valueOf(event.bookId());   // same book -> same partition -> kept in order
        kafka.send(KafkaConfig.BOOK_EVENTS, key, event).whenComplete((result, ex) -> {
            if (ex != null) {
                // The database change is committed but the event is lost. Week 6 fixes this (outbox).
                log.error("Could not publish {} for book {}: {}", event.type(), key, ex.getMessage());
            } else {
                var meta = result.getRecordMetadata();
                log.info("Published {} for book {} to partition {} at offset {}",
                        event.type(), key, meta.partition(), meta.offset());
            }
        });
    }
}
```

**Why after commit?** If you send inside the transaction and the transaction then rolls back, consumers have already seen an event for something that never happened. `AFTER_COMMIT` prevents that.

**But there's still a gap.** If the app crashes after the commit and before the send succeeds (or Kafka is down for longer than `max.block.ms`), the database has the change and Kafka never gets the event. The `log.error` in the callback is where you'd see it. Week 6 closes this gap with the **transactional outbox**.

**`send` is asynchronous.** It returns a `CompletableFuture<SendResult>` immediately; the producer batches messages in the background. The callback logs the partition and offset:

```text
Published BOOK_SOLD for book 5 to partition 0 at offset 12
```

**Producer settings that matter:**

| Setting | Meaning |
|---|---|
| `acks=all` | Wait until all in-sync replicas have the message (the safe choice and Kafka's default since 3.0) |
| `enable.idempotence=true` | No duplicates from the producer's own retries (default since 3.0) |
| `retries`, `delivery.timeout.ms` | How long the producer keeps retrying (2 minutes by default) |
| `linger.ms`, `batch.size` | Wait a little to send bigger batches (throughput vs latency) |
| `compression.type` | `zstd`, `lz4`, `snappy`, `gzip` |
| `max.block.ms` | How long `send` may block when the broker can't be reached |

## 9. Consuming Events

```java
package com.example.bookstore.messaging;

import lombok.extern.slf4j.Slf4j;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Pretends to keep a search index up to date. Group "search-indexer" with 3 consumer threads:
 * Kafka gives each thread one of the topic's 3 partitions.
 */
@Component
@Slf4j
@ConditionalOnBooleanProperty(name = "bookstore.kafka.enabled", matchIfMissing = true)
public class SearchIndexConsumer {

    public record Seen(String key, int partition, long offset, String thread, BookEvent event) {}

    private final List<Seen> seen = new CopyOnWriteArrayList<>();

    @KafkaListener(topics = KafkaConfig.BOOK_EVENTS, groupId = "search-indexer", concurrency = "3")
    public void on(ConsumerRecord<String, BookEvent> record) {
        seen.add(new Seen(record.key(), record.partition(), record.offset(),
                Thread.currentThread().getName(), record.value()));
        log.info("[search-indexer] {} book={} partition={} offset={}",
                record.value().type(), record.key(), record.partition(), record.offset());
    }

    public List<Seen> seen() {
        return List.copyOf(seen);
    }
}
```

```java
package com.example.bookstore.messaging;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.support.KafkaHeaders;
import org.springframework.messaging.handler.annotation.Header;
import org.springframework.messaging.handler.annotation.Payload;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

/** A second, independent consumer group: it also receives every event. */
@Component
@Slf4j
@ConditionalOnBooleanProperty(name = "bookstore.kafka.enabled", matchIfMissing = true)
public class StockAlertConsumer {

    private final List<Long> alerts = new CopyOnWriteArrayList<>();

    @Value("${bookstore.jobs.low-stock-threshold}")
    private int threshold;

    @KafkaListener(topics = KafkaConfig.BOOK_EVENTS, groupId = "stock-alerts")
    public void on(@Payload BookEvent event, @Header(KafkaHeaders.RECEIVED_PARTITION) int partition) {
        if (BookEvent.SOLD.equals(event.type()) && event.stockLeft() < threshold) {
            alerts.add(event.bookId());
            log.warn("[stock-alerts] book {} has only {} left (partition {})", event.bookId(), event.stockLeft(), partition);
        }
    }

    public List<Long> alerts() {
        return List.copyOf(alerts);
    }
}
```

- `@KafkaListener(topics, groupId)` creates a **listener container** that polls Kafka and calls your method for each record.
- The parameter can be the value alone, the whole `ConsumerRecord` (key, partition, offset, headers), or the value with `@Header`s.
- `concurrency = "3"` runs three consumers in the group (useful only up to the partition count).
- **Commits:** after your method returns normally, the container commits the offset (by default after each poll's batch, `AckMode.BATCH`). If your method throws, the default error handler retries it a few times and then logs and skips it. Week 6 replaces "log and skip" with retry topics and a dead-letter topic.
- **At-least-once delivery.** If the app crashes after handling a message but before committing, the message is delivered again on restart. **Consumers must cope with duplicates** (idempotent consumers, week 6).

Output from the stock-alerts group:

```text
WARN [kafka-4] StockAlertConsumer : [stock-alerts] book 5 has only 1 left (partition 0)
```

## 10. Designing Events

```java
package com.example.bookstore.messaging;

import java.time.Instant;

/**
 * What goes on the Kafka topic. A separate type from the in-app events:
 * other services depend on this shape, so change it carefully (add fields, don't rename or remove).
 */
public record BookEvent(String type, Long bookId, String title, Integer quantity, Integer stockLeft, Instant occurredAt) {

    public static final String CREATED = "BOOK_CREATED";
    public static final String SOLD = "BOOK_SOLD";
}
```

What's actually on the topic, read with a plain string consumer:

```text
key=777 partition=1 offset=1 headers=0
value={"type":"BOOK_CREATED","bookId":777,"title":"The Guide","quantity":null,"stockLeft":null,"occurredAt":"2026-12-01T10:00:00Z"}
```

Guidelines:
- **Name events in the past tense**: something that happened (`BOOK_SOLD`), not a command (`UPDATE_INDEX`).
- **Separate the message type from your internal classes.** `BookEvent` is a public contract, separate from `BookCreatedEvent` and from the `Book` entity.
- **Evolve compatibly.** Adding a field is safe (consumers ignore what they don't know). Renaming or removing breaks consumers. For bigger changes, publish a new version or a new topic. Large organisations enforce this with a **schema registry** (Avro, Protobuf or JSON Schema).
- **Thin or fat events.** A thin event ("book 5 changed") makes consumers call back for details. A fat event carries the data consumers need. The bookstore's events carry what the two consumers need (`stockLeft`).
- Include **when** it happened, and an **event id** for de-duplication (week 6 adds one).

## 11. Testing With an Embedded Broker

`spring-kafka-test` can start a real Kafka broker (KRaft) inside the test JVM. It takes a few seconds and needs no Docker:

```java
package com.example.bookstore.messaging;

import com.example.bookstore.dto.BookRequest;
import com.example.bookstore.service.BookService;
import com.example.bookstore.service.InventoryService;
import org.apache.kafka.clients.admin.AdminClient;
import org.apache.kafka.clients.admin.AdminClientConfig;
import org.apache.kafka.clients.consumer.ConsumerConfig;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.consumer.KafkaConsumer;
import org.apache.kafka.clients.consumer.OffsetAndMetadata;
import org.apache.kafka.common.TopicPartition;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.test.EmbeddedKafkaBroker;
import org.springframework.kafka.test.context.EmbeddedKafka;
import org.springframework.kafka.test.utils.KafkaTestUtils;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

/** A real Kafka broker (KRaft mode, no ZooKeeper) started inside the test JVM. */
@SpringBootTest(properties = "bookstore.kafka.enabled=true")
@EmbeddedKafka(partitions = 3, topics = KafkaConfig.BOOK_EVENTS,
        bootstrapServersProperty = "spring.kafka.bootstrap-servers")
class KafkaTest {

    @Autowired BookService books;
    @Autowired InventoryService inventory;
    @Autowired SearchIndexConsumer indexer;
    @Autowired StockAlertConsumer stockAlerts;
    @Autowired KafkaTemplate<String, BookEvent> kafka;
    @Autowired EmbeddedKafkaBroker broker;

    @Test
    void everyConsumerGroupGetsEveryEventInOrderPerBook() {
        Long id = books.create(new BookRequest("Train to Pakistan", "978-0143065883", new BigDecimal("250"), null, 4,
                "Khushwant Singh", Set.of())).id();
        inventory.sellPessimistic(id, 1);
        inventory.sellPessimistic(id, 2);   // 1 left: below the threshold of 3

        String key = String.valueOf(id);
        await().atMost(Duration.ofSeconds(20)).untilAsserted(() ->
                assertThat(indexer.seen().stream().filter(s -> s.key().equals(key))).hasSize(3));

        var forThisBook = indexer.seen().stream().filter(s -> s.key().equals(key)).toList();
        forThisBook.forEach(s -> System.out.printf("search-indexer got %-12s book=%s partition=%d offset=%d%n",
                s.event().type(), s.key(), s.partition(), s.offset()));
        assertThat(forThisBook).extracting(s -> s.event().type())
                .containsExactly(BookEvent.CREATED, BookEvent.SOLD, BookEvent.SOLD);   // order kept
        assertThat(forThisBook).extracting(SearchIndexConsumer.Seen::partition).containsOnly(forThisBook.get(0).partition());

        await().atMost(Duration.ofSeconds(20)).untilAsserted(() -> assertThat(stockAlerts.alerts()).contains(id));
    }

    @Test
    void sameKeyAlwaysLandsOnTheSamePartition() {
        List<String> keys = List.of("101", "102", "103", "104", "105", "106");
        for (int round = 0; round < 5; round++) {
            for (String k : keys) {
                kafka.send(KafkaConfig.BOOK_EVENTS, k,
                        new BookEvent(BookEvent.SOLD, Long.valueOf(k), null, 1, 10, Instant.now()));
            }
        }
        await().atMost(Duration.ofSeconds(20)).untilAsserted(() ->
                assertThat(indexer.seen().stream().filter(s -> keys.contains(s.key()))).hasSize(30));

        Map<String, Set<Integer>> partitionsPerKey = indexer.seen().stream().filter(s -> keys.contains(s.key()))
                .collect(Collectors.groupingBy(SearchIndexConsumer.Seen::key, TreeMap::new,
                        Collectors.mapping(SearchIndexConsumer.Seen::partition, Collectors.toSet())));
        Map<Integer, Set<String>> threadsPerPartition = indexer.seen().stream()
                .collect(Collectors.groupingBy(SearchIndexConsumer.Seen::partition, TreeMap::new,
                        Collectors.mapping(SearchIndexConsumer.Seen::thread, Collectors.toSet())));
        System.out.println("partitions used by each key: " + partitionsPerKey);
        System.out.println("consumer thread for each partition: " + threadsPerPartition);

        assertThat(partitionsPerKey.values()).allMatch(p -> p.size() == 1);   // one partition per key
        assertThat(threadsPerPartition.values()).allMatch(t -> t.size() == 1); // one thread per partition
    }

    @Test
    void whatIsActuallyOnTheTopic() {
        kafka.send(KafkaConfig.BOOK_EVENTS, "777",
                new BookEvent(BookEvent.CREATED, 777L, "The Guide", null, null, Instant.parse("2026-12-01T10:00:00Z")));

        Map<String, Object> props = KafkaTestUtils.consumerProps(broker, "raw-reader", false);
        props.put(ConsumerConfig.AUTO_OFFSET_RESET_CONFIG, "earliest");
        try (var consumer = new KafkaConsumer<>(props, new StringDeserializer(), new StringDeserializer())) {
            consumer.subscribe(List.of(KafkaConfig.BOOK_EVENTS));
            ConsumerRecord<String, String> found = null;
            long deadline = System.currentTimeMillis() + 20_000;
            while (found == null && System.currentTimeMillis() < deadline) {
                for (var r : consumer.poll(Duration.ofMillis(500))) {
                    if ("777".equals(r.key())) found = r;
                }
            }
            assertThat(found).isNotNull();
            System.out.println("key=" + found.key() + " partition=" + found.partition() + " offset=" + found.offset()
                    + " headers=" + found.headers().toArray().length);
            System.out.println("value=" + found.value());
            assertThat(found.value()).isEqualTo(
                    "{\"type\":\"BOOK_CREATED\",\"bookId\":777,\"title\":\"The Guide\",\"quantity\":null,"
                            + "\"stockLeft\":null,\"occurredAt\":\"2026-12-01T10:00:00Z\"}");
        }
    }

    @Test
    void consumerGroupsRememberTheirPosition() throws Exception {
        books.create(new BookRequest("Godan", "978-8126415243", new BigDecimal("199"), null, 9, "Premchand", Set.of()));
        await().atMost(Duration.ofSeconds(20)).untilAsserted(() ->
                assertThat(indexer.seen()).anyMatch(s -> "Godan".equals(s.event().title())));

        try (var admin = AdminClient.create(Map.of(AdminClientConfig.BOOTSTRAP_SERVERS_CONFIG, broker.getBrokersAsString()))) {
            await().atMost(Duration.ofSeconds(20)).untilAsserted(() -> {
                Map<TopicPartition, OffsetAndMetadata> committed = admin.listConsumerGroupOffsets("search-indexer")
                        .partitionsToOffsetAndMetadata().get();
                long consumed = committed.values().stream().mapToLong(OffsetAndMetadata::offset).sum();
                assertThat(consumed).isEqualTo(indexer.seen().size());
            });
            var committed = new TreeMap<String, Long>();
            admin.listConsumerGroupOffsets("search-indexer").partitionsToOffsetAndMetadata().get()
                    .forEach((tp, om) -> committed.put(tp.toString(), om.offset()));
            System.out.println("search-indexer committed offsets: " + committed
                    + " (messages handled: " + indexer.seen().size() + ")");
        }
    }
}
```

- `@EmbeddedKafka(partitions = 3, topics = …, bootstrapServersProperty = "spring.kafka.bootstrap-servers")` starts the broker and points Spring at it.
- **Every Kafka assertion uses Awaitility.** Delivery takes time, and the test can't know exactly how long.
- The raw-consumer test checks the exact JSON other services will see.
- `AdminClient.listConsumerGroupOffsets` reads committed offsets, the same data `kafka-consumer-groups.sh --describe` shows.

The other test classes don't need Kafka. The test-only `config/application.yml` sets `bookstore.kafka.enabled: false`, and every Kafka bean in the project is `@ConditionalOnBooleanProperty` on it.

## 12. Kafka vs Other Brokers

| | Kafka | RabbitMQ | Cloud queues (SQS, Pub/Sub) |
|---|---|---|---|
| Model | Durable log; consumers track their own position | Queues; a message is removed once acknowledged | Managed queues / topics |
| Replay old messages | Yes, within retention | No (it's gone once consumed) | Limited |
| Ordering | Per partition | Per queue (with one consumer) | Limited, or FIFO variants |
| Throughput | Very high | High | High, managed |
| Routing | Topics only | Exchanges with rich routing rules | Simple |
| Typical use | Event streams, many subscribers, analytics, high volume | Task queues, request/reply, complex routing | No servers to run |

Spring has equivalent support for each (Spring AMQP, Spring Cloud AWS). The ideas this week (at-least-once delivery, idempotency, consumer groups) carry over.

## 13. Common Mistakes

| Mistake | Symptom | Fix |
|---|---|---|
| Sending inside the transaction | Events for changes that were rolled back | `@TransactionalEventListener(AFTER_COMMIT)`, then the outbox (week 6) |
| No key when order matters | "Sold" handled before "created" | Key by the entity id |
| More consumers than partitions | Idle consumers | Partitions ≥ consumers per group |
| Same group id for two different features | Each feature sees only part of the events | One group per feature |
| Assuming exactly-once | Duplicate processing after a crash | Idempotent consumers |
| Slow processing in the listener | Rebalances, growing lag | Keep handlers quick; tune `max.poll.records` / `max.poll.interval.ms` |
| Type headers with class names | Consumers tied to producer packages | `spring.json.add.type.headers: false` + default type |
| Trusting all packages | Deserialization risk | List trusted packages |
| Renaming event fields | Consumers break | Add fields only; version events |
| `Thread.sleep` in Kafka tests | Flaky tests | Awaitility |
| Ignoring the send callback | Lost events go unnoticed | Log/alert on failure; outbox |

## 14. Terms Explained

| Term | Meaning |
|---|---|
| Message broker | Server that receives messages from producers and delivers them to consumers |
| Event-driven architecture | Services react to events instead of calling each other |
| Eventual consistency | Other parts of the system catch up a little later |
| Topic / partition / offset | Named stream / ordered sub-log / position in it |
| Key | Decides the partition; same key, same partition |
| Consumer group | Consumers sharing a topic's partitions; each group gets every message |
| Commit (offset) | Saving how far a group has read |
| Lag | How many messages a group is behind |
| Rebalance | Reassigning partitions when group membership changes |
| At-least-once | Every message is delivered, possibly more than once |
| `acks=all` | Producer waits for all in-sync replicas |
| Idempotent producer | Producer retries don't create duplicates |
| Retention | How long Kafka keeps messages |
| KRaft | Kafka's own consensus layer replacing ZooKeeper |
| Listener container | Spring's polling loop behind `@KafkaListener` |
| Schema registry | Central store of message schemas, enforcing compatible changes |

## 15. Weekly Build - Event-Driven Bookstore

**Requirements:**
1. Run Kafka locally; add the Kafka starter; JSON values with Jackson 3 serializers, no type headers.
2. A `bookstore.book-events` topic with 3 partitions, created by a `NewTopic` bean.
3. `BOOK_CREATED` and `BOOK_SOLD` events published **after commit**, keyed by book id, with the send result logged.
4. Two consumer groups: `search-indexer` (3 threads) and `stock-alerts` (alerts below the threshold).
5. A switch to run without Kafka; all Kafka beans conditional on it.
6. `KafkaTest` with `@EmbeddedKafka`: both groups receive events, order per book, one partition per key, raw JSON, committed offsets.
7. Use `kafka-console-consumer.sh` and `kafka-consumer-groups.sh` against your local broker while creating and selling books.
8. Bonus: stop the app, sell nothing, create books with another instance (different port), start the first again and watch it catch up from its committed offsets.

**Checklist:**
- [ ] A rolled-back create publishes nothing
- [ ] Events for one book always arrive in order
- [ ] Adding a third consumer group needs no change to the producer
- [ ] `kafka-consumer-groups.sh --describe` shows LAG 0 after the app catches up

## 16. Interview Questions

1. **What is Kafka and how is it different from a traditional queue?** A distributed, durable, partitioned log; reading doesn't remove messages, consumers track offsets, and history can be replayed.
2. **What is a partition and why does it matter?** An ordered sub-log of a topic; the unit of parallelism and of ordering.
3. **How does Kafka guarantee ordering?** Only within a partition; use a key so related messages share a partition.
4. **What is a consumer group?** Consumers sharing a topic's partitions, each partition to one member; different groups each get all messages.
5. **What happens with 5 consumers and 3 partitions in one group?** Two consumers sit idle.
6. **What is an offset commit and what happens if a consumer crashes before committing?** Saved progress; uncommitted messages are redelivered, so processing is at-least-once.
7. **How do you avoid publishing an event for a rolled-back transaction?** Publish after commit; for full reliability, the transactional outbox.
8. **What does `acks=all` do?** The write succeeds only when all in-sync replicas have it, so a single broker failure doesn't lose it.
9. **What is consumer lag and why monitor it?** How far a group is behind; growing lag means consumers can't keep up.
10. **How do you change an event's structure safely?** Backward-compatible changes (add optional fields), versioning, a schema registry.

## 17. Cheat Sheet

```text
DEPS        spring-boot-starter-kafka   (test: spring-boot-starter-kafka-test)
CONFIG      spring.kafka.bootstrap-servers   producer.value-serializer=...JacksonJsonSerializer   acks=all
            consumer.value-deserializer=...JacksonJsonDeserializer   auto-offset-reset=earliest
            spring.json.add.type.headers=false   spring.json.value.default.type   spring.json.trusted.packages
TOPIC       @Bean NewTopic t() { return TopicBuilder.name("x").partitions(3).replicas(3).build(); }
PRODUCE     kafkaTemplate.send(topic, key, value).whenComplete((r, ex) -> ...)   key = entity id
AFTER TX    @TransactionalEventListener(phase = AFTER_COMMIT) → send
CONSUME     @KafkaListener(topics="x", groupId="g", concurrency="3")
            void on(BookEvent e) | on(ConsumerRecord<String, BookEvent> r) | @Header(KafkaHeaders.RECEIVED_PARTITION)
RULES       order per partition · group = feature · consumers ≤ partitions · at-least-once → idempotent consumers
TEST        @EmbeddedKafka(partitions=3, topics="x", bootstrapServersProperty="spring.kafka.bootstrap-servers")
            await().atMost(...).untilAsserted(...)
CLI         kafka-topics.sh --list/--describe   kafka-console-consumer.sh --from-beginning
            kafka-consumer-groups.sh --describe --group g   (LAG)
```
