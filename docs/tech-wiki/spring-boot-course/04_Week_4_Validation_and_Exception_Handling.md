---
mdx:
  format: md
---

# Week 4 - Validation and Exception Handling

> **Goal of this week:** make the API refuse bad data politely. Every invalid request gets a 400 that names each bad field; every error, from anywhere in the app, comes back in one consistent JSON shape; nothing internal ever leaks to the client.
>
> **Prerequisites:** [Week 3](03_Week_3_Spring_MVC_and_REST_APIs.md): the Books CRUD API.
>
> Previous: [Week 3 - Spring MVC and REST APIs](03_Week_3_Spring_MVC_and_REST_APIs.md) · Next: [Week 5 - Spring Data JPA Basics](05_Week_5_Spring_Data_JPA_Basics.md)

## Table of Contents
1. [Why Validate on the Server](#1-why-validate-on-the-server)
2. [Bean Validation Annotations](#2-bean-validation-annotations)
3. [Valid and Validated](#3-valid-and-validated)
4. [A Custom Validator - Isbn](#4-a-custom-validator---isbn)
5. [Why Exceptions Need One Handler](#5-why-exceptions-need-one-handler)
6. [RestControllerAdvice and ExceptionHandler](#6-restcontrolleradvice-and-exceptionhandler)
7. [The Complete Week 4 Code](#7-the-complete-week-4-code)
8. [What the Client Sees](#8-what-the-client-sees)
9. [ProblemDetail - the Standard Error Format](#9-problemdetail---the-standard-error-format)
10. [A Boot 4 Surprise - Missing Numbers](#10-a-boot-4-surprise---missing-numbers)
11. [Common Mistakes](#11-common-mistakes)
12. [Terms Explained](#12-terms-explained)
13. [Weekly Build - Bulletproof Inputs](#13-weekly-build---bulletproof-inputs)
14. [Interview Questions](#14-interview-questions)
15. [Cheat Sheet](#15-cheat-sheet)

---

## 1. Why Validate on the Server

**What is it?** Validation means checking incoming data against rules (title present, price above zero, ISBN well-formed) *before* using it.

**Why needed?** Even if your website's form checks the input, anyone can call your API directly with `curl`. Without server-side checks:
- the database fills with junk (empty titles, negative prices),
- bad data crashes code later, far from the cause (a `NullPointerException` in a report a month later),
- attackers probe for weaknesses.

**Validate at the edge**, in the controller's input, so the service always receives clean data.

## 2. Bean Validation Annotations

**What is it?** *Jakarta Bean Validation* is a standard set of annotations for rules, run by the **Hibernate Validator** library. Add `spring-boot-starter-validation`.

| Annotation | Rule | Typical use |
|---|---|---|
| `@NotNull` | Not `null` | Numbers, objects |
| `@NotEmpty` | Not `null` and not empty (`""`, empty list) | Lists |
| `@NotBlank` | Not `null`, not empty, not only spaces | Text |
| `@Size(min, max)` | Length of text / size of a collection | Names, lists |
| `@Min` / `@Max` | Whole-number limits | Ratings 1-5 |
| `@DecimalMin` / `@DecimalMax` | Decimal limits (`inclusive = false` for "more than") | Prices |
| `@Positive`, `@PositiveOrZero`, `@Negative` | Sign | Quantities |
| `@Digits(integer, fraction)` | Number of digits | Money: 2 decimals |
| `@Email` | Looks like an email | Registration |
| `@Pattern(regexp)` | Matches a regular expression | Phone numbers, codes |
| `@Past`, `@PastOrPresent`, `@Future` | Date limits | Birth dates, publish dates |
| `@Valid` | Also validate the fields inside this object/list | Nested objects |

Every annotation takes a `message`, which becomes the error text shown to the client.

**Which "not" to use:** text → `@NotBlank`; collections → `@NotEmpty`; numbers, dates, objects → `@NotNull`. Most other annotations treat `null` as valid, so combine them: `@NotNull @Positive Integer stock`.

## 3. Valid and Validated

Annotations on a record do nothing on their own. You ask Spring to check:

```java
// Request body: @Valid runs the rules on every field of BookRequest.
@PostMapping
public ResponseEntity<BookResponse> create(@Valid @RequestBody BookRequest req) { ... }

// Query parameters and path variables: put the rule on the parameter.
@GetMapping("/search")
public List<BookResponse> search(@RequestParam @Size(min = 2, message = "Search needs at least 2 letters") String q) { ... }
```

What happens when a rule fails:

| Where the rule is | Exception thrown | Status if you do nothing |
|---|---|---|
| `@Valid @RequestBody` | `MethodArgumentNotValidException` | 400, with a long, unfriendly body |
| `@RequestParam` / `@PathVariable` | `HandlerMethodValidationException` (Spring checks these itself since 6.1) | 400 |
| A class marked `@Validated` (e.g. a service) | `ConstraintViolationException` | 500 unless handled |

You'll turn all three into clean responses in section 6.

**Nested objects and lists:**

```java
public record OrderRequest(
        @NotEmpty List<@Valid OrderLine> lines,     // each line's own rules are checked too
        @Valid Address shipTo) {}
```

**`@Valid` vs `@Validated`:** `@Valid` is the standard annotation ("validate this object"). `@Validated` is Spring's: on a class it switches on checking of method parameters, and it supports **validation groups** (different rules for create vs update). You rarely need groups; two DTOs are often clearer.

## 4. A Custom Validator - Isbn

**Why needed?** "Is this a real ISBN-13?" needs the check-digit calculation, which no built-in annotation does.

An ISBN-13 has 13 digits. Multiply the first 12 alternately by 1 and 3, add them up; the 13th digit must make the total a multiple of 10.

**Step 1: the annotation.**

```java
package com.example.bookstore.validation;

import jakarta.validation.Constraint;
import jakarta.validation.Payload;

import java.lang.annotation.*;

/** A valid ISBN-13 (dashes and spaces allowed), checked with its check digit. */
@Documented
@Constraint(validatedBy = IsbnValidator.class)
@Target({ElementType.FIELD, ElementType.PARAMETER, ElementType.RECORD_COMPONENT})
@Retention(RetentionPolicy.RUNTIME)
public @interface Isbn {
    String message() default "Not a valid ISBN-13";
    Class<?>[] groups() default {};
    Class<? extends Payload>[] payload() default {};
}
```

**Step 2: the checker.**

```java
package com.example.bookstore.validation;

import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

public class IsbnValidator implements ConstraintValidator<Isbn, String> {

    @Override
    public boolean isValid(String value, ConstraintValidatorContext ctx) {
        if (value == null || value.isBlank()) return true; // @NotBlank reports missing values
        String digits = value.replaceAll("[-\\s]", "");
        if (!digits.matches("\\d{13}")) return false;
        int sum = 0;
        for (int i = 0; i < 12; i++) {
            int d = digits.charAt(i) - '0';
            sum += (i % 2 == 0) ? d : d * 3;
        }
        int check = (10 - sum % 10) % 10;
        return check == digits.charAt(12) - '0';
    }
}
```

**Step 3: use it** like any built-in rule: `@NotBlank @Isbn String isbn`.

Return `true` for empty values and let `@NotBlank` report them: otherwise a missing ISBN produces two messages.

## 5. Why Exceptions Need One Handler

Without a plan, errors come back in many shapes: Spring's default error JSON, a stack trace, an HTML page, a 500 for "book not found". Clients can't handle that reliably.

**The plan:**
1. The service throws **meaningful exceptions**: `ResourceNotFoundException`, `DuplicateResourceException`. It knows nothing about HTTP.
2. **One class** catches every exception from every controller and maps it to a status code and a single JSON shape.
3. Unexpected exceptions are **logged in full for you** and shown to the client as a plain "Something went wrong".

## 6. RestControllerAdvice and ExceptionHandler

**What is it?** A class marked `@RestControllerAdvice` applies to all controllers. Each of its `@ExceptionHandler(SomeException.class)` methods runs when a controller (or anything it calls) throws that exception, and its return value becomes the response.

Spring picks the **most specific** handler: `ResourceNotFoundException` goes to its own handler even though the `Exception` handler would also match.

```mermaid
flowchart LR
    C["Controller → Service"] -->|throws ResourceNotFoundException| A["GlobalExceptionHandler"]
    A -->|"@ExceptionHandler(ResourceNotFoundException)"| R["404 + ApiError JSON"]
    C -->|throws anything else| A
    A -->|"@ExceptionHandler(Exception)"| E["log full error,<br/>500 + 'Something went wrong'"]
```

## 7. The Complete Week 4 Code

This is the week 3 project with the changes below. It was run and called exactly as in section 8.

**`dto/BookRequest.java`**: the rules

```java
package com.example.bookstore.dto;

import com.example.bookstore.validation.Isbn;
import jakarta.validation.constraints.*;

import java.math.BigDecimal;

/** The JSON a client sends to create or update a book, with its rules. */
public record BookRequest(
        @NotBlank(message = "Title is required")
        @Size(max = 200, message = "Title can be at most 200 characters")
        String title,

        @NotBlank(message = "Author is required")
        String author,

        @NotBlank(message = "ISBN is required")
        @Isbn
        String isbn,

        @NotNull(message = "Price is required")
        @DecimalMin(value = "0.0", inclusive = false, message = "Price must be more than 0")
        @Digits(integer = 8, fraction = 2, message = "Price can have at most 2 decimals")
        BigDecimal price,

        @NotNull(message = "Stock is required")
        @PositiveOrZero(message = "Stock can't be negative")
        Integer stock
) {}
```

**`exception/ResourceNotFoundException.java`** and **`DuplicateResourceException.java`**

```java
package com.example.bookstore.exception;

public class ResourceNotFoundException extends RuntimeException {
    public ResourceNotFoundException(String what, Object id) {
        super(what + " " + id + " not found");
    }
}
```

```java
package com.example.bookstore.exception;

public class DuplicateResourceException extends RuntimeException {
    public DuplicateResourceException(String message) {
        super(message);
    }
}
```

**`exception/ApiError.java`**: the one error shape

```java
package com.example.bookstore.exception;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.Instant;
import java.util.Map;

/** The one error shape every endpoint returns. Empty fieldErrors are left out of the JSON. */
@JsonInclude(JsonInclude.Include.NON_EMPTY)
public record ApiError(Instant timestamp, int status, String error, String message, String path, Map<String, String> fieldErrors) {
    public static ApiError of(int status, String error, String message, String path) {
        return new ApiError(Instant.now(), status, error, message, path, Map.of());
    }
}
```

**`exception/GlobalExceptionHandler.java`**

```java
package com.example.bookstore.exception;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.ConstraintViolation;
import jakarta.validation.ConstraintViolationException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.MessageSourceResolvable;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.ErrorResponse;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.stream.Collectors;

/** Turns every exception from any controller into one JSON error shape. */
@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    @ExceptionHandler(ResourceNotFoundException.class)
    public ResponseEntity<ApiError> notFound(ResourceNotFoundException ex, HttpServletRequest req) {
        return build(HttpStatus.NOT_FOUND, ex.getMessage(), req);
    }

    @ExceptionHandler(DuplicateResourceException.class)
    public ResponseEntity<ApiError> duplicate(DuplicateResourceException ex, HttpServletRequest req) {
        return build(HttpStatus.CONFLICT, ex.getMessage(), req);
    }

    // @Valid on a @RequestBody failed: report every bad field.
    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiError> invalidBody(MethodArgumentNotValidException ex, HttpServletRequest req) {
        Map<String, String> fields = new LinkedHashMap<>();
        ex.getBindingResult().getFieldErrors().forEach(e -> fields.putIfAbsent(e.getField(), e.getDefaultMessage()));
        ApiError body = new ApiError(Instant.now(), 400, "Bad Request", "Validation failed", req.getRequestURI(), fields);
        return ResponseEntity.badRequest().body(body);
    }

    // Rules on @RequestParam / @PathVariable failed (Spring checks these itself since 6.1).
    @ExceptionHandler(HandlerMethodValidationException.class)
    public ResponseEntity<ApiError> invalidParam(HandlerMethodValidationException ex, HttpServletRequest req) {
        String message = ex.getAllErrors().stream()
                .map(MessageSourceResolvable::getDefaultMessage)
                .collect(Collectors.joining("; "));
        return build(HttpStatus.BAD_REQUEST, message, req);
    }

    // The same rules checked by a class marked @Validated (also used outside controllers).
    @ExceptionHandler(ConstraintViolationException.class)
    public ResponseEntity<ApiError> invalidParam(ConstraintViolationException ex, HttpServletRequest req) {
        String message = ex.getConstraintViolations().stream()
                .map(ConstraintViolation::getMessage)
                .collect(Collectors.joining("; "));
        return build(HttpStatus.BAD_REQUEST, message, req);
    }

    // Broken JSON, or "abc" where a number was expected.
    @ExceptionHandler({HttpMessageNotReadableException.class, MethodArgumentTypeMismatchException.class})
    public ResponseEntity<ApiError> unreadable(Exception ex, HttpServletRequest req) {
        return build(HttpStatus.BAD_REQUEST, "Malformed request: check the JSON and parameter types", req);
    }

    // Anything unexpected: log the details for us, show the client nothing sensitive.
    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiError> unexpected(Exception ex, HttpServletRequest req) {
        // Spring's own web errors (unknown URL 404, wrong method 405, wrong content type 415...)
        // already know their status: keep it instead of turning them into 500.
        if (ex instanceof ErrorResponse known) {
            HttpStatus status = HttpStatus.valueOf(known.getStatusCode().value());
            return build(status, known.getBody().getDetail(), req);
        }
        log.error("Unhandled error on {} {}", req.getMethod(), req.getRequestURI(), ex);
        return build(HttpStatus.INTERNAL_SERVER_ERROR, "Something went wrong", req);
    }

    private ResponseEntity<ApiError> build(HttpStatus status, String message, HttpServletRequest req) {
        return ResponseEntity.status(status)
                .body(ApiError.of(status.value(), status.getReasonPhrase(), message, req.getRequestURI()));
    }
}
```

**`service/BookService.java`**: now throws our own exceptions

```java
package com.example.bookstore.service;

import com.example.bookstore.dto.BookRequest;
import com.example.bookstore.dto.BookResponse;
import com.example.bookstore.entity.Book;
import com.example.bookstore.repository.BookRepository;
import lombok.RequiredArgsConstructor;
import com.example.bookstore.exception.DuplicateResourceException;
import com.example.bookstore.exception.ResourceNotFoundException;
import org.springframework.stereotype.Service;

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
            throw new DuplicateResourceException("A book with ISBN " + req.isbn() + " already exists");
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
        return books.findById(id).orElseThrow(() -> new ResourceNotFoundException("Book", id));
    }

    private void copy(BookRequest req, Book book) {
        book.setTitle(req.title());
        book.setAuthor(req.author());
        book.setIsbn(req.isbn());
        book.setPrice(req.price());
        book.setStock(req.stock());
    }

    private BookResponse toResponse(Book b) {
        return new BookResponse(b.getId(), b.getTitle(), b.getAuthor(), b.getIsbn(), b.getPrice(), b.getStock());
    }
}
```

**`controller/BookController.java`**: `@Valid` on bodies, a rule on the search parameter

```java
package com.example.bookstore.controller;

import com.example.bookstore.dto.BookRequest;
import com.example.bookstore.dto.BookResponse;
import com.example.bookstore.service.BookService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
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

## 8. What the Client Sees

```bash
curl -X POST localhost:8080/api/books -H 'Content-Type: application/json' \
  -d '{"title":"","isbn":"123","price":-5}'
```
```json
{"timestamp":"2026-12-25T21:06:38.193Z","status":400,"error":"Bad Request","message":"Validation failed","path":"/api/books",
 "fieldErrors":{"isbn":"Not a valid ISBN-13","author":"Author is required","stock":"Stock is required",
                "title":"Title is required","price":"Price must be more than 0"}}
```

Every problem at once, so the client can fix the whole form in one go.

| Request | Response |
|---|---|
| Same ISBN twice | `409` `"A book with ISBN 978-0143039655 already exists"` |
| `GET /api/books/99` | `404` `"Book 99 not found"` |
| `GET /api/books/search?q=m` | `400` `"Search needs at least 2 letters"` |
| `GET /api/books/abc` | `400` `"Malformed request: check the JSON and parameter types"` |
| Broken JSON `{"title": "oops"` | `400` same message |
| `GET /api/nope` (no such URL) | `404` `"No static resource api/nope."` |
| `PATCH /api/books` (method not mapped) | `405` `"Method 'PATCH' is not supported."` |
| `POST` with `Content-Type: text/plain` | `415` `"Content-Type 'text/plain;charset=UTF-8' is not supported."` |

The last three come from the `ErrorResponse` check in the catch-all handler. Without it, a catch-all `@ExceptionHandler(Exception.class)` turns Spring's own 404/405/415 errors into 500 "Something went wrong". This course's project hit exactly that when a disabled endpoint returned 500 instead of 404.

## 9. ProblemDetail - the Standard Error Format

There's an internet standard for error bodies, **RFC 9457 "Problem Details"** (`application/problem+json`). Spring supports it with the `ProblemDetail` class:

```java
@ExceptionHandler(ResourceNotFoundException.class)
public ProblemDetail notFound(ResourceNotFoundException ex) {
    ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, ex.getMessage());
    pd.setTitle("Book not found");
    pd.setProperty("code", "BOOK_NOT_FOUND");      // any extra fields you like
    return pd;
}
```
```json
{"type":"about:blank","title":"Book not found","status":404,"detail":"Book 99 not found","instance":"/api/books/99","code":"BOOK_NOT_FOUND"}
```

Setting `spring.mvc.problemdetails.enabled: true` makes Spring's *own* errors (405, 415, …) use this format too.

**Which to choose?** Either is fine; what matters is **one shape for the whole API**. Your own `ApiError` is simpler to start with; `ProblemDetail` is the standard. This course uses `ApiError`.

## 10. A Boot 4 Surprise - Missing Numbers

Boot 4 uses **Jackson 3**, which by default **rejects a missing or `null` JSON value for a primitive field** (`int`, `long`, `boolean`). With `int stock` in the record and no `stock` in the JSON, Jackson 2 (Boot 3) quietly used `0`; Jackson 3 fails, and the client only sees "Malformed request".

That's why `BookRequest` uses `Integer stock` with `@NotNull`: a missing value becomes a clear `"stock":"Stock is required"`.

**Rule:** in request DTOs, use wrapper types (`Integer`, `Long`, `Boolean`, `BigDecimal`) plus `@NotNull`, not primitives.

## 11. Common Mistakes

| Mistake | Symptom | Fix |
|---|---|---|
| Rules on the record, but no `@Valid` on the parameter | Bad data accepted | `@Valid @RequestBody` |
| `@NotNull` on text | `""` and `"   "` accepted | `@NotBlank` |
| `@Size`/`@Min` alone | `null` accepted | Add `@NotNull` / `@NotBlank` |
| Primitive `int` in a request DTO (Boot 4) | "Malformed request" instead of a field error | `Integer` + `@NotNull` |
| Catching exceptions in every controller method | Duplicate code, inconsistent errors | One `@RestControllerAdvice` |
| Returning `ex.getMessage()` for unexpected errors | Leaks SQL, class names, internals | Log it; reply "Something went wrong" |
| Throwing `ResponseStatusException` from services | Services tied to HTTP | Throw domain exceptions; map them in the handler |
| Forgetting to log 500s | Errors vanish; you can't debug | `log.error(..., ex)` in the catch-all |
| Catch-all handler without the `ErrorResponse` check | Unknown URLs and wrong methods return 500 | Keep the status of Spring's `ErrorResponse` exceptions |

## 12. Terms Explained

| Term | Meaning |
|---|---|
| Validation | Checking input against rules before using it |
| Jakarta Bean Validation | The standard validation annotations (`jakarta.validation.constraints`) |
| Hibernate Validator | The library that runs those annotations |
| Constraint | One rule, like `@NotBlank` |
| `@Valid` | Validate this object (and nested `@Valid` objects) |
| `@Validated` | Spring's switch for method-parameter checking and validation groups |
| `ConstraintValidator` | The class that implements a custom rule |
| `@RestControllerAdvice` | A class whose handlers apply to all controllers |
| `@ExceptionHandler` | A method that turns one exception type into a response |
| `MethodArgumentNotValidException` | Thrown when `@Valid @RequestBody` fails |
| `HandlerMethodValidationException` | Thrown when rules on request params/path variables fail |
| `ProblemDetail` | Spring's class for RFC 9457 standard error bodies |
| Domain exception | An exception named after a business problem (`ResourceNotFoundException`) |

## 13. Weekly Build - Bulletproof Inputs

**Requirements:**
1. Add the rules in section 7 to `BookRequest`, including the custom `@Isbn`.
2. Create `ResourceNotFoundException`, `DuplicateResourceException`, `ApiError` and `GlobalExceptionHandler`.
3. Remove every `ResponseStatusException` from the service.
4. Add a `@Pattern` rule: titles can't start or end with a space.
5. Add a custom `@ValidPublisher` annotation that only accepts publishers from a fixed list.
6. Bonus: switch the handler to `ProblemDetail` on a branch, compare the two.

**Checklist:**
- [ ] Sending `{}` returns 400 listing every required field
- [ ] Every error (400, 404, 409, 500) has the same JSON shape
- [ ] Force a bug (`int x = 1 / 0;` in a method): the client sees "Something went wrong", the log has the full stack trace
- [ ] No controller method has a `try/catch`

## 14. Interview Questions

1. **How do you validate a request body in Spring?** Put constraints on the DTO's fields and `@Valid` on the `@RequestBody` parameter; failures throw `MethodArgumentNotValidException`.
2. **`@NotNull` vs `@NotEmpty` vs `@NotBlank`?** Not null / not null and not empty / not null and contains a non-space character.
3. **`@Valid` vs `@Validated`?** `@Valid` is standard and cascades to nested objects; `@Validated` is Spring's, enables method validation on a class and supports groups.
4. **How do you write a custom constraint?** An annotation with `@Constraint(validatedBy = X.class)` and a class implementing `ConstraintValidator<Annotation, Type>`.
5. **What is `@RestControllerAdvice`?** A global component whose `@ExceptionHandler` methods handle exceptions from all controllers.
6. **How does Spring pick an `@ExceptionHandler`?** The closest match in the exception's class hierarchy.
7. **What should a 500 response contain?** A generic message; full details go to the logs, never to the client.
8. **What is `ProblemDetail`?** Spring's implementation of RFC 9457, a standard JSON error format.
9. **Why not throw `ResponseStatusException` from services?** It ties business code to HTTP; domain exceptions keep layers separate.
10. **Why use wrapper types in request DTOs?** To tell "missing" from 0 and get a clear validation error; in Boot 4 (Jackson 3), primitives with missing values fail deserialisation.

## 15. Cheat Sheet

```text
DEPENDENCY  spring-boot-starter-validation
TEXT        @NotBlank @Size(max=200) @Pattern(regexp="…") @Email
NUMBERS     @NotNull @Positive @PositiveOrZero @Min @Max @DecimalMin(value="0.0", inclusive=false) @Digits(integer=8, fraction=2)
DATES       @Past @PastOrPresent @Future
NESTED      @Valid Address a      List<@Valid Line> lines
TRIGGER     @Valid @RequestBody Dto d        @RequestParam @Size(min=2) String q
EXCEPTIONS  body → MethodArgumentNotValidException   params → HandlerMethodValidationException
            @Validated class → ConstraintViolationException
CUSTOM      @Constraint(validatedBy=V.class) @interface X   +   class V implements ConstraintValidator<X, String>
HANDLER     @RestControllerAdvice  +  @ExceptionHandler(E.class) → ResponseEntity<ApiError> / ProblemDetail
RULES       one error shape · log 500s · never leak internals · wrapper types in DTOs (Jackson 3)
```
