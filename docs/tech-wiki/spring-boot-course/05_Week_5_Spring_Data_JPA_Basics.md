---
mdx:
  format: md
---

# Week 5 - Spring Data JPA Basics

> **Goal of this week:** store books in a real MySQL database, and understand what happens between your Java objects and the SQL tables: entities, repositories, queries written three ways, paging and sorting, the persistence context and transactions.
>
> **Prerequisites:** [Week 4](04_Week_4_Validation_and_Exception_Handling.md). Basic SQL helps (`SELECT`, `INSERT`, `WHERE`, `JOIN`): see [SQL notes](../../databases/sql.md).
>
> Previous: [Week 4 - Validation and Exception Handling](04_Week_4_Validation_and_Exception_Handling.md) · Next: [Week 6 - JPA Relationships](06_Week_6_JPA_Relationships.md)

## Table of Contents
1. [ORM, JPA, Hibernate and Spring Data](#1-orm-jpa-hibernate-and-spring-data)
2. [Setting Up MySQL and DBeaver](#2-setting-up-mysql-and-dbeaver)
3. [Connecting Spring Boot to MySQL](#3-connecting-spring-boot-to-mysql)
4. [Entities - Classes as Tables](#4-entities---classes-as-tables)
5. [ddl-auto - Who Creates the Tables](#5-ddl-auto---who-creates-the-tables)
6. [Repositories and CRUD](#6-repositories-and-crud)
7. [Derived Query Methods](#7-derived-query-methods)
8. [JPQL, Native SQL and Modifying Queries](#8-jpql-native-sql-and-modifying-queries)
9. [Paging and Sorting](#9-paging-and-sorting)
10. [The Persistence Context and Dirty Checking](#10-the-persistence-context-and-dirty-checking)
11. [Transactions](#11-transactions)
12. [Auditing - createdAt and updatedAt](#12-auditing---createdat-and-updatedat)
13. [The Complete Week 5 Code](#13-the-complete-week-5-code)
14. [Common Mistakes](#14-common-mistakes)
15. [Terms Explained](#15-terms-explained)
16. [Weekly Build - Bookstore on MySQL](#16-weekly-build---bookstore-on-mysql)
17. [Interview Questions](#17-interview-questions)
18. [Cheat Sheet](#18-cheat-sheet)

---

## 1. ORM, JPA, Hibernate and Spring Data

**The problem:** Java works with objects (`book.getTitle()`); databases work with tables and rows (`SELECT title FROM books`). Writing the SQL and copying every column into objects by hand (with JDBC) is long and repetitive.

**ORM (Object-Relational Mapping)** maps classes to tables and objects to rows, and writes the SQL for you.

Four names you'll hear, from the bottom up:

| Layer | What it is |
|---|---|
| **JDBC** | Java's basic database API: you write SQL, read rows one by one |
| **JPA** (Jakarta Persistence) | A *specification*: the standard annotations (`@Entity`, `@Id`…) and interfaces (`EntityManager`) for ORM in Java |
| **Hibernate** | The most used JPA *implementation*: the library that actually generates and runs SQL (Hibernate 7 in Boot 4) |
| **Spring Data JPA** | Spring's layer on top: you write a repository *interface*, it writes the implementation |

```mermaid
flowchart LR
    S["Your service"] --> R["Spring Data repository<br/>(interface you write)"]
    R --> J["JPA / Hibernate<br/>(EntityManager)"]
    J --> D["JDBC + MySQL driver"]
    D --> DB[("MySQL")]
```

You mostly work at the top; knowing what's underneath helps when something is slow or surprising.

## 2. Setting Up MySQL and DBeaver

**Install MySQL 8** (pick one):
- **Windows / macOS:** the MySQL Installer / DMG from dev.mysql.com, "Developer Default".
- **Ubuntu / Debian:** `sudo apt install mysql-server`
- **Docker:** `docker run --name bookstore-mysql -e MYSQL_ROOT_PASSWORD=rootpw -p 3306:3306 -d mysql:8.4`

**Create a database and a user for the app** (never let apps use `root`). Open a terminal with `mysql -u root -p` (or `sudo mysql` on Ubuntu) and run:

```sql
CREATE DATABASE bookstore;
CREATE USER 'bookstore'@'localhost' IDENTIFIED BY 'choose-a-password';
GRANT ALL ON bookstore.* TO 'bookstore'@'localhost';
```

**DBeaver** (free, dbeaver.io) lets you see tables and data:
1. *Database → New Database Connection → MySQL*.
2. Host `localhost`, port `3306`, database `bookstore`, user `bookstore`, your password.
3. *Test Connection* (it may offer to download the driver: accept), then *Finish*.
4. After your app has run, expand `bookstore → Tables → books`, double-click, open the *Data* tab.

## 3. Connecting Spring Boot to MySQL

Add the driver (Initializr: *MySQL Driver*):

```xml
<dependency>
    <groupId>com.mysql</groupId>
    <artifactId>mysql-connector-j</artifactId>
    <scope>runtime</scope>
</dependency>
```

Tell Boot where the database is. This course keeps H2 as the default (`dev`) and adds a `mysql` profile:

```yaml
spring:
  profiles:
    default: dev
  jpa:
    open-in-view: false            # explained in week 6
    show-sql: true                 # print each SQL statement
    properties:
      hibernate:
        format_sql: true           # …nicely formatted
  web:
    error:
      include-message: always

---
# Laptop, no setup: in-memory H2, tables created from the entities at every start.
spring:
  config:
    activate:
      on-profile: dev
  datasource:
    url: jdbc:h2:mem:bookstore
  jpa:
    hibernate:
      ddl-auto: create-drop
  h2:
    console:
      enabled: true

---
# A real MySQL database. Credentials come from environment variables.
spring:
  config:
    activate:
      on-profile: mysql
  datasource:
    url: jdbc:mysql://${DB_HOST:localhost}:${DB_PORT:3306}/bookstore
    username: ${DB_USER:bookstore}
    password: ${DB_PASSWORD}
  jpa:
    hibernate:
      ddl-auto: update             # add new tables/columns, keep data (dev only; prod uses validate)
```

Run against MySQL:

```bash
DB_PASSWORD=choose-a-password ./mvnw spring-boot:run -Dspring-boot.run.profiles=mysql
# or with the jar
DB_PASSWORD=choose-a-password java -jar target/bookstore-0.0.1-SNAPSHOT.jar --spring.profiles.active=mysql
```

On startup Boot creates a **connection pool** (HikariCP): a few open connections reused by every request, because opening a database connection is slow. The log shows `HikariPool-1 - Added connection com.mysql.cj.jdbc.ConnectionImpl…` and `Database dialect: MySQLDialect`.

**Nothing else changes.** The controller, service and repository from week 4 work on MySQL as they are.

## 4. Entities - Classes as Tables

**What is it?** An *entity* is a class whose objects are rows of a table.

```java
package com.example.bookstore.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

@Entity
@Table(name = "books")
@EntityListeners(AuditingEntityListener.class)   // fills createdAt / updatedAt
@Getter
@Setter
@NoArgsConstructor
public class Book {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)   // MySQL AUTO_INCREMENT
    private Long id;

    @Column(nullable = false, length = 200)
    private String title;

    @Column(nullable = false, length = 100)
    private String author;

    @Column(nullable = false, unique = true, length = 17)
    private String isbn;

    @Column(nullable = false, precision = 10, scale = 2)  // DECIMAL(10,2): exact money
    private BigDecimal price;

    private LocalDate publishedOn;                        // DATE column

    private int stock;

    @CreatedDate
    @Column(updatable = false)
    private Instant createdAt;

    @LastModifiedDate
    private Instant updatedAt;
}
```

Hibernate created this table in MySQL from that class (copied from the real log):

```sql
create table books (
    id bigint not null auto_increment,
    author varchar(100) not null,
    created_at datetime(6),
    isbn varchar(17) not null,
    price decimal(10,2) not null,
    published_on date,
    stock integer not null,
    title varchar(200) not null,
    updated_at datetime(6),
    primary key (id)
) engine=InnoDB
-- plus: alter table books add constraint UK... unique (isbn)
```

Note the naming: field `publishedOn` became column `published_on` automatically.

| Annotation | Meaning |
|---|---|
| `@Entity` | This class is a table |
| `@Table(name = "books")` | Table name (default: the class name) |
| `@Id` | The primary key |
| `@GeneratedValue(strategy = IDENTITY)` | The database generates the id (MySQL `AUTO_INCREMENT`) |
| `@Column(nullable, unique, length, precision, scale)` | Column details |
| `@Enumerated(EnumType.STRING)` | Store an enum as its name (`"ADMIN"`), not its position (0, 1). Always use `STRING` |
| `@Transient` | Don't store this field |
| `@Lob` | Large text/binary |

**Rules for entities:**
- A **no-argument constructor** (Lombok `@NoArgsConstructor`): Hibernate creates objects with it.
- Not `final`, with non-final fields: Hibernate creates subclasses (proxies) for lazy loading.
- Use `BigDecimal` for money (`double` can't store 0.1 exactly), `LocalDate`/`Instant` for dates.

## 5. ddl-auto - Who Creates the Tables

`spring.jpa.hibernate.ddl-auto` decides what Hibernate does to the schema at startup:

| Value | Does | Use in |
|---|---|---|
| `create-drop` | Create tables at start, drop them at shutdown | Tests, H2 demos |
| `create` | Drop and recreate at start (data lost) | Rarely |
| `update` | Add missing tables/columns; never removes | Local development |
| `validate` | Only check the tables match the entities; fail if not | **Production** |
| `none` | Nothing | Production with a migration tool |

**In production, never let Hibernate change the schema.** Real projects use a migration tool, **Flyway** or **Liquibase**: numbered SQL files (`V1__create_books.sql`, `V2__add_stock.sql`) applied in order and tracked in a table, so every environment has exactly the same schema. Add `spring-boot-starter-flyway`, put files in `src/main/resources/db/migration`, set `ddl-auto: validate`.

## 6. Repositories and CRUD

```java
public interface BookRepository extends JpaRepository<Book, Long> { }   // <entity, id type>
```

That empty interface already gives you:

| Method | SQL (roughly) |
|---|---|
| `save(book)` | `INSERT` if new (no id), `UPDATE` if it exists |
| `saveAll(list)` | Many saves |
| `findById(id)` | `SELECT ... WHERE id = ?` → `Optional<Book>` |
| `findAll()` / `findAll(Sort)` / `findAll(Pageable)` | `SELECT ...` (sorted / paged) |
| `existsById(id)`, `count()` | `SELECT count(...)` |
| `deleteById(id)`, `delete(book)`, `deleteAll()` | `DELETE` |

`JpaRepository` extends `ListCrudRepository` and `ListPagingAndSortingRepository`. Spring creates the implementing class at startup; you inject the interface.

## 7. Derived Query Methods

**What is it?** Spring reads the method *name* and builds the query.

```java
Optional<Book> findByIsbn(String isbn);                         // where isbn = ?
boolean existsByIsbn(String isbn);                              // select count > 0
List<Book> findByTitleContainingIgnoreCase(String text);        // where lower(title) like %text%
List<Book> findByPriceBetweenOrderByPriceAsc(BigDecimal min, BigDecimal max);
List<Book> findTop3ByOrderByPublishedOnDesc();                  // newest three
long countByAuthorIgnoreCase(String author);
Page<Book> findByAuthorIgnoreCase(String author, Pageable pageable);
```

**Grammar:** `find|exists|count|delete` + `By` + conditions joined by `And`/`Or` + optional `OrderBy…Asc|Desc`.

| Keyword | Example | SQL |
|---|---|---|
| (none) | `findByAuthor` | `author = ?` |
| `Not` | `findByAuthorNot` | `author <> ?` |
| `LessThan`, `GreaterThanEqual` | `findByPriceLessThan` | `price < ?` |
| `Between` | `findByPriceBetween` | `price between ? and ?` |
| `Like`, `Containing`, `StartingWith` | `findByTitleStartingWith` | `title like 'x%'` |
| `IgnoreCase` | `findByAuthorIgnoreCase` | `upper(author) = upper(?)` |
| `In` | `findByAuthorIn(List)` | `author in (...)` |
| `IsNull`, `IsNotNull` | `findByPublishedOnIsNull` | `published_on is null` |
| `True`, `False` | `findByActiveTrue` | `active = true` |
| `First`, `Top3` | `findFirstByOrderByPriceAsc` | `limit 1` |

A typo in a field name fails **at startup** (good: you find out immediately). When a name gets longer than about three conditions, switch to `@Query`.

## 8. JPQL, Native SQL and Modifying Queries

**JPQL** looks like SQL but uses **class and field names**, so it works on any database:

```java
@Query("select b from Book b where b.price <= :maxPrice and b.publishedOn >= :since order by b.price")
List<Book> cheapSince(@Param("maxPrice") BigDecimal maxPrice, @Param("since") LocalDate since);
```

**Native SQL** uses real table and column names, for database-specific features:

```java
@Query(value = "select coalesce(avg(price), 0) from books where author = :author", nativeQuery = true)
BigDecimal averagePriceOf(@Param("author") String author);
```

**Updates and deletes** need `@Modifying` and a transaction:

```java
@Modifying
@Query("update Book b set b.stock = b.stock - :qty where b.id = :id and b.stock >= :qty")
int reduceStock(@Param("id") Long id, @Param("qty") int qty);   // returns rows changed: 0 = not enough stock
```

Doing the check *inside* the `UPDATE` is safe when two customers buy the last copy at the same moment: only one update matches. Reading the stock, checking it in Java, then saving would let both succeed.

**Named queries** (`@NamedQuery` on the entity) are an older way to write JPQL; `@Query` on the repository is easier to read.

**Always use parameters (`:name`), never string concatenation.** Building queries with `+` invites SQL injection.

## 9. Paging and Sorting

Never return a whole table: with 100,000 books the response is huge and slow. Return pages.

```java
// Controller: Spring builds the Pageable from ?page=0&size=10&sort=price,desc
@GetMapping
public PageResponse<BookResponse> list(@RequestParam(required = false) String author,
                                       @PageableDefault(size = 10, sort = "title") Pageable pageable) {
    return service.list(author, pageable);
}

// Building one yourself
Pageable p = PageRequest.of(0, 10, Sort.by("price").descending().and(Sort.by("title")));
Page<Book> page = books.findAll(p);
```

A `Page` holds the items plus the totals (Spring runs an extra `count` query). Pages start at **0**. Map it to your own `PageResponse` record so the JSON shape is yours:

```bash
curl 'localhost:8080/api/books?page=0&size=2&sort=price,desc'
```
```json
{"items":[{"id":4,"title":"Wings of Fire","author":"A. P. J. Abdul Kalam","isbn":"9788173711466","price":299.00,"publishedOn":"1999-01-01","stock":30},
          {"id":3,"title":"Malgudi Days","author":"R. K. Narayan","isbn":"9780143039655","price":250.00,"publishedOn":"1943-01-01","stock":8}],
 "page":0,"size":2,"totalItems":4,"totalPages":2}
```

On MySQL, Hibernate adds `order by b1_0.price desc limit ?, ?` to the query.

## 10. The Persistence Context and Dirty Checking

**What is it?** Inside a transaction, Hibernate keeps every entity it loaded in a **persistence context** (a first-level cache). Each entity is in one of four states:

| State | Meaning |
|---|---|
| **Transient** | `new Book()`: Hibernate doesn't know it |
| **Managed** | Loaded or saved in the current transaction: Hibernate watches it |
| **Detached** | The transaction ended; changes are no longer tracked |
| **Removed** | Marked for deletion at commit |

**Dirty checking:** when the transaction commits, Hibernate compares each managed entity with how it looked when loaded and writes an `UPDATE` for anything changed. So this works **without calling `save()`**:

```java
@Transactional
public BookResponse update(Long id, BookRequest req) {
    Book book = find(id);       // managed
    copy(req, book);            // change fields
    return toResponse(book);    // commit → UPDATE books set ... where id=?
}
```

Also: loading the same id twice in one transaction runs only one `SELECT`.

## 11. Transactions

**What is it?** A transaction groups database operations so they all succeed or all fail (**ACID**: Atomic, Consistent, Isolated, Durable). Transferring money must subtract from one account *and* add to the other, never just one.

`@Transactional` (from `org.springframework.transaction.annotation`) starts a transaction before the method and commits after it, or **rolls back** if it throws.

```java
@Service
@Transactional(readOnly = true)      // default for every method: read-only (a little faster, no accidental writes)
public class BookService {

    @Transactional                   // this one writes
    public BookResponse create(BookRequest req) { ... }
}
```

**Rules that catch everyone:**
- Put it on **service** methods (the unit of business work), not controllers or repositories.
- It only works on methods called **from outside the bean**: Spring wraps the bean in a proxy, and a call from one method to another in the same class (`this.otherMethod()`) skips the proxy, so no transaction starts.
- By default it rolls back for **unchecked** exceptions (`RuntimeException`) only. For checked ones: `@Transactional(rollbackFor = Exception.class)`.
- Repository methods are already transactional on their own; `@Modifying` queries need a transaction around them (your service method).

Propagation, isolation levels and locking are the next level up. You'll meet them in the caching and transactions part of a 0-to-100 path; for now, one `@Transactional` per service write method is the rule.

## 12. Auditing - createdAt and updatedAt

Spring Data fills audit fields for you:
1. `@EnableJpaAuditing` on a configuration class.
2. `@EntityListeners(AuditingEntityListener.class)` on the entity.
3. `@CreatedDate` and `@LastModifiedDate` on `Instant` fields (also `@CreatedBy`/`@LastModifiedBy` with an `AuditorAware` bean, after week 8).

```java
package com.example.bookstore.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.data.jpa.repository.config.EnableJpaAuditing;

@Configuration
@EnableJpaAuditing   // turns on @CreatedDate / @LastModifiedDate
public class JpaConfig {
}
```

From the real MySQL run: after updating book 1, its `updated_at` changed. After the `reduceStock` bulk update on book 2, `updated_at` **did not** change: `@Modifying` queries go straight to the database and skip entity listeners and the persistence context.

```text
id  title               price   stock  created_at                  updated_at
1   The Blue Umbrella   175.00  12     2026-12-25 21:10:19.859356  2026-12-25 21:10:20.365731
2   Rusty Runs Away     199.00  1      2026-12-25 21:10:19.976244  2026-12-25 21:10:19.976244
```

## 13. The Complete Week 5 Code

The week 4 project plus these files. Verified on H2 and on MySQL 8.4 with the requests in section 9 and below.

**`repository/BookRepository.java`**

```java
package com.example.bookstore.repository;

import com.example.bookstore.entity.Book;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

public interface BookRepository extends JpaRepository<Book, Long> {

    // 1. Derived queries: Spring builds the query from the method name.
    Optional<Book> findByIsbn(String isbn);

    boolean existsByIsbn(String isbn);

    List<Book> findByTitleContainingIgnoreCase(String text);

    List<Book> findByPriceBetweenOrderByPriceAsc(BigDecimal min, BigDecimal max);

    List<Book> findTop3ByOrderByPublishedOnDesc();

    long countByAuthorIgnoreCase(String author);

    // 2. Paging: Spring adds LIMIT/OFFSET and a count query.
    Page<Book> findByAuthorIgnoreCase(String author, Pageable pageable);

    // 3. JPQL: written against the Book class and its fields, not the table.
    @Query("select b from Book b where b.price <= :maxPrice and b.publishedOn >= :since order by b.price")
    List<Book> cheapSince(@Param("maxPrice") BigDecimal maxPrice, @Param("since") LocalDate since);

    // 4. Native SQL: real table and column names, for things JPQL can't express.
    @Query(value = "select coalesce(avg(price), 0) from books where author = :author", nativeQuery = true)
    BigDecimal averagePriceOf(@Param("author") String author);

    // 5. An UPDATE in one statement. Only succeeds if there's enough stock.
    @Modifying
    @Query("update Book b set b.stock = b.stock - :qty where b.id = :id and b.stock >= :qty")
    int reduceStock(@Param("id") Long id, @Param("qty") int qty);
}
```

**`dto/PageResponse.java`**

```java
package com.example.bookstore.dto;

import org.springframework.data.domain.Page;

import java.util.List;

/** One page of results with a stable JSON shape. */
public record PageResponse<T>(List<T> items, int page, int size, long totalItems, int totalPages) {
    public static <T> PageResponse<T> of(Page<T> p) {
        return new PageResponse<>(p.getContent(), p.getNumber(), p.getSize(), p.getTotalElements(), p.getTotalPages());
    }
}
```

**`service/BookService.java`**

```java
package com.example.bookstore.service;

import com.example.bookstore.dto.BookRequest;
import com.example.bookstore.dto.BookResponse;
import com.example.bookstore.dto.PageResponse;
import com.example.bookstore.entity.Book;
import com.example.bookstore.exception.DuplicateResourceException;
import com.example.bookstore.exception.ResourceNotFoundException;
import com.example.bookstore.repository.BookRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.List;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)   // every method runs in a read-only transaction unless it says otherwise
public class BookService {

    private final BookRepository books;

    public PageResponse<BookResponse> list(String author, Pageable pageable) {
        Page<Book> page = (author == null || author.isBlank())
                ? books.findAll(pageable)
                : books.findByAuthorIgnoreCase(author, pageable);
        return PageResponse.of(page.map(this::toResponse));
    }

    public BookResponse findById(Long id) {
        return toResponse(find(id));
    }

    public List<BookResponse> search(String q) {
        return books.findByTitleContainingIgnoreCase(q).stream().map(this::toResponse).toList();
    }

    public BigDecimal averagePrice(String author) {
        return books.averagePriceOf(author);
    }

    @Transactional
    public BookResponse create(BookRequest req) {
        if (books.existsByIsbn(req.isbn())) {
            throw new DuplicateResourceException("A book with ISBN " + req.isbn() + " already exists");
        }
        Book book = new Book();
        copy(req, book);
        return toResponse(books.save(book));
    }

    @Transactional
    public BookResponse update(Long id, BookRequest req) {
        Book book = find(id);
        copy(req, book);
        // No save() call: the book is "managed", so Hibernate writes the changes
        // when the transaction commits (dirty checking).
        return toResponse(book);
    }

    @Transactional
    public void delete(Long id) {
        books.delete(find(id));
    }

    @Transactional
    public void sell(Long id, int qty) {
        find(id);
        if (books.reduceStock(id, qty) == 0) {
            throw new DuplicateResourceException("Not enough stock");   // 409: clashes with the current state
        }
    }

    private Book find(Long id) {
        return books.findById(id).orElseThrow(() -> new ResourceNotFoundException("Book", id));
    }

    private void copy(BookRequest req, Book book) {
        book.setTitle(req.title());
        book.setAuthor(req.author());
        book.setIsbn(req.isbn());
        book.setPrice(req.price());
        book.setPublishedOn(req.publishedOn());
        book.setStock(req.stock());
    }

    private BookResponse toResponse(Book b) {
        return new BookResponse(b.getId(), b.getTitle(), b.getAuthor(), b.getIsbn(), b.getPrice(), b.getPublishedOn(), b.getStock());
    }
}
```

**`controller/BookController.java`**

```java
package com.example.bookstore.controller;

import com.example.bookstore.dto.BookRequest;
import com.example.bookstore.dto.BookResponse;
import com.example.bookstore.dto.PageResponse;
import com.example.bookstore.service.BookService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.net.URI;
import java.util.List;
import java.util.Map;

@RestController                    // every method's return value is written as JSON
@RequestMapping("/api/books")      // common start of every path in this class
@RequiredArgsConstructor
public class BookController {

    private final BookService service;

    // GET /api/books?author=R.%20K.%20Narayan&page=0&size=10&sort=price,desc
    @GetMapping
    public PageResponse<BookResponse> list(@RequestParam(required = false) String author,
                                           @PageableDefault(size = 10, sort = "title") Pageable pageable) {
        return service.list(author, pageable);
    }

    @GetMapping("/average-price")                  // GET /api/books/average-price?author=Ruskin%20Bond
    public Map<String, Object> averagePrice(@RequestParam String author) {
        return Map.of("author", author, "averagePrice", service.averagePrice(author));
    }

    @PostMapping("/{id}/sell")                     // POST /api/books/7/sell?qty=2
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void sell(@PathVariable Long id, @RequestParam @Positive int qty) {
        service.sell(id, qty);
    }

    @GetMapping("/{id}")                           // GET /api/books/7
    public BookResponse one(@PathVariable Long id) {
        return service.findById(id);
    }

    @GetMapping("/search")                         // GET /api/books/search?q=malgudi
    public List<BookResponse> search(@RequestParam @Size(min = 2, message = "Search needs at least 2 letters") String q) {
        return service.search(q);
    }

    @PostMapping                                   // POST /api/books  (JSON body)
    public ResponseEntity<BookResponse> create(@Valid @RequestBody BookRequest req) {
        BookResponse created = service.create(req);
        return ResponseEntity
                .created(URI.create("/api/books/" + created.id()))   // 201 + Location header
                .body(created);
    }

    @PutMapping("/{id}")                           // PUT /api/books/7  (JSON body)
    public BookResponse update(@PathVariable Long id, @Valid @RequestBody BookRequest req) {
        return service.update(id, req);
    }

    @DeleteMapping("/{id}")                        // DELETE /api/books/7
    @ResponseStatus(HttpStatus.NO_CONTENT)         // 204, empty body
    public void delete(@PathVariable Long id) {
        service.delete(id);
    }
}
```

`BookRequest` and `BookResponse` gained a `LocalDate publishedOn` (with `@PastOrPresent` on the request).

**Requests and real responses (MySQL):**

```text
GET  /api/books?author=ruskin bond         → 2 books, case-insensitive match
GET  /api/books/average-price?author=Ruskin Bond
     {"author":"Ruskin Bond","averagePrice":174.500000}
POST /api/books/2/sell?qty=2               → 204
POST /api/books/2/sell?qty=5               → 409 {"message":"Not enough stock", ...}
```

## 14. Common Mistakes

| Mistake | Symptom | Fix |
|---|---|---|
| `ddl-auto: create` or `update` in production | Lost data / surprise schema changes | `validate` + Flyway/Liquibase |
| `double` for money | `0.1 + 0.2 = 0.30000000000000004` | `BigDecimal` and `DECIMAL(10,2)` |
| `@Enumerated` without `STRING` | Adding an enum value shifts stored numbers | `@Enumerated(EnumType.STRING)` |
| Typos in derived query names | `No property 'titel' found` at startup | Match field names exactly |
| `@Modifying` query without a transaction | `TransactionRequiredException` | Call it from a `@Transactional` service method |
| Calling a `@Transactional` method from the same class | No transaction, no rollback | Call it through another bean |
| Expecting rollback for a checked exception | Data saved anyway | `rollbackFor = Exception.class` |
| `findAll()` on a big table | Slow, huge responses | Pageable |
| Hard-coded DB password in `application.yml` | Leaked credentials | `${DB_PASSWORD}` |
| App connects as `root` | One bug can destroy every database | A user with rights on one database |

## 15. Terms Explained

| Term | Meaning |
|---|---|
| ORM | Object-relational mapping: classes ↔ tables |
| JDBC | Java's low-level database API |
| JPA | The Java standard for ORM (annotations + `EntityManager`) |
| Hibernate | The JPA implementation Spring Boot uses |
| Spring Data JPA | Generates repository implementations from interfaces |
| Entity | A class mapped to a table |
| Primary key | The column that identifies a row (`id`) |
| Dialect | Hibernate's knowledge of one database's SQL flavour |
| Connection pool / HikariCP | Reused open database connections |
| `ddl-auto` | What Hibernate does to the schema at startup |
| Migration (Flyway, Liquibase) | Versioned SQL scripts that evolve the schema |
| Derived query | A query generated from a repository method's name |
| JPQL | SQL-like query language over entities |
| Native query | Plain SQL for the specific database |
| `Pageable` / `Page` | A page request (number, size, sort) / one page of results with totals |
| Persistence context | Hibernate's per-transaction set of managed entities |
| Dirty checking | Saving changed managed entities automatically at commit |
| Transaction / ACID | All-or-nothing group of operations |
| Proxy | A wrapper object Spring puts around a bean to add behaviour like transactions |
| Auditing | Automatic created/modified timestamps (and users) |

## 16. Weekly Build - Bookstore on MySQL

**Requirements:**
1. Install MySQL, create the `bookstore` database and user, connect DBeaver.
2. Add the `mysql` profile and run the app against it. Create books with `curl`, see them in DBeaver.
3. Implement every repository method in section 13 and an endpoint for each.
4. Add `GET /api/books/newest` (top 3 by published date) and `GET /api/books/cheap?maxPrice=200&since=2000-01-01` (the JPQL query).
5. Add `@CreatedDate`/`@LastModifiedDate` and check them in DBeaver after a create and an update.
6. Bonus: add Flyway with `V1__create_books.sql`, switch the `mysql` profile to `ddl-auto: validate`.

**Checklist:**
- [ ] Restarting with the `mysql` profile keeps the data (unlike H2)
- [ ] `?page=1&size=2&sort=price,desc` returns the second page, most expensive first
- [ ] Selling more than the stock returns 409 and changes nothing
- [ ] Updating a book needs no `save()` call; you can explain why
- [ ] No password in any committed file

## 17. Interview Questions

1. **JPA vs Hibernate vs Spring Data JPA?** JPA is the specification; Hibernate implements it; Spring Data JPA generates repositories on top of JPA.
2. **What does `save()` do for a new vs an existing entity?** New (no id): `persist` → INSERT. Existing: `merge` → UPDATE.
3. **How do derived query methods work?** Spring parses the method name into a query at startup; invalid names fail startup.
4. **JPQL vs native query?** JPQL uses entity/field names and is portable; native uses table/column names and database-specific SQL.
5. **What does `@Modifying` do?** Marks an `@Query` as UPDATE/DELETE; it must run in a transaction and bypasses the persistence context.
6. **What is the persistence context?** Hibernate's set of managed entities in the current transaction; it gives identity (one object per row) and dirty checking.
7. **Why can an update work without `save()`?** The entity is managed; dirty checking flushes changes at commit.
8. **Values of `ddl-auto` and which for production?** none, validate, update, create, create-drop; production uses `validate` (with migrations) or `none`.
9. **When does `@Transactional` not work?** Self-invocation, non-public methods, beans not created by Spring; and checked exceptions don't roll back by default.
10. **How do you page and sort in Spring Data?** Accept a `Pageable` (from `?page&size&sort`) and return `Page<T>`; `PageRequest.of(page, size, Sort)` builds one.

## 18. Cheat Sheet

```text
DEPS        spring-boot-starter-data-jpa + mysql-connector-j (runtime) / h2 (runtime)
CONFIG      spring.datasource.url=jdbc:mysql://localhost:3306/bookstore  username/password=${…}
            spring.jpa.hibernate.ddl-auto=validate (prod) | update (dev)   spring.jpa.show-sql=true
ENTITY      @Entity @Table @Id @GeneratedValue(IDENTITY) @Column(nullable,unique,length,precision,scale)
            @Enumerated(STRING) @Transient   + no-arg constructor, BigDecimal for money
REPO        interface X extends JpaRepository<Entity, Long>
            save findById findAll(Pageable) existsById count deleteById
DERIVED     findByTitleContainingIgnoreCase  findByPriceBetween  findTop3ByOrderByDateDesc  countBy…  existsBy…
@QUERY      @Query("select b from Book b where b.x = :x")   nativeQuery = true   @Modifying for update/delete
PAGING      ?page=0&size=10&sort=price,desc   @PageableDefault   PageRequest.of(p, s, Sort.by("x").descending())
STATES      transient → managed → detached / removed      dirty checking = auto UPDATE at commit
TX          @Transactional on service methods · readOnly=true for reads · rollback on RuntimeException
            no self-invocation · rollbackFor=Exception.class for checked
AUDIT       @EnableJpaAuditing + @EntityListeners(AuditingEntityListener.class) + @CreatedDate @LastModifiedDate
```
