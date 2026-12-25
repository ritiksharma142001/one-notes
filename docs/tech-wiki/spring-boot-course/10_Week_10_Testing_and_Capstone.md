---
mdx:
  format: md
---

# Week 10 - Testing and Capstone

> **Goal of this week:** prove the app works and keeps working. Write unit tests with JUnit and Mockito, test each layer with Spring's test slices, test the whole app end to end, package it for production, and then build a project of your own from scratch.
>
> **Prerequisites:** [Week 9](09_Week_9_JWT_OAuth2_and_Roles.md): the finished bookstore.
>
> Previous: [Week 9 - JWT, OAuth2 and Roles](09_Week_9_JWT_OAuth2_and_Roles.md) · Back to the [course index](00_Spring_Boot_Course_Index.md)

## Table of Contents
1. [Why Automated Tests](#1-why-automated-tests)
2. [The Test Pyramid in Spring](#2-the-test-pyramid-in-spring)
3. [Test Dependencies in Boot 4](#3-test-dependencies-in-boot-4)
4. [JUnit Basics](#4-junit-basics)
5. [AssertJ - Readable Checks](#5-assertj---readable-checks)
6. [Unit Tests With Mockito](#6-unit-tests-with-mockito)
7. [Controller Tests - WebMvcTest](#7-controller-tests---webmvctest)
8. [Repository Tests - DataJpaTest](#8-repository-tests---datajpatest)
9. [HTTP Client Tests - MockRestServiceServer](#9-http-client-tests---mockrestserviceserver)
10. [Full Application Tests - SpringBootTest](#10-full-application-tests---springboottest)
11. [Running Tests and Reading Results](#11-running-tests-and-reading-results)
12. [Packaging and Running in Production](#12-packaging-and-running-in-production)
13. [Download the Finished Project](#13-download-the-finished-project)
14. [Capstone Project](#14-capstone-project)
15. [What to Learn Next](#15-what-to-learn-next)
16. [Common Mistakes](#16-common-mistakes)
17. [Terms Explained](#17-terms-explained)
18. [Interview Questions](#18-interview-questions)
19. [Cheat Sheet](#19-cheat-sheet)

---

## 1. Why Automated Tests

Every change can break something that used to work. Clicking through the app by hand after each change is slow and you'll skip things. Automated tests:
- run in seconds, every time, exactly the same way,
- let you change code without fear (refactoring),
- document how the code is meant to behave,
- caught real bugs while this course was written: an ISBN with a wrong check digit in the sample data, a test that only passed in a certain order, and a disabled endpoint returning 500 instead of 404.

## 2. The Test Pyramid in Spring

```mermaid
flowchart TB
    E["Full app tests<br/>@SpringBootTest<br/>few, slowest, most realistic"]
    S["Slice tests<br/>@WebMvcTest, @DataJpaTest<br/>one layer with real Spring"]
    U["Unit tests<br/>JUnit + Mockito, no Spring<br/>many, milliseconds each"]
    E --- S --- U
```

| Kind | Tests | Starts | Course examples |
|---|---|---|---|
| Unit | One class; its dependencies are mocks | Nothing (plain Java) | `IsbnValidatorTest`, `BookServiceTest`, `CoreSpringTest` |
| Web slice | Controller + JSON + validation + error handler + security | Only web beans | `BookControllerTest` |
| Data slice | Repositories + real SQL on H2 | Only JPA beans | `BookRepositoryTest`, `RelationshipsTest` |
| Client | `RestClient` code against a fake server | Nothing | `BookInfoClientTest` |
| Integration | The whole app: real security, database, JSON | Everything | `BookstoreIntegrationTest` |

Write many fast unit tests, a good number of slice tests, and a few full tests for the most important journeys.

## 3. Test Dependencies in Boot 4

Boot 4 splits test support per feature, matching the main starters. The course project's test dependencies:

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-webmvc-test</artifactId>      <!-- @WebMvcTest, MockMvc, + JUnit, AssertJ, Mockito -->
    <scope>test</scope>
</dependency>
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-data-jpa-test</artifactId>    <!-- @DataJpaTest -->
    <scope>test</scope>
</dependency>
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-security-test</artifactId>    <!-- @WithMockUser -->
    <scope>test</scope>
</dependency>
<!-- start.spring.io also adds the matching -test starter for actuator, validation and oauth2-client -->
```

Versions in this project (Boot 4.2.1): **JUnit Jupiter 6.1.3**, **Mockito 5.24.0**, AssertJ, Hamcrest, JsonPath.

Annotation packages moved in Boot 4. Tutorials for Boot 3 show the old ones:

| Annotation | Boot 4 package |
|---|---|
| `@WebMvcTest`, `@AutoConfigureMockMvc` | `org.springframework.boot.webmvc.test.autoconfigure` |
| `@DataJpaTest` | `org.springframework.boot.data.jpa.test.autoconfigure` |
| `@SpringBootTest` | `org.springframework.boot.test.context` (unchanged) |
| `@MockitoBean` (replaces Boot's removed `@MockBean`) | `org.springframework.test.context.bean.override.mockito` |

## 4. JUnit Basics

```java
class PriceCalculatorTest {

    @BeforeEach void setUp() { ... }          // before every test
    @AfterEach  void tearDown() { ... }       // after every test

    @Test
    void addsGstToThePrice() {               // name says what should happen
        // Arrange: set up
        // Act: call the code
        // Assert: check the result
    }

    @Test @Disabled("until the tax rules are final") void later() { }

    @ParameterizedTest                        // same test, many inputs
    @ValueSource(strings = {"978-8129103420", "9780143039655"})
    void acceptsValidIsbn13(String isbn) { ... }
}
```

Test classes and methods don't need to be `public`. Each test gets a **new instance** of the class, so tests can't leak state through fields.

The ISBN validator (week 4) tested with parameters:

```java
package com.example.bookstore.validation;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;

class IsbnValidatorTest {

    private final IsbnValidator v = new IsbnValidator();

    @ParameterizedTest
    @ValueSource(strings = {"978-8129103420", "9780143039655", "978 81 7371 146 6"})
    void acceptsValidIsbn13(String isbn) {
        assertThat(v.isValid(isbn, null)).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {"978-8129103421", "12345", "978812910342X"})
    void rejectsBadIsbn(String isbn) {
        assertThat(v.isValid(isbn, null)).isFalse();
    }

    @Test
    void leavesEmptyToNotBlank() {
        assertThat(v.isValid(null, null)).isTrue();
    }
}
```

Week 1's container test is a plain JUnit test too: it starts a bare `AnnotationConfigApplicationContext` with no Boot at all:

```java
package com.example.bookstore.core;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.*;
import org.springframework.stereotype.Component;
import org.springframework.stereotype.Service;

import static org.assertj.core.api.Assertions.assertThat;

/** Week 1: the IoC container on its own, without Spring Boot. */
class CoreSpringTest {

    interface MessageSender { String send(String to, String text); }

    @Component("email")
    static class EmailSender implements MessageSender {
        public String send(String to, String text) { return "Email to " + to + ": " + text; }
    }

    @Component("sms")
    @Primary
    static class SmsSender implements MessageSender {
        public String send(String to, String text) { return "SMS to " + to + ": " + text; }
    }

    @Service
    static class OrderService {
        private final MessageSender sender;          // the default (@Primary) sender
        private final MessageSender emailSender;     // picked by name
        OrderService(MessageSender sender, @Qualifier("email") MessageSender emailSender) {
            this.sender = sender;
            this.emailSender = emailSender;
        }
        String placeOrder(String customer) {
            return sender.send(customer, "Order placed") + " | " + emailSender.send(customer, "Invoice attached");
        }
    }

    static class Counter { int n; int next() { return ++n; } }

    @Configuration
    @ComponentScan(basePackageClasses = CoreSpringTest.class,
            includeFilters = @ComponentScan.Filter(type = FilterType.ASSIGNABLE_TYPE, classes = {EmailSender.class, SmsSender.class, OrderService.class}),
            useDefaultFilters = false)
    static class AppConfig {
        @Bean Counter singletonCounter() { return new Counter(); }
        @Bean @Scope("prototype") Counter prototypeCounter() { return new Counter(); }
    }

    @Test
    void containerWiresTheObjects() {
        try (var ctx = new AnnotationConfigApplicationContext(AppConfig.class)) {
            OrderService orders = ctx.getBean(OrderService.class);
            assertThat(orders.placeOrder("Asha")).isEqualTo("SMS to Asha: Order placed | Email to Asha: Invoice attached");
        }
    }

    @Test
    void singletonVsPrototype() {
        try (var ctx = new AnnotationConfigApplicationContext(AppConfig.class)) {
            assertThat(ctx.getBean("singletonCounter")).isSameAs(ctx.getBean("singletonCounter"));
            assertThat(ctx.getBean("prototypeCounter")).isNotSameAs(ctx.getBean("prototypeCounter"));
        }
    }
}
```

## 5. AssertJ - Readable Checks

```java
assertThat(res.id()).isEqualTo(1L);
assertThat(list).hasSize(2).extracting(Book::getTitle).contains("Malgudi Days");
assertThat(optional).isPresent();          // or .isEmpty()
assertThat(price).isGreaterThan(BigDecimal.ZERO);
assertThat(text).startsWith("Book").contains("not found");
assertThatThrownBy(() -> service.get(42L))
        .isInstanceOf(ResourceNotFoundException.class)
        .hasMessage("Book 42 not found");
```

Type `assertThat(x).` and your IDE lists every check that fits `x`'s type.

## 6. Unit Tests With Mockito

**What is it?** A **mock** is a fake object that returns what you tell it and records how it was called. It lets you test `BookService` without a database.

```java
package com.example.bookstore.service;

import com.example.bookstore.dto.BookRequest;
import com.example.bookstore.entity.Author;
import com.example.bookstore.entity.Book;
import com.example.bookstore.exception.DuplicateResourceException;
import com.example.bookstore.exception.ResourceNotFoundException;
import com.example.bookstore.repository.AuthorRepository;
import com.example.bookstore.repository.BookRepository;
import com.example.bookstore.repository.CategoryRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.Optional;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class BookServiceTest {

    @Mock BookRepository books;
    @Mock AuthorRepository authors;
    @Mock CategoryRepository categories;
    @InjectMocks BookService service;

    private final BookRequest req = new BookRequest("Wings of Fire", "978-8173711466", new BigDecimal("299"),
            null, 5, "A. P. J. Abdul Kalam", Set.of());

    @Test
    void createSavesNormalisedIsbnAndReusesAuthor() {
        when(books.existsByIsbn("9788173711466")).thenReturn(false);
        when(authors.findByNameIgnoreCase("A. P. J. Abdul Kalam")).thenReturn(Optional.of(new Author("A. P. J. Abdul Kalam")));
        when(books.save(any(Book.class))).thenAnswer(inv -> {
            Book b = inv.getArgument(0);
            b.setId(1L);
            return b;
        });

        var res = service.create(req);

        assertThat(res.id()).isEqualTo(1L);
        assertThat(res.isbn()).isEqualTo("9788173711466");
        verify(authors, never()).save(any());
    }

    @Test
    void createRejectsDuplicateIsbn() {
        when(books.existsByIsbn("9788173711466")).thenReturn(true);
        assertThatThrownBy(() -> service.create(req)).isInstanceOf(DuplicateResourceException.class);
        verify(books, never()).save(any());
    }

    @Test
    void getMissingBookThrowsNotFound() {
        when(books.findById(42L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.get(42L))
                .isInstanceOf(ResourceNotFoundException.class)
                .hasMessage("Book 42 not found");
    }
}
```

| Mockito | Meaning |
|---|---|
| `@ExtendWith(MockitoExtension.class)` | Let Mockito create the `@Mock` fields |
| `@Mock BookRepository books` | A fake repository |
| `@InjectMocks BookService service` | A real service built with the mocks (constructor injection makes this easy) |
| `when(x.call(args)).thenReturn(v)` | Stub: what the fake returns |
| `.thenThrow(e)`, `.thenAnswer(inv -> ...)` | Throw / compute the answer from the arguments |
| `verify(x).call(args)` | It was called (once) |
| `verify(x, never()).save(any())` | It was never called |
| `any()`, `eq(v)`, `anyLong()` | Argument matchers |
| `ArgumentCaptor<Book>` | Capture what was passed, to inspect it |

`MockitoExtension` is **strict**: a stub your test never uses fails the test, which keeps tests honest.

**What to unit test:** business rules and edge cases (duplicates, missing items, limits). Don't mock what you don't own in complicated ways; for repositories and HTTP, slice tests are clearer.

## 7. Controller Tests - WebMvcTest

`@WebMvcTest(BookController.class)` starts only the web layer: that controller, Jackson, validation, `@RestControllerAdvice` and Spring Security. No database. **MockMvc** sends fake HTTP requests without a real server.

```java
package com.example.bookstore.controller;

import com.example.bookstore.dto.BookResponse;
import com.example.bookstore.exception.ResourceNotFoundException;
import com.example.bookstore.security.JwtAuthFilter;
import com.example.bookstore.security.JwtService;
import com.example.bookstore.security.OAuth2LoginSuccessHandler;
import com.example.bookstore.security.SecurityConfig;
import com.example.bookstore.service.BookService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.math.BigDecimal;
import java.util.List;

import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Only the web layer: the controller, JSON, validation, error handler and security rules. */
@WebMvcTest(BookController.class)
@Import({SecurityConfig.class, JwtAuthFilter.class})
class BookControllerTest {

    @Autowired MockMvc mvc;
    @MockitoBean BookService service;
    @MockitoBean JwtService jwtService;
    @MockitoBean UserDetailsService userDetailsService;
    @MockitoBean OAuth2LoginSuccessHandler oauthSuccess;

    @Test
    void anyoneCanReadABook() throws Exception {
        when(service.get(1L)).thenReturn(new BookResponse(1L, "Malgudi Days", "9780143039655",
                new BigDecimal("250.00"), null, 8, "R. K. Narayan", List.of("Fiction")));
        mvc.perform(get("/api/books/1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Malgudi Days"))
                .andExpect(jsonPath("$.categories[0]").value("Fiction"));
    }

    @Test
    void missingBookGives404InOurErrorShape() throws Exception {
        when(service.get(9L)).thenThrow(new ResourceNotFoundException("Book", 9L));
        mvc.perform(get("/api/books/9"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.message").value("Book 9 not found"))
                .andExpect(jsonPath("$.path").value("/api/books/9"));
    }

    @Test
    void creatingNeedsSignIn() throws Exception {
        mvc.perform(post("/api/books").contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @WithMockUser(roles = "USER")
    void creatingNeedsAdmin() throws Exception {
        mvc.perform(post("/api/books").contentType(MediaType.APPLICATION_JSON).content(VALID))
                .andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(roles = "ADMIN")
    void invalidBodyListsEveryBadField() throws Exception {
        mvc.perform(post("/api/books").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"\",\"isbn\":\"123\",\"price\":-5,\"stock\":0,\"author\":\"X\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.title").value("Title is required"))
                .andExpect(jsonPath("$.fieldErrors.isbn").value("Not a valid ISBN-13"))
                .andExpect(jsonPath("$.fieldErrors.price").value("Price must be more than 0"));
    }

    @Test
    void shortSearchIsRejected() throws Exception {
        mvc.perform(get("/api/books/search").param("q", "a"))
                .andExpect(status().isBadRequest());
    }

    static final String VALID = """
            {"title":"Wings of Fire","isbn":"978-8173711466","price":299,"stock":5,"author":"A. P. J. Abdul Kalam"}
            """;
}
```

- `@MockitoBean` puts a Mockito mock into the Spring context in place of the real bean.
- The test `@Import`s the real `SecurityConfig` and `JwtAuthFilter`, so the security rules are tested for real; their own dependencies are mocked.
- `@WithMockUser(roles = "ADMIN")` runs the request as a signed-in admin without any token (from `spring-security-test`).
- `jsonPath("$.fieldErrors.title")` reads fields from the JSON response.

## 8. Repository Tests - DataJpaTest

`@DataJpaTest` starts JPA, Hibernate and the repositories against an **in-memory database**, and rolls back after each test, so tests don't affect each other.

```java
package com.example.bookstore.repository;

import com.example.bookstore.entity.Author;
import com.example.bookstore.entity.Book;
import com.example.bookstore.entity.Category;
import com.example.bookstore.entity.Review;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;

import java.math.BigDecimal;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

/** Repositories against a real (in-memory H2) database, rolled back after each test. */
@DataJpaTest
class BookRepositoryTest {

    @Autowired BookRepository books;
    @Autowired AuthorRepository authors;
    @Autowired CategoryRepository categories;

    Book blue;

    @BeforeEach
    void setUp() {
        Author bond = authors.save(new Author("Ruskin Bond"));
        Category fiction = categories.save(new Category("Fiction"));
        blue = books.save(book("The Blue Umbrella", "9788129103420", "150", bond, fiction, 12));
        books.save(book("Rusty Runs Away", "9780143333296", "199", bond, fiction, 0));
    }

    @Test
    void derivedQueries() {
        assertThat(books.findByIsbn("9788129103420")).isPresent();
        assertThat(books.findByTitleContainingIgnoreCase("umbrella")).hasSize(1);
        assertThat(books.findByPriceBetweenOrderByPriceAsc(new BigDecimal("100"), new BigDecimal("180"))).hasSize(1);
        assertThat(books.countByAuthorId(blue.getAuthor().getId())).isEqualTo(2);
    }

    @Test
    void pagingAndSorting() {
        var page = books.findByAuthorNameIgnoreCase("ruskin bond", PageRequest.of(0, 1, Sort.by("price").descending()));
        assertThat(page.getTotalElements()).isEqualTo(2);
        assertThat(page.getContent().get(0).getTitle()).isEqualTo("Rusty Runs Away");
    }

    @Test
    void jpqlAndNativeQueries() {
        assertThat(books.findInCategory("FICTION")).hasSize(2);
        Review r = new Review();
        r.setRating(4);
        blue.addReview(r);
        Review r2 = new Review();
        r2.setRating(5);
        blue.addReview(r2);
        books.flush();
        assertThat(books.averageRating(blue.getId())).isEqualTo(4.5);
    }

    @Test
    void reduceStockOnlyWhenEnoughLeft() {
        assertThat(books.reduceStock(blue.getId(), 5)).isEqualTo(1);
        assertThat(books.reduceStock(blue.getId(), 50)).isZero();
    }

    private static Book book(String title, String isbn, String price, Author a, Category c, int stock) {
        Book b = new Book();
        b.setTitle(title);
        b.setIsbn(isbn);
        b.setPrice(new BigDecimal(price));
        b.setAuthor(a);
        b.setCategories(Set.of(c));
        b.setStock(stock);
        return b;
    }
}
```

The relationship and N+1 tests from week 6 are `@DataJpaTest`s too (`RelationshipsTest`).

**H2 vs the real database.** H2 is fast and needs nothing installed, but isn't MySQL: some native SQL and column types behave differently. The next step is **Testcontainers** (`spring-boot-testcontainers` + `@ServiceConnection`), which starts a real MySQL in Docker for the test run.

## 9. HTTP Client Tests - MockRestServiceServer

Tests must never depend on the internet. `MockRestServiceServer` intercepts `RestClient` calls and returns prepared responses:

```java
package com.example.bookstore.client;

import com.example.bookstore.config.BookstoreProperties;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class BookInfoClientTest {

    private final RestClient.Builder builder = RestClient.builder();
    private final MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
    private final BookInfoClient client = new BookInfoClient(builder,
            new BookstoreProperties("Bookstore", 50, null, new BookstoreProperties.BookInfo("https://openlibrary.org")));

    @Test
    void readsTheBook() {
        server.expect(requestTo("https://openlibrary.org/isbn/9780143039655.json"))
                .andRespond(withSuccess("{\"title\":\"Malgudi Days\",\"number_of_pages\":256,\"extra\":1}", MediaType.APPLICATION_JSON));
        assertThat(client.lookup("9780143039655")).get().extracting(BookInfoClient.OpenLibraryBook::title).isEqualTo("Malgudi Days");
    }

    @Test
    void notFoundBecomesEmpty() {
        server.expect(requestTo("https://openlibrary.org/isbn/1.json")).andRespond(withStatus(HttpStatus.NOT_FOUND));
        assertThat(client.lookup("1")).isEmpty();
    }
}
```

It checks both directions: the client called the right URL, and it handled the answer (including a 404) correctly.

## 10. Full Application Tests - SpringBootTest

`@SpringBootTest` starts the **whole** application (dev profile: H2 and the sample data), and `@AutoConfigureMockMvc` gives a MockMvc that goes through the real security filter chain, JWT filter included.

```java
package com.example.bookstore;

import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** The whole app: real security, real database (H2, dev profile with sample data). */
@SpringBootTest
@AutoConfigureMockMvc
class BookstoreIntegrationTest {

    @Autowired MockMvc mvc;

    private String token(String email, String password) throws Exception {
        String body = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.token");
    }

    @Test
    void sampleBooksArePagedAndSorted() throws Exception {
        mvc.perform(get("/api/books").param("sort", "price,desc").param("size", "2"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(2))
                .andExpect(jsonPath("$.items[0].title").value("Wings of Fire"))
                .andExpect(jsonPath("$.totalItems").value(org.hamcrest.Matchers.greaterThanOrEqualTo(3)));
    }

    @Test
    void adminCanCreateUserCannot() throws Exception {
        String admin = token("admin@bookstore.test", "admin12345");
        String json = """
                {"title":"Swami and Friends","isbn":"978-0226568317","price":199,"stock":4,
                 "author":"R. K. Narayan","categories":["Fiction"]}""";
        mvc.perform(post("/api/books").header("Authorization", "Bearer " + admin)
                        .contentType(MediaType.APPLICATION_JSON).content(json))
                .andExpect(status().isCreated())
                .andExpect(header().exists("Location"))
                .andExpect(jsonPath("$.author").value("R. K. Narayan"));
        mvc.perform(post("/api/books").header("Authorization", "Bearer " + admin)
                        .contentType(MediaType.APPLICATION_JSON).content(json))
                .andExpect(status().isConflict());

        String reg = mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"reader@bookstore.test\",\"password\":\"reader12345\",\"name\":\"Reader\"}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String user = JsonPath.read(reg, "$.token");
        mvc.perform(post("/api/books").header("Authorization", "Bearer " + user)
                        .contentType(MediaType.APPLICATION_JSON).content(json))
                .andExpect(status().isForbidden());
        // ...but a signed-in user can review
        mvc.perform(post("/api/books/1/reviews").header("Authorization", "Bearer " + user)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"rating\":5,\"comment\":\"Loved it\"}"))
                .andExpect(status().isCreated());
        mvc.perform(get("/api/books/1/rating")).andExpect(jsonPath("$.average").value(5.0));
    }

    @Test
    void wrongPasswordAndBadTokenGive401() throws Exception {
        mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"admin@bookstore.test\",\"password\":\"nope\"}"))
                .andExpect(status().isUnauthorized());
        mvc.perform(delete("/api/books/1").header("Authorization", "Bearer not.a.token"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void healthIsPublicMetricsAreAdminOnly() throws Exception {
        mvc.perform(get("/actuator/health")).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("UP"));
        mvc.perform(get("/actuator/metrics")).andExpect(status().isUnauthorized());
        mvc.perform(get("/actuator/metrics").header("Authorization", "Bearer " + token("admin@bookstore.test", "admin12345")))
                .andExpect(status().isOk());
    }

    @Test
    void unknownUrlIs404NotA500() throws Exception {
        mvc.perform(get("/api/books/1/nothing-here"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.status").value(404));
    }

    @Test
    void openApiDocsAreServed() throws Exception {
        mvc.perform(get("/v3/api-docs")).andExpect(status().isOk()).andExpect(jsonPath("$.info.title").value("Bookstore API"));
    }
}
```

**Tests share the context.** Spring caches the started application between test classes for speed, so data created in one test is visible in later ones. One assertion in this class first said "exactly 3 books" and failed only when another test happened to run first; it now says "at least 3". Make tests independent of order: use unique data, clean up, or `@Transactional` on the test (rolls back).

## 11. Running Tests and Reading Results

```bash
./mvnw test                                       # all tests
./mvnw test -Dtest=BookServiceTest                # one class
./mvnw test -Dtest='BookControllerTest#creatingNeedsAdmin'   # one method
./mvnw package                                    # tests run before the jar is built
./mvnw -DskipTests package                        # build without tests (not a habit!)
```

Real output from the finished project:

```text
[INFO] Tests run: 6, Failures: 0, Errors: 0, Skipped: 0 -- in com.example.bookstore.BookstoreIntegrationTest
[INFO] Tests run: 7, Failures: 0, Errors: 0, Skipped: 0 -- in com.example.bookstore.validation.IsbnValidatorTest
[INFO] Tests run: 3, Failures: 0, Errors: 0, Skipped: 0 -- in com.example.bookstore.service.BookServiceTest
[INFO] Tests run: 3, Failures: 0, Errors: 0, Skipped: 0 -- in com.example.bookstore.repository.RelationshipsTest
[INFO] Tests run: 4, Failures: 0, Errors: 0, Skipped: 0 -- in com.example.bookstore.repository.BookRepositoryTest
[INFO] Tests run: 2, Failures: 0, Errors: 0, Skipped: 0 -- in com.example.bookstore.core.CoreSpringTest
[INFO] Tests run: 6, Failures: 0, Errors: 0, Skipped: 0 -- in com.example.bookstore.controller.BookControllerTest
[INFO] Tests run: 2, Failures: 0, Errors: 0, Skipped: 0 -- in com.example.bookstore.client.BookInfoClientTest
[INFO] Tests run: 33, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
[INFO] Total time:  23.770 s
```

- **Failure**: an assertion was false (the code gave a wrong answer).
- **Error**: an unexpected exception (often setup: a missing bean, a bad query).
- Details are in `target/surefire-reports/`. Read the *first* error; later ones are usually caused by it.
- In IntelliJ, the green arrow next to a test runs or debugs just that test.

**Coverage** (which lines the tests ran) is measured with the JaCoCo Maven plugin. Aim to cover the important rules, not a number.

## 12. Packaging and Running in Production

Spring Boot builds one **executable jar** containing your code, every library and the embedded Tomcat:

```bash
./mvnw package
java -jar target/bookstore-0.0.1-SNAPSHOT.jar --spring.profiles.active=prod
```

The course project was run this way against a real MySQL 8.4 with these environment variables:

```bash
export DB_HOST=localhost DB_PORT=3306 DB_USER=bookstore DB_PASSWORD=...  JWT_SECRET="$(openssl rand -base64 48)"
# first start only: create the tables
java -jar target/bookstore-0.0.1-SNAPSHOT.jar --spring.profiles.active=prod --spring.jpa.hibernate.ddl-auto=update
# every later start: validate only
java -jar target/bookstore-0.0.1-SNAPSHOT.jar --spring.profiles.active=prod
```

Results: health `UP`, the seven tables created in MySQL, a registered user stored with a `$2a$10$…` hash, and `/v3/api-docs` returning 404 because Swagger is off in `prod`.

**Production checklist:**
- [ ] `prod` profile: real database from env vars, `ddl-auto: validate` (or Flyway), Swagger off, quieter logs
- [ ] `JWT_SECRET` and database password only in the environment
- [ ] HTTPS in front (a load balancer or reverse proxy such as Nginx)
- [ ] Health checks pointed at `/actuator/health/liveness` and `/readiness`
- [ ] Logs collected somewhere searchable
- [ ] `./mvnw test` passes in CI before every deploy

**Docker** (common next step; not run as part of this course's checks): a minimal image for the jar.

```dockerfile
FROM eclipse-temurin:17-jre
WORKDIR /app
COPY target/bookstore-0.0.1-SNAPSHOT.jar app.jar
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]
```

Or let Boot build an image with no Dockerfile: `./mvnw spring-boot:build-image`.

## 13. Download the Finished Project

**[spring-boot-bookstore.zip](https://ritiksharma142001.github.io/one-notes/downloads/spring-boot-bookstore.zip)** (56 KB): the complete project from weeks 4-10, with the Maven wrapper and a README.

It was unzipped into an empty folder and built with `./mvnw package` (all tests passing) before being published. Unzip it, then:

```bash
cd bookstore
./mvnw spring-boot:run            # Windows: mvnw.cmd spring-boot:run
```

Then try Swagger UI at `http://localhost:8080/swagger-ui.html`, sign in with the dev-only test admin `admin@bookstore.test` / `admin12345`, and run the requests from weeks 3-9.

Use it to compare when you're stuck, not instead of typing the code yourself: you learn by writing it.

## 14. Capstone Project

Build a new application **from an empty start.spring.io project**, using every week of the course. Pick one:

| Project | Core resources | Interesting rules |
|---|---|---|
| **Library lending** | Members, books, copies, loans | A member can borrow at most 3 copies; overdue fines; only librarians add books |
| **Clinic appointments** | Doctors, patients, time slots, appointments | No double booking; patients see only their own appointments; cancel up to 2 hours before |
| **Expense splitter** | Groups, members, expenses, settlements | Split equally or by shares; "who owes whom" summary; only group members see a group |
| **Job board** | Companies, jobs, applications | Recruiters post jobs; candidates apply once per job; full-text search by title and city |

**Required (one item per week of the course):**
1. Week 1-2: a Boot 4 project with constructor injection, `dev` and `prod` profiles.
2. Week 3: REST endpoints with correct methods and status codes; DTOs only.
3. Week 4: validation on every input; one `@RestControllerAdvice` error shape.
4. Week 5: MySQL; derived, JPQL and paged queries; `@Transactional` services; auditing.
5. Week 6: at least one one-to-many and one many-to-many; no N+1 on list endpoints (check the SQL log).
6. Week 7: Actuator, Swagger UI, typed `@ConfigurationProperties`, one external API call with timeouts.
7. Week 8-9: registration, BCrypt, JWT login, at least two roles with `@PreAuthorize`; optional Google sign-in.
8. Week 10: unit, `@WebMvcTest`, `@DataJpaTest` and `@SpringBootTest` tests; all passing.
9. A `README.md` saying how to run it, and the project on GitHub with no secrets in its history.

**Stretch goals:** Flyway migrations, Testcontainers with MySQL, refresh tokens, a GitHub Actions workflow running `./mvnw test`, deployment on a cloud host, a small React or Angular front end using CORS.

**Self-review before calling it done:**
- [ ] A stranger can clone it and run it with the README alone
- [ ] Every endpoint is in Swagger with a working example
- [ ] Wrong input never produces a 500
- [ ] A USER can't do any admin action (tested)
- [ ] `git log -p | grep -i secret` finds nothing real

## 15. What to Learn Next

| Topic | Why |
|---|---|
| Flyway / Liquibase | Versioned database changes for real deployments |
| Testcontainers | Tests against the real database in Docker |
| Caching (`@Cacheable`, Redis) | Fast reads for data that rarely changes |
| Transactions in depth | Propagation, isolation, optimistic locking (`@Version`) |
| Docker and CI/CD | Repeatable builds and deploys |
| Spring Cloud / microservices | Service discovery, gateways, config servers, resilience (circuit breakers) |
| Messaging (Kafka, RabbitMQ) | Event-driven systems |
| Observability | Tracing with Micrometer + OpenTelemetry; dashboards |
| WebFlux | Reactive, non-blocking apps |
| Spring AI | Calling AI models from Spring apps |

Related notes in this wiki: [Spring Boot topics guide](../spring/Spring_Boot_Topics_Guide.md), [Advanced Java: Spring Boot](../../advanced-java/spring-boot.md).

## 16. Common Mistakes

| Mistake | Symptom | Fix |
|---|---|---|
| Only `@SpringBootTest` tests | Slow suite nobody runs | Unit and slice tests for most cases |
| Tests that depend on order | Pass alone, fail together | Unique data, cleanup or `@Transactional` tests |
| Calling real external APIs in tests | Flaky, slow, fails offline | `MockRestServiceServer` |
| `@MockBean` in Boot 4 | Doesn't compile (removed) | `@MockitoBean` |
| Boot 3 test imports | `package ... does not exist` | Boot 4 packages (section 3) |
| Mocking everything, testing nothing | Tests pass while the app is broken | Test real behaviour; slices for framework code |
| Asserting only `status().isOk()` | Wrong body goes unnoticed | Check the JSON fields that matter |
| `-DskipTests` by habit | Broken builds reach production | Fix or delete failing tests |
| Testing only the happy path | Bugs in errors and permissions | Test 400, 401, 403, 404, 409 too |

## 17. Terms Explained

| Term | Meaning |
|---|---|
| Unit test | Tests one class alone, dependencies faked |
| Integration test | Tests several parts together (here the whole app) |
| Test slice | A test starting only one layer of Spring (`@WebMvcTest`, `@DataJpaTest`) |
| JUnit Jupiter | The JUnit programming model (`@Test`, `@BeforeEach`…), version 6 in Boot 4 |
| AssertJ | Fluent assertion library: `assertThat(x)...` |
| Mock / stub | A fake object / a canned answer for one of its calls |
| Mockito | The mocking library |
| `@MockitoBean` | Replaces a Spring bean with a Mockito mock in a test context |
| MockMvc | Sends fake HTTP requests through Spring MVC without a server |
| `@WithMockUser` | Runs a test as a fake signed-in user |
| MockRestServiceServer | Fake server for testing `RestClient`/`RestTemplate` code |
| Context caching | Spring reuses the started application across test classes |
| Testcontainers | Starts real services (databases) in Docker for tests |
| Executable jar | One jar with code, libraries and an embedded server |
| Coverage | Which lines tests executed (JaCoCo) |
| CI | Continuous integration: tests run automatically on every push |

## 18. Interview Questions

1. **Unit vs integration test?** A unit test checks one class with its dependencies mocked; an integration test checks parts working together with real infrastructure.
2. **What does `@WebMvcTest` load?** The MVC layer only: the chosen controllers, advice, converters, validation, filters and security; no services or repositories (mock them).
3. **What does `@DataJpaTest` do?** Starts JPA with an embedded database, repositories only, and rolls back each test.
4. **`@SpringBootTest` vs slices?** Full context (slow, realistic) vs one layer (fast, focused).
5. **`@Mock` vs `@MockitoBean`?** `@Mock` is plain Mockito with no Spring; `@MockitoBean` replaces a bean inside a Spring test context.
6. **How do you test secured endpoints?** MockMvc with `@WithMockUser(roles = ...)`, or real tokens in an integration test; assert 401 and 403 cases as well as success.
7. **How do you test code that calls another API?** `MockRestServiceServer` (or WireMock) to fake the server; never call the real one.
8. **Why is constructor injection good for tests?** You can build the class with mocks using `new` (or `@InjectMocks`) without Spring.
9. **How do you make tests independent?** No shared mutable state, unique data, rollback or cleanup, no reliance on execution order.
10. **How is a Spring Boot app deployed?** As an executable jar (`java -jar`) or a container image, with environment-specific settings from profiles and environment variables.

## 19. Cheat Sheet

```text
DEPS       spring-boot-starter-<feature>-test   (webmvc, data-jpa, security, …)   JUnit 6 · Mockito 5 · AssertJ
JUNIT      @Test @BeforeEach @AfterEach @Disabled @ParameterizedTest @ValueSource(strings={…})
ASSERTJ    assertThat(x).isEqualTo(y)  .hasSize(n)  .contains(…)  assertThatThrownBy(() -> …).isInstanceOf(E.class)
MOCKITO    @ExtendWith(MockitoExtension.class) @Mock @InjectMocks
           when(m.f(a)).thenReturn(v)  verify(m).f(a)  verify(m, never()).f(any())
WEB        @WebMvcTest(X.class) + @MockitoBean deps + @Autowired MockMvc
           mvc.perform(get("/x")).andExpect(status().isOk()).andExpect(jsonPath("$.f").value(v))
           @WithMockUser(roles="ADMIN")
DATA       @DataJpaTest → repositories + H2, rolled back per test
CLIENT     MockRestServiceServer.bindTo(builder).build(); server.expect(requestTo(url)).andRespond(withSuccess(json, APPLICATION_JSON))
FULL       @SpringBootTest @AutoConfigureMockMvc
RUN        ./mvnw test   -Dtest=Class#method   reports: target/surefire-reports
SHIP       ./mvnw package → java -jar target/app.jar --spring.profiles.active=prod   (secrets from env)
```
