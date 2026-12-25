---
mdx:
  format: md
---

# Spring Boot 0 to 1 - A 10-Week Course (Index)

> **What this is:** a free, complete path from "I know some Java" to "I can build, secure, test and ship a real Spring Boot REST API". Ten weeks, one topic block per week, one project that grows every week.
>
> **Who it's for:** anyone who knows basic Java (classes, interfaces, lists, maps, exceptions). No Spring, web or database experience needed. Every new word is explained the first time it appears.
>
> **Built on Spring Boot 4.2 and Java 17.** Every code sample in these notes comes from one real project that was compiled and run, with its 33 tests passing, on Spring Boot 4.2.1 (Spring Framework 7.1, Hibernate 7, Jackson 3). Where Boot 4 differs from the older Boot 3 tutorials you'll find online, the notes say so.
>
> **Related notes:** [Spring Boot Topics Guide](../spring/Spring_Boot_Topics_Guide.md) (one-page revision of everything) · [Spring Boot cheat sheet](../../advanced-java/spring-boot.md)

## Table of Contents
1. [How to Use This Course](#1-how-to-use-this-course)
2. [The 10 Weeks](#2-the-10-weeks)
3. [The Project You Build](#3-the-project-you-build)
4. [Setup (Week 0)](#4-setup-week-0)
5. [A Weekly Routine That Works](#5-a-weekly-routine-that-works)
6. [Verification Status](#6-verification-status)

---

## 1. How to Use This Course

- **Read the weeks in order.** Each week uses what the previous one built.
- **Type the code yourself.** Copy-pasting teaches your clipboard, not you. Every week has a **Weekly Build**: try it before you read the solution.
- **Each week has the same parts:**
  1. Concepts, each explained as *What is it? / Why is it needed? / How does it work?*
  2. Code from the real project
  3. **Common mistakes** to avoid
  4. **Terms explained**: every new word in one table
  5. **Weekly Build** with a checklist
  6. **10 interview questions** with short answers
  7. **Cheat sheet** for revision
- **Plan about 8-10 hours a week**: 3-4 hours reading and typing the examples, 4-5 hours on the weekly build, 1 hour on the interview questions.

## 2. The 10 Weeks

| Week | File | What you learn | Weekly build |
|---|---|---|---|
| 1 | [Spring Core and Maven](01_Week_1_Spring_Core_and_Maven.md) | Maven, the IoC container, dependency injection, beans, scopes, `@Configuration` and `@Bean`, `@Primary` and `@Qualifier`, bean lifecycle | **Notification service** wired by Spring, no Boot |
| 2 | [Spring Boot Fundamentals](02_Week_2_Spring_Boot_Fundamentals.md) | Spring Initializr, starters (Boot 4's new modular starters), `@SpringBootApplication`, auto-configuration, what happens inside `run()`, embedded Tomcat, `application.yml`, `@ConfigurationProperties`, profiles, DevTools | **Bookstore skeleton** with typed settings and dev/prod profiles |
| 3 | [Spring MVC and REST APIs](03_Week_3_Spring_MVC_and_REST_APIs.md) | HTTP, REST, `DispatcherServlet`, `@RestController`, path variables, query parameters, request bodies, `ResponseEntity`, status codes, DTOs, Jackson 3, Lombok, layered architecture, H2 | **Books CRUD API** with controller, service and repository layers |
| 4 | [Validation and Exception Handling](04_Week_4_Validation_and_Exception_Handling.md) | Bean Validation, `@Valid` and `@Validated`, a custom `@Isbn` validator, `@RestControllerAdvice`, one error format for the whole API, `ProblemDetail` | **Bulletproof inputs**: every bad request gets a clear 400 |
| 5 | [Spring Data JPA Basics](05_Week_5_Spring_Data_JPA_Basics.md) | ORM, JPA vs Hibernate vs Spring Data, MySQL and DBeaver, entities, repositories, derived queries, JPQL, native SQL, paging and sorting, the persistence context, `@Transactional`, auditing | **Bookstore on MySQL** with search and paging |
| 6 | [JPA Relationships](06_Week_6_JPA_Relationships.md) | One-to-one, one-to-many, many-to-one, many-to-many, owning side and `mappedBy`, cascade, orphan removal, lazy vs eager, the N+1 problem, `@EntityGraph`, `LazyInitializationException` | **Authors, categories and reviews** |
| 7 | [Production-Ready Features](07_Week_7_Production_Ready_Features.md) | Actuator, Swagger / OpenAPI, DevTools, logging, profiles for prod, calling third-party APIs with `RestClient` (and `RestTemplate`) | **ISBN lookup** from Open Library, live docs and health checks |
| 8 | [Spring Security Basics](08_Week_8_Spring_Security_Basics.md) | Authentication vs authorisation, the filter chain, `UserDetailsService`, BCrypt, registration and login, sessions, CSRF, XSS, CORS, security headers | **Users and passwords** done right |
| 9 | [JWT, Google Login and Roles](09_Week_9_JWT_OAuth2_and_Roles.md) | JSON Web Tokens, a JWT filter, stateless APIs, role-based access with `@PreAuthorize`, "Sign in with Google" (OAuth2), refresh tokens | **Secured Bookstore**: admins manage books, users review them |
| 10 | [Testing and Capstone](10_Week_10_Testing_and_Capstone.md) | JUnit 6, AssertJ, Mockito, `@WebMvcTest`, `@DataJpaTest`, `@SpringBootTest`, `@MockitoBean`, testing HTTP clients, packaging and running the jar, the capstone, what to learn next | **33 green tests** and a deployable jar |

```mermaid
flowchart LR
    W1["W1<br/>Spring Core"] --> W2["W2<br/>Boot"]
    W2 --> W3["W3<br/>REST"]
    W3 --> W4["W4<br/>Validation"]
    W4 --> W5["W5<br/>JPA"]
    W5 --> W6["W6<br/>Relations"]
    W6 --> W7["W7<br/>Production"]
    W7 --> W8["W8<br/>Security"]
    W8 --> W9["W9<br/>JWT & OAuth2"]
    W9 --> W10["W10<br/>Testing"]
```

## 3. The Project You Build

One app, the **Bookstore API**, grows across the weeks:

| After week | The Bookstore can… |
|---|---|
| 2 | Start, read typed settings, switch between dev and prod settings |
| 3 | Create, read, update and delete books over HTTP (JSON) |
| 4 | Reject bad input with clear messages; every error has the same JSON shape |
| 5 | Store books in MySQL, search them, page and sort the results |
| 6 | Link books to authors, categories and reviews |
| 7 | Report its health, show interactive API docs, look up books on Open Library |
| 8-9 | Register and log in users, issue JWTs, let only admins change books, sign in with Google |
| 10 | Prove all of it with automated tests and run as a single jar |

The finished project's layout:

```text
bookstore/
├── pom.xml
└── src
    ├── main
    │   ├── java/com/example/bookstore
    │   │   ├── BookstoreApplication.java      main class
    │   │   ├── config/                        settings, OpenAPI, sample data
    │   │   ├── controller/                    REST endpoints (web layer)
    │   │   ├── dto/                           request and response shapes
    │   │   ├── entity/                        database tables as classes
    │   │   ├── exception/                     errors and the global handler
    │   │   ├── repository/                    database access
    │   │   ├── security/                      JWT, users, Google login
    │   │   ├── service/                       business rules
    │   │   ├── client/                        calls to other APIs
    │   │   └── validation/                    the custom @Isbn check
    │   └── resources/application.yml
    └── test/java/com/example/bookstore         unit, slice and full-app tests
```

## 4. Setup (Week 0)

Install these once:

| Tool | Why | Check it works |
|---|---|---|
| **JDK 17 or newer** (Temurin from adoptium.net, or any OpenJDK) | Spring Boot 4 needs Java 17+ | `java -version` |
| **IntelliJ IDEA Community** (free) or VS Code with the "Extension Pack for Java" | Writing and running code | Open a folder, see Java highlighting |
| **Maven** (optional: every project includes the `mvnw` wrapper) | Builds the project | `mvn -v` or `./mvnw -v` |
| **Postman**, **Bruno** or plain `curl` | Calling your API | `curl https://example.com` |
| **MySQL 8** (week 5) and **DBeaver** (free database viewer) | A real database | `mysql --version` |
| **Git** | Saving your work | `git --version` |

You don't need MySQL until week 5: weeks 2-4 use H2, an in-memory database that needs no installation.

## 5. A Weekly Routine That Works

| Day | Do |
|---|---|
| 1 | Read the concepts. Run every example. Change one thing in each and predict what happens. |
| 2 | Read the code walkthrough. Type it into your project. |
| 3-4 | Do the Weekly Build without looking at the solution. Get stuck, read the docs, then peek. |
| 5 | Answer the 10 interview questions out loud, without notes. |
| 6 | Revise with the cheat sheet. Push your code to GitHub with a short README. |

If a week takes longer, take longer. Understanding beats speed.

## 6. Verification Status

| What | Checked on |
|---|---|
| All code compiled | Spring Boot 4.2.1, Java 17, Maven 3.9 |
| Tests | 33 tests (unit, web slice, JPA slice, relationships/N+1, HTTP client, full app): all passing, also from a fresh unzip of the download |
| Running app | Started on Tomcat, sample data loaded; health, paging, validation errors, 401/403/404/405/415, JWT login, tampered tokens, Swagger UI, H2 console, the Open Library lookup and client timeouts all called with `curl` |
| Databases | H2 (dev) and MySQL 8.4 (week 5 and the `prod` profile) |
| Week snapshots | Weeks 1, 3, 4, 5 and 8 were each built and run as their own project, so the code in those lessons works at that point of the course |

Boot 4 surprises found while checking, and covered in the weeks:
- Some properties were renamed: the old `server.error.include-message` had no effect (use `spring.web.error.include-message`), and `spring.http.client.*` became `spring.http.clients.*` (week 2, week 7).
- Jackson 3 rejects a missing JSON field for a primitive `int` (week 4).
- A catch-all `@ExceptionHandler(Exception.class)` turns Spring's own 404/405/415 into 500 unless you keep their status (week 4).
- A lazy `@OneToOne` on the `mappedBy` side still runs one query per row (week 6).
- `RestTemplate` is deprecated for removal since Spring Framework 7.1 (week 7).
- Spring Security blocks the H2 console until you allow it (week 8), and `/swagger-ui.html` needs its own permit (week 7).

**Download:** the finished project is linked in [week 10](10_Week_10_Testing_and_Capstone.md#13-download-the-finished-project).
