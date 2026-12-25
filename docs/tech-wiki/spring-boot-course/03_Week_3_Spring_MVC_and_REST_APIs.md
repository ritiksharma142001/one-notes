---
mdx:
  format: md
---

# Week 3 - Spring MVC and REST APIs

> **Goal of this week:** build a real REST API for books: create, read, update, delete and search, over HTTP with JSON, stored in an H2 database. Understand how a request travels from the network to your method and back.
>
> **Prerequisites:** [Week 2](02_Week_2_Spring_Boot_Fundamentals.md): a Boot project that starts.
>
> Previous: [Week 2 - Spring Boot Fundamentals](02_Week_2_Spring_Boot_Fundamentals.md) · Next: [Week 4 - Validation and Exception Handling](04_Week_4_Validation_and_Exception_Handling.md)

## Table of Contents
1. [HTTP in Ten Minutes](#1-http-in-ten-minutes)
2. [What REST Means](#2-what-rest-means)
3. [How a Request Reaches Your Code](#3-how-a-request-reaches-your-code)
4. [Controllers and Mappings](#4-controllers-and-mappings)
5. [Reading the Request - Path, Query, Body, Headers](#5-reading-the-request---path-query-body-headers)
6. [Writing the Response - Status Codes and ResponseEntity](#6-writing-the-response---status-codes-and-responseentity)
7. [DTOs and JSON with Jackson](#7-dtos-and-json-with-jackson)
8. [Lombok - Less Boilerplate](#8-lombok---less-boilerplate)
9. [Layered Architecture](#9-layered-architecture)
10. [H2 - A Database With Nothing to Install](#10-h2---a-database-with-nothing-to-install)
11. [The Complete Books API](#11-the-complete-books-api)
12. [Trying It With curl](#12-trying-it-with-curl)
13. [Common Mistakes](#13-common-mistakes)
14. [Terms Explained](#14-terms-explained)
15. [Weekly Build - Books CRUD API](#15-weekly-build---books-crud-api)
16. [Interview Questions](#16-interview-questions)
17. [Cheat Sheet](#17-cheat-sheet)

---

## 1. HTTP in Ten Minutes

**What is it?** HTTP is the language browsers, apps and servers use to talk. A client sends a **request**; the server sends back a **response**.

A request:

```text
POST /api/books?notify=true HTTP/1.1          ← method, path, query string
Host: localhost:8080                           ← headers
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...

{"title":"Malgudi Days","price":250}           ← body (optional)
```

A response:

```text
HTTP/1.1 201 Created                           ← status code
Location: /api/books/1                         ← headers
Content-Type: application/json

{"id":1,"title":"Malgudi Days","price":250}    ← body
```

**Methods** say what to do:

| Method | Meaning | Body? | Safe to repeat? |
|---|---|---|---|
| `GET` | Read | No | Yes |
| `POST` | Create (or run an action) | Yes | No: two calls create two things |
| `PUT` | Replace the whole resource | Yes | Yes (same result each time) |
| `PATCH` | Change part of a resource | Yes | Depends |
| `DELETE` | Delete | Usually no | Yes |

"Safe to repeat" is called **idempotent**: doing it twice leaves the server in the same state as doing it once.

**Status codes** say how it went:

| Code | Name | Use when |
|---|---|---|
| 200 | OK | Read or update worked |
| 201 | Created | Something was created (send its address in `Location`) |
| 204 | No Content | Worked, nothing to send back (typical for DELETE) |
| 400 | Bad Request | The client sent invalid data |
| 401 | Unauthorized | Not signed in (really "unauthenticated") |
| 403 | Forbidden | Signed in, but not allowed |
| 404 | Not Found | No such resource |
| 409 | Conflict | Clashes with existing data (duplicate ISBN) |
| 500 | Internal Server Error | A bug on the server |

Rule of thumb: **2xx** worked, **4xx** the client's fault, **5xx** the server's fault.

## 2. What REST Means

**What is it?** REST is a style for designing HTTP APIs around **resources** (things: books, authors, orders), each with an address (URL), manipulated with the standard methods.

| Do | Don't |
|---|---|
| `GET /api/books` | `GET /api/getAllBooks` |
| `GET /api/books/7` | `GET /api/book?id=7&action=get` |
| `POST /api/books` | `POST /api/createBook` |
| `DELETE /api/books/7` | `GET /api/deleteBook/7` |
| `GET /api/authors/3/books` (books of author 3) | `GET /api/booksByAuthor?a=3` |

**Principles:**
- URLs are **nouns**, plural; the method is the verb.
- **Stateless:** each request carries everything needed (including who you are). The server keeps no conversation memory between requests, so any server instance can answer any request.
- Use the right status codes; send JSON.

## 3. How a Request Reaches Your Code

```mermaid
sequenceDiagram
    participant C as Client (curl, browser, app)
    participant T as Embedded Tomcat
    participant D as DispatcherServlet
    participant H as HandlerMapping
    participant M as Your @RestController method
    participant J as Jackson (HttpMessageConverter)
    C->>T: HTTP request
    T->>D: hands every request to Spring
    D->>H: which method handles GET /api/books/1?
    H-->>D: BookController.one(Long)
    D->>J: convert path/query/body to Java arguments
    D->>M: call one(1L)
    M-->>D: BookResponse object
    D->>J: convert the object to JSON
    D-->>C: 200 OK + JSON
```

- **Tomcat** (the embedded web server) receives the bytes.
- **`DispatcherServlet`** is Spring MVC's front door: *every* request goes through it.
- **Handler mappings** match the method and path to one of your methods (built at startup from your `@GetMapping` etc.).
- **Message converters** (Jackson for JSON) turn the body into Java objects and your return value back into JSON.
- If anything throws, **exception resolvers** turn it into an error response (week 4).

## 4. Controllers and Mappings

```java
@RestController                    // = @Controller + @ResponseBody on every method
@RequestMapping("/api/books")      // prefix for every path in this class
public class BookController {

    @GetMapping                    // GET    /api/books
    @GetMapping("/{id}")           // GET    /api/books/7
    @PostMapping                   // POST   /api/books
    @PutMapping("/{id}")           // PUT    /api/books/7
    @PatchMapping("/{id}")         // PATCH  /api/books/7
    @DeleteMapping("/{id}")        // DELETE /api/books/7
}
```

**`@Controller` vs `@RestController`:** `@Controller` methods return a *view name* (an HTML template, as in server-rendered sites with Thymeleaf). `@RestController` methods return *data* that's written straight into the response body as JSON. For APIs, always `@RestController`.

## 5. Reading the Request - Path, Query, Body, Headers

| Annotation | Reads | Example request | Method parameter |
|---|---|---|---|
| `@PathVariable` | A part of the path | `/api/books/7` | `@PathVariable Long id` → 7 |
| `@RequestParam` | A query-string value | `/api/books/search?q=malgudi` | `@RequestParam String q` |
| `@RequestBody` | The JSON body | `{"title":"..."}` | `@RequestBody BookRequest req` |
| `@RequestHeader` | A header | `X-Request-Id: abc` | `@RequestHeader("X-Request-Id") String rid` |

```java
@GetMapping("/search")
public List<BookResponse> search(
        @RequestParam String q,                                   // required: 400 if missing
        @RequestParam(defaultValue = "0") int page,               // optional with default
        @RequestParam(required = false) String author) {          // optional, null if missing
    ...
}
```

Spring converts text to the parameter's type (`"7"` → `Long 7`). If it can't (`/api/books/abc` for a `Long`), the client gets a 400.

**When to use which:** path variables identify *which* resource (`/books/7`); query parameters filter, search, sort or page (`?author=bond&page=2`); the body carries the data for creates and updates.

## 6. Writing the Response - Status Codes and ResponseEntity

Return an object and Spring sends **200** with it as JSON. For other codes:

```java
// 1. Fixed status for a method
@DeleteMapping("/{id}")
@ResponseStatus(HttpStatus.NO_CONTENT)       // 204
public void delete(@PathVariable Long id) { ... }

// 2. Full control: status, headers and body
@PostMapping
public ResponseEntity<BookResponse> create(@RequestBody BookRequest req) {
    BookResponse created = service.create(req);
    return ResponseEntity.created(URI.create("/api/books/" + created.id()))   // 201 + Location
                         .body(created);
}

// Other ResponseEntity shortcuts
ResponseEntity.ok(body);                 // 200
ResponseEntity.noContent().build();      // 204
ResponseEntity.notFound().build();       // 404
ResponseEntity.status(HttpStatus.CONFLICT).body(error);

// 3. Error from anywhere (this week; week 4 does it better)
throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Book 7 not found");
```

## 7. DTOs and JSON with Jackson

**What is a DTO?** A *Data Transfer Object* is a small class that only describes the shape of data going in or out of the API. Java **records** are perfect for it:

```java
public record BookRequest(String title, String author, String isbn, BigDecimal price, Integer stock) {}
public record BookResponse(Long id, String title, String author, String isbn, BigDecimal price, int stock) {}
```

**Why not send the entity (the database class) directly?**
- **Security:** a client could set fields it shouldn't (`id`, `role`, `createdAt`) by including them in JSON.
- **Stability:** renaming a database column shouldn't break every app that uses your API.
- **Control:** responses show exactly what you choose, no passwords or internal fields.
- **No surprises with relationships** (week 6): sending entities with links to other entities causes endless loops and slow lazy loading.

**Jackson** converts between JSON and Java automatically. Field names map to JSON keys; records, `List`, `Map`, `BigDecimal`, `LocalDate` (as `"2026-12-25"`) all work. **Spring Boot 4 uses Jackson 3**, whose Java package is `tools.jackson` (Jackson 2 was `com.fasterxml.jackson`). The annotations you'll use most, like `@JsonIgnoreProperties` and `@JsonProperty`, keep their old `com.fasterxml.jackson.annotation` package, so most code looks the same.

## 8. Lombok - Less Boilerplate

**What is it?** A library that writes common code at compile time from annotations.

| Annotation | Generates |
|---|---|
| `@Getter` / `@Setter` | Getters / setters for every field |
| `@NoArgsConstructor` | A constructor with no arguments (JPA needs one) |
| `@AllArgsConstructor` | A constructor taking every field |
| `@RequiredArgsConstructor` | A constructor for every `final` field: **perfect for constructor injection** |
| `@ToString`, `@EqualsAndHashCode` | Those methods |
| `@Data` | All of the above for a plain class |
| `@Builder` | `Book.builder().title("x").price(p).build()` |
| `@Slf4j` | A `log` field for logging |

**Setup:** the Initializr adds the dependency and the compiler setting. In IntelliJ, enable annotation processing if asked.

**Careful:** don't put `@Data` (or `@ToString`/`@EqualsAndHashCode`) on JPA entities. With relationships they cause infinite loops and accidental database loads. Use `@Getter`, `@Setter`, `@NoArgsConstructor` on entities. Records don't need Lombok at all.

## 9. Layered Architecture

Split the code by responsibility:

```mermaid
flowchart LR
    C["Client"] -->|HTTP + JSON| CT["Controller<br/>web layer: HTTP in/out,<br/>DTOs, status codes"]
    CT --> S["Service<br/>business rules,<br/>transactions"]
    S --> R["Repository<br/>database access"]
    R --> DB[("Database")]
```

| Layer | Knows about | Never does |
|---|---|---|
| Controller | HTTP, DTOs | SQL, business rules |
| Service | Business rules, entities, DTOs | HTTP details |
| Repository | The database | Business rules |

**Why?** Each part is small, testable alone (week 10) and replaceable. Changing from H2 to MySQL touches nothing above the repository; adding a mobile app touches nothing below the controller.

## 10. H2 - A Database With Nothing to Install

**What is it?** H2 is a small database written in Java. In "in-memory" mode it lives inside your app and starts empty every time.

**Why use it now?** You can learn the API without installing anything. Week 5 switches to MySQL with no change to the controller or service.

Add the dependencies (Initializr: *Spring Data JPA*, *H2 Database*). In Boot 4 the H2 web console is its own small module, `spring-boot-h2console`:

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-data-jpa</artifactId>
</dependency>
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-h2console</artifactId>
</dependency>
<dependency>
    <groupId>com.h2database</groupId>
    <artifactId>h2</artifactId>
    <scope>runtime</scope>
</dependency>
```

Then open `http://localhost:8080/h2-console`, set **JDBC URL** to `jdbc:h2:mem:bookstore`, user `sa`, empty password, **Connect**, and run `SELECT * FROM books`.

## 11. The Complete Books API

This is the full week-3 project. It was run and called with `curl` exactly as shown in the next section. The database parts (`@Entity`, `JpaRepository`) are used here in their simplest form; week 5 explains them properly.

**`application.yml`**

```yaml
spring:
  datasource:
    url: jdbc:h2:mem:bookstore        # an in-memory database: empty at every start
  h2:
    console:
      enabled: true                   # browse it at http://localhost:8080/h2-console
  jpa:
    show-sql: true                    # print the SQL Hibernate runs
  web:
    error:
      include-message: always         # show our error messages (Boot 3 called this server.error.include-message)
```

In Boot 4 the error-message setting is `spring.web.error.include-message`. Older tutorials use `server.error.include-message`: on Boot 4.2 that old name had no effect when this project was tested, so use the new one.

**`entity/Book.java`**: one row of the `books` table

```java
package com.example.bookstore.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.math.BigDecimal;

@Entity                       // this class is a database table (week 5 explains every annotation)
@Table(name = "books")
@Getter
@Setter
@NoArgsConstructor            // JPA needs a no-argument constructor
public class Book {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)   // the database picks the id
    private Long id;

    private String title;
    private String author;
    private String isbn;
    private BigDecimal price;
    private int stock;
}
```

**`repository/BookRepository.java`**

```java
package com.example.bookstore.repository;

import com.example.bookstore.entity.Book;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

// Spring writes the implementation: save, findById, findAll, deleteById, count…
public interface BookRepository extends JpaRepository<Book, Long> {
    List<Book> findByTitleContainingIgnoreCase(String text);
    boolean existsByIsbn(String isbn);
}
```

You write only the interface. Spring creates the class at startup, including `findByTitleContainingIgnoreCase`, worked out from the method's name (week 5).

**`dto/BookRequest.java` and `dto/BookResponse.java`**

```java
package com.example.bookstore.dto;

import java.math.BigDecimal;

/** The JSON a client sends to create or update a book. */
public record BookRequest(String title, String author, String isbn, BigDecimal price, Integer stock) {}
```

```java
package com.example.bookstore.dto;

import java.math.BigDecimal;

/** The JSON the API sends back. */
public record BookResponse(Long id, String title, String author, String isbn, BigDecimal price, int stock) {}
```

**`service/BookService.java`**

```java
package com.example.bookstore.service;

import com.example.bookstore.dto.BookRequest;
import com.example.bookstore.dto.BookResponse;
import com.example.bookstore.entity.Book;
import com.example.bookstore.repository.BookRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

@Service
@RequiredArgsConstructor
public class BookService {

    private final BookRepository books;

    public List<BookResponse> findAll() {
        return books.findAll().stream().map(this::toResponse).toList();
    }

    public BookResponse findById(Long id) {
        return toResponse(find(id));
    }

    public List<BookResponse> search(String q) {
        return books.findByTitleContainingIgnoreCase(q).stream().map(this::toResponse).toList();
    }

    public BookResponse create(BookRequest req) {
        if (books.existsByIsbn(req.isbn())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "ISBN already exists");
        }
        Book book = new Book();
        copy(req, book);
        return toResponse(books.save(book));
    }

    public BookResponse update(Long id, BookRequest req) {
        Book book = find(id);
        copy(req, book);
        return toResponse(books.save(book));
    }

    public void delete(Long id) {
        books.delete(find(id));
    }

    private Book find(Long id) {
        // Week 4 replaces this with our own exception and one global error handler.
        return books.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Book " + id + " not found"));
    }

    private void copy(BookRequest req, Book book) {
        book.setTitle(req.title());
        book.setAuthor(req.author());
        book.setIsbn(req.isbn());
        book.setPrice(req.price());
        book.setStock(req.stock() == null ? 0 : req.stock());
    }

    private BookResponse toResponse(Book b) {
        return new BookResponse(b.getId(), b.getTitle(), b.getAuthor(), b.getIsbn(), b.getPrice(), b.getStock());
    }
}
```

**`controller/BookController.java`**

```java
package com.example.bookstore.controller;

import com.example.bookstore.dto.BookRequest;
import com.example.bookstore.dto.BookResponse;
import com.example.bookstore.service.BookService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.net.URI;
import java.util.List;

@RestController                    // every method's return value is written as JSON
@RequestMapping("/api/books")      // common start of every path in this class
@RequiredArgsConstructor
public class BookController {

    private final BookService service;

    @GetMapping                                    // GET /api/books
    public List<BookResponse> all() {
        return service.findAll();
    }

    @GetMapping("/{id}")                           // GET /api/books/7
    public BookResponse one(@PathVariable Long id) {
        return service.findById(id);
    }

    @GetMapping("/search")                         // GET /api/books/search?q=malgudi
    public List<BookResponse> search(@RequestParam String q) {
        return service.search(q);
    }

    @PostMapping                                   // POST /api/books  (JSON body)
    public ResponseEntity<BookResponse> create(@RequestBody BookRequest req) {
        BookResponse created = service.create(req);
        return ResponseEntity
                .created(URI.create("/api/books/" + created.id()))   // 201 + Location header
                .body(created);
    }

    @PutMapping("/{id}")                           // PUT /api/books/7  (JSON body)
    public BookResponse update(@PathVariable Long id, @RequestBody BookRequest req) {
        return service.update(id, req);
    }

    @DeleteMapping("/{id}")                        // DELETE /api/books/7
    @ResponseStatus(HttpStatus.NO_CONTENT)         // 204, empty body
    public void delete(@PathVariable Long id) {
        service.delete(id);
    }
}
```

## 12. Trying It With curl

Start the app, then in another terminal:

```bash
# Create
curl -i -X POST localhost:8080/api/books -H 'Content-Type: application/json' \
  -d '{"title":"Malgudi Days","author":"R. K. Narayan","isbn":"9780143039655","price":250,"stock":8}'
```
```text
HTTP/1.1 201
Location: /api/books/1
{"id":1,"title":"Malgudi Days","author":"R. K. Narayan","isbn":"9780143039655","price":250,"stock":8}
```

```bash
curl localhost:8080/api/books                       # list
curl localhost:8080/api/books/1                     # one
curl 'localhost:8080/api/books/search?q=malgudi'    # search
```
```text
[{"id":1,"title":"Malgudi Days","author":"R. K. Narayan","isbn":"9780143039655","price":250.00,"stock":8}]
```

```bash
# Update (PUT sends the whole book)
curl -X PUT localhost:8080/api/books/1 -H 'Content-Type: application/json' \
  -d '{"title":"Malgudi Days","author":"R. K. Narayan","isbn":"9780143039655","price":225,"stock":7}'

curl localhost:8080/api/books/99
```
```text
{"timestamp":"2026-12-25T21:04:33.427Z","status":404,"error":"Not Found","message":"Book 99 not found","path":"/api/books/99"}
```

```bash
curl -X DELETE localhost:8080/api/books/1 -o /dev/null -w '%{http_code}'    # 204
```

In the app's log you'll see the SQL Hibernate ran, for example `insert into books (author,isbn,price,stock,title,id) values (?,?,?,?,?,default)`.

GUI clients like **Postman** or **Bruno** do the same with buttons; save your requests in a collection so you can re-run them.

## 13. Common Mistakes

| Mistake | Symptom | Fix |
|---|---|---|
| `@Controller` instead of `@RestController` | Error about a missing template/view | Use `@RestController` for APIs |
| Missing `Content-Type: application/json` | 415 Unsupported Media Type | Send the header |
| Forgetting `@RequestBody` | All fields arrive as `null` | Add `@RequestBody` |
| Verbs in URLs (`/getBooks`) | Inconsistent, un-RESTful API | Nouns + HTTP methods |
| Returning entities | Leaked fields, loops with relationships | Return DTOs |
| Always returning 200 | Clients can't tell success from failure | 201, 204, 404, 409… |
| Business logic in controllers | Hard to test and reuse | Move it to the service |
| `@Data` on entities | Stack overflow / extra queries with relationships (week 6) | `@Getter @Setter @NoArgsConstructor` |

## 14. Terms Explained

| Term | Meaning |
|---|---|
| HTTP | Request/response protocol of the web |
| Method / verb | GET, POST, PUT, PATCH, DELETE |
| Status code | Three-digit result of a request (200, 404…) |
| Header | Key-value metadata on a request or response |
| Body | The data part of a request or response |
| Idempotent | Repeating it has the same effect as doing it once |
| REST | API style: resources at URLs, standard methods, stateless |
| Resource | A thing the API exposes (a book, an author) |
| Endpoint | One method + path, like `GET /api/books/{id}` |
| `DispatcherServlet` | Spring MVC's front controller; every request passes through it |
| Message converter | Converts between HTTP bodies and Java objects (Jackson for JSON) |
| Jackson | The JSON library Spring uses (version 3 in Boot 4) |
| DTO | Data Transfer Object: the shape of API input/output |
| Record | A compact immutable Java class for data |
| Lombok | Generates boilerplate code from annotations |
| Layered architecture | Controller → service → repository |
| H2 | A small Java database, here used in-memory |
| `curl` | Command-line HTTP client |

## 15. Weekly Build - Books CRUD API

Build the API from section 11 yourself, then extend it.

**Requirements:**
1. Endpoints: list, get one, search by title, create (201 + Location), full update (PUT), delete (204).
2. Add `PATCH /api/books/{id}/stock` taking `{"stock": 12}` to change only the stock.
3. Add `GET /api/books?maxPrice=300` to list books at or below a price (a repository method `findByPriceLessThanEqual`).
4. Return 409 on a duplicate ISBN, 404 for a missing book.
5. Save every request in a Postman/Bruno collection, or a `requests.http` file.

**Checklist:**
- [ ] Controller has no business logic; service has no HTTP classes except the exceptions
- [ ] Entities never appear in controller method signatures
- [ ] Every endpoint returns the right status code
- [ ] You can see your rows in the H2 console
- [ ] Restarting the app empties the data (in-memory). Know why.

## 16. Interview Questions

1. **What is REST?** An architectural style: resources identified by URLs, manipulated with standard HTTP methods, stateless requests, representations like JSON.
2. **`@Controller` vs `@RestController`?** `@RestController` adds `@ResponseBody` to every method, so return values are written as JSON instead of resolved as view names.
3. **What does the `DispatcherServlet` do?** It's the front controller: receives every request, finds the handler method, converts arguments, calls it and writes the response.
4. **`@PathVariable` vs `@RequestParam`?** Path variables are parts of the path that identify a resource; request params are query-string values for filtering, paging and options.
5. **PUT vs PATCH vs POST?** POST creates (not idempotent); PUT replaces the whole resource (idempotent); PATCH changes part of it.
6. **Which status code for create, delete, not found, duplicate?** 201 (with Location), 204, 404, 409.
7. **Why use DTOs instead of entities in the API?** Security (no over-posting), stability of the contract, control over output, no lazy-loading/recursion problems.
8. **How does JSON become a Java object?** The `HttpMessageConverter` for JSON (Jackson) deserialises the body into the `@RequestBody` parameter type.
9. **What does `ResponseEntity` give you?** Full control of status code, headers and body.
10. **Why layer an application?** Separation of concerns: each layer is simpler, testable in isolation and replaceable.

## 17. Cheat Sheet

```text
CONTROLLER   @RestController @RequestMapping("/api/books")
MAPPINGS     @GetMapping @PostMapping @PutMapping @PatchMapping @DeleteMapping("/{id}")
INPUT        @PathVariable Long id   @RequestParam(defaultValue="0") int page   @RequestBody Dto d
             @RequestHeader("X-Id") String id
OUTPUT       return obj (200)   @ResponseStatus(NO_CONTENT)   ResponseEntity.created(uri).body(x)
             throw new ResponseStatusException(HttpStatus.NOT_FOUND, "msg")
STATUS       200 OK 201 Created 204 No Content | 400 401 403 404 409 | 500
DTO          public record BookRequest(String title, BigDecimal price) {}
LOMBOK       @Getter @Setter @NoArgsConstructor (entities)  @RequiredArgsConstructor (DI)  @Slf4j
LAYERS       Controller (HTTP) → Service (rules) → Repository (DB)
H2           spring.datasource.url=jdbc:h2:mem:bookstore   /h2-console   user sa
BOOT 4       spring.web.error.include-message (was server.error.include-message)   Jackson 3
```
