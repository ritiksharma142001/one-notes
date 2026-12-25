---
mdx:
  format: md
---

# Week 1 - Spring Core and Maven

> **Goal of this week:** understand the one idea everything in Spring is built on: **you don't create your objects, Spring does, and it hands each object the other objects it needs.** You'll also learn Maven, the tool that downloads libraries and builds your project.
>
> **Prerequisites:** basic Java (classes, interfaces, constructors). JDK 17 installed.
>
> Previous: [Course index](00_Spring_Boot_Course_Index.md) · Next: [Week 2 - Spring Boot Fundamentals](02_Week_2_Spring_Boot_Fundamentals.md)

## Table of Contents
1. [What Spring Is and Why It Exists](#1-what-spring-is-and-why-it-exists)
2. [Maven - Building and Dependencies](#2-maven---building-and-dependencies)
3. [Inversion of Control and the Container](#3-inversion-of-control-and-the-container)
4. [Dependency Injection](#4-dependency-injection)
5. [Declaring Beans - Annotations and Java Config](#5-declaring-beans---annotations-and-java-config)
6. [Choosing Between Beans - Primary and Qualifier](#6-choosing-between-beans---primary-and-qualifier)
7. [Bean Scopes](#7-bean-scopes)
8. [Bean Lifecycle](#8-bean-lifecycle)
9. [Common Mistakes](#9-common-mistakes)
10. [Terms Explained](#10-terms-explained)
11. [Weekly Build - Notification Service](#11-weekly-build---notification-service)
12. [Interview Questions](#12-interview-questions)
13. [Cheat Sheet](#13-cheat-sheet)

---

## 1. What Spring Is and Why It Exists

**What is it?** Spring is a Java framework: a large set of ready-made code for building applications, especially servers. **Spring Boot** (next week) sits on top of Spring and sets most things up for you.

**Why needed?** Imagine an online shop with an `OrderService` that needs a `PaymentService`, which needs an `HttpClient` and a `Config`, which needs… Without help, you write this in `main`:

```java
Config config = new Config("payments.properties");
HttpClient http = new HttpClient(config.timeout());
PaymentService payments = new PaymentService(http, config.apiKey());
EmailSender email = new EmailSender(config.smtpHost());
OrderService orders = new OrderService(payments, email);
```

With 200 classes this becomes unmanageable: every class must know how to build everything it uses, and swapping `EmailSender` for a fake one in a test means editing code everywhere.

Spring solves this by **building and connecting the objects for you**. You describe *what* you need; Spring figures out *how* and in what order. On top of that core, Spring gives you web servers, database access, security, testing tools and much more, all wired the same way.

## 2. Maven - Building and Dependencies

**What is it?** Maven is a build tool. It reads one file, `pom.xml`, and from it:
- downloads the libraries ("dependencies") your code uses, plus the libraries *they* use,
- compiles your code, runs your tests and packages everything into a `.jar` file.

**Why needed?** Without it you'd download dozens of `.jar` files by hand and work out compatible versions yourself.

**How it works - a minimal `pom.xml`:**

```xml
<project xmlns="http://maven.apache.org/POM/4.0.0">
  <modelVersion>4.0.0</modelVersion>

  <!-- The project's coordinates: who made it, its name, its version -->
  <groupId>com.example</groupId>
  <artifactId>notifications</artifactId>
  <version>1.0.0</version>

  <properties>
    <maven.compiler.release>17</maven.compiler.release>
  </properties>

  <dependencies>
    <!-- Spring's core container -->
    <dependency>
      <groupId>org.springframework</groupId>
      <artifactId>spring-context</artifactId>
      <version>7.1.1</version>
    </dependency>
    <!-- @PostConstruct and @PreDestroy (Spring Boot adds this for you) -->
    <dependency>
      <groupId>jakarta.annotation</groupId>
      <artifactId>jakarta.annotation-api</artifactId>
      <version>3.0.0</version>
    </dependency>
    <!-- Only needed to run tests, not shipped in the app -->
    <dependency>
      <groupId>org.junit.jupiter</groupId>
      <artifactId>junit-jupiter</artifactId>
      <version>6.1.3</version>
      <scope>test</scope>
    </dependency>
  </dependencies>
</project>
```

Every library is found by its three **coordinates**: `groupId:artifactId:version`. Maven downloads them from **Maven Central** (a public library store) into `~/.m2/repository` on your computer, once.

**Standard folder layout** (Maven expects it, so you never configure paths):

```text
src/main/java        your code
src/main/resources   settings files, templates
src/test/java        tests
target/              build output (created by Maven, never commit it)
```

**The build lifecycle.** Maven runs *phases* in a fixed order. Asking for a later phase runs every earlier one first:

| Phase | What happens |
|---|---|
| `validate` | Checks the `pom.xml` is correct |
| `compile` | Compiles `src/main/java` into `target/classes` |
| `test` | Compiles and runs the tests |
| `package` | Builds the `.jar` in `target/` |
| `verify` | Runs extra checks (integration tests, if set up) |
| `install` | Copies the jar into your local `~/.m2` so other projects can use it |
| `deploy` | Uploads it to a shared repository |

```bash
mvn compile           # just compile
mvn test              # compile + run tests
mvn package           # compile + test + build the jar
mvn clean package     # delete target/ first, then build from scratch
mvn package -DskipTests   # build without running tests (use rarely)
./mvnw package        # same, using the project's Maven wrapper (no install needed)
```

**Dependency scopes** decide where a library is available:

| Scope | Compile | Tests | Shipped in the app | Example |
|---|---|---|---|---|
| `compile` (default) | yes | yes | yes | Spring |
| `runtime` | no | yes | yes | Database drivers |
| `test` | no | yes | no | JUnit, Mockito |
| `provided` | yes | yes | no (the server provides it) | Servlet API in old WAR apps |

**Transitive dependencies:** if you add library A, and A needs B, Maven adds B for you. See the whole tree with `mvn dependency:tree`.

## 3. Inversion of Control and the Container

**What is it?** *Inversion of Control (IoC)* means the framework, not your code, controls when objects are created and connected. The part of Spring that does this is the **IoC container**, represented in code by an `ApplicationContext`.

**Why needed?** It removes all the `new` wiring from your code. Your classes only say "I need a `MessageSender`"; they never decide which one or how to build it.

**How it works:**
1. You mark classes Spring should manage (with annotations like `@Component`) or write methods that build them (`@Bean`).
2. You start a container and tell it where to look.
3. The container creates each object (a **bean**), works out what each one needs, creates those first, and connects them.
4. You ask the container for the beans you want. (In a Boot web app you never even do that: Spring calls your code.)

```java
try (var ctx = new AnnotationConfigApplicationContext(AppConfig.class)) {
    OrderService orders = ctx.getBean(OrderService.class);
    orders.placeOrder("Asha");
}
```

A **bean** is just an ordinary Java object that the Spring container created and manages. Nothing special about the class itself.

## 4. Dependency Injection

**What is it?** *Dependency injection (DI)* is how the container gives a bean the other beans it needs (its **dependencies**). It's the main way Spring does IoC.

**Why needed?** Classes become loosely coupled: `OrderService` depends on the `MessageSender` *interface*, not on `SmsSender`. You can switch to email, or to a fake in tests, without touching `OrderService`.

**Three ways to inject:**

```java
// 1. Constructor injection (recommended)
@Service
class OrderService {
    private final MessageSender sender;
    OrderService(MessageSender sender) {   // Spring calls this with a MessageSender bean
        this.sender = sender;
    }
}

// 2. Setter injection (for optional dependencies)
@Service
class ReportService {
    private MessageSender sender;
    @Autowired
    void setSender(MessageSender sender) { this.sender = sender; }
}

// 3. Field injection (avoid)
@Service
class LegacyService {
    @Autowired
    private MessageSender sender;
}
```

**Why constructor injection wins:**
- Fields can be `final`: the object is complete and can't change afterwards.
- Missing dependencies fail at startup, not with a `NullPointerException` later.
- In tests you can just call `new OrderService(fakeSender)`, no Spring needed.
- A constructor with 9 parameters is an obvious sign the class does too much.

If a class has **one** constructor, Spring uses it automatically; `@Autowired` isn't needed. With Lombok (week 3), `@RequiredArgsConstructor` writes that constructor for every `final` field:

```java
@Service
@RequiredArgsConstructor
class OrderService {
    private final MessageSender sender;   // injected through the generated constructor
}
```

## 5. Declaring Beans - Annotations and Java Config

There are two ways to tell Spring about a bean.

**A. Annotate the class (component scanning).** Spring scans packages for these annotations:

| Annotation | Use it on | Extra behaviour |
|---|---|---|
| `@Component` | Any general bean | - |
| `@Service` | Business logic classes | None, it documents intent |
| `@Repository` | Database access classes | Converts database exceptions into Spring's `DataAccessException` |
| `@Controller` / `@RestController` | Web request handlers (week 3) | Handles HTTP requests |

`@Service`, `@Repository` and `@Controller` are all specialised `@Component`s.

**B. Write a `@Bean` method in a `@Configuration` class.** Use this for classes you didn't write (from a library), or when building the object needs logic:

```java
@Configuration
@ComponentScan("com.example.notifications")   // also scan for @Component classes here
class AppConfig {

    @Bean                                      // the method's return value becomes a bean
    Clock clock() {
        return Clock.systemDefaultZone();
    }

    @Bean
    RetryPolicy retryPolicy(AppSettings settings) {   // parameters are injected too
        return new RetryPolicy(settings.maxRetries());
    }
}
```

The bean's name is the method name (`clock`) or, for scanned classes, the class name with a lowercase first letter (`orderService`), unless you give one: `@Component("email")`.

**Old-style XML configuration** (`beans.xml`) still exists in older projects. You'll recognise it, but new code uses annotations and Java config.

## 6. Choosing Between Beans - Primary and Qualifier

**The problem:** two beans implement the same interface. Which one does `OrderService(MessageSender sender)` get? Spring refuses to guess and fails at startup with `NoUniqueBeanDefinitionException`.

**Solutions:**

```java
interface MessageSender { String send(String to, String text); }

@Component("email")
class EmailSender implements MessageSender {
    public String send(String to, String text) { return "Email to " + to + ": " + text; }
}

@Component("sms")
@Primary                      // the default when nobody asks for a specific one
class SmsSender implements MessageSender {
    public String send(String to, String text) { return "SMS to " + to + ": " + text; }
}

@Service
class OrderService {
    private final MessageSender sender;        // gets the @Primary one: SmsSender
    private final MessageSender emailSender;   // asks for the bean named "email"

    OrderService(MessageSender sender, @Qualifier("email") MessageSender emailSender) {
        this.sender = sender;
        this.emailSender = emailSender;
    }

    String placeOrder(String customer) {
        return sender.send(customer, "Order placed") + " | " + emailSender.send(customer, "Invoice attached");
    }
}
```

`placeOrder("Asha")` returns `SMS to Asha: Order placed | Email to Asha: Invoice attached`.

You can also inject **all** implementations: `List<MessageSender> senders` gets every one, and `Map<String, MessageSender>` gets them keyed by bean name. That's handy for "send through every channel" or a strategy picked at runtime.

## 7. Bean Scopes

**What is it?** A scope decides how many instances of a bean exist.

| Scope | Instances | Typical use |
|---|---|---|
| `singleton` (default) | One per container, shared by everyone | Services, repositories, controllers: almost everything |
| `prototype` | A new one every time it's requested | Objects that hold per-use state |
| `request` | One per HTTP request (web apps) | Per-request data |
| `session` | One per user session (web apps) | A shopping cart in a server-rendered app |

```java
@Configuration
class AppConfig {
    @Bean Counter singletonCounter() { return new Counter(); }

    @Bean @Scope("prototype")
    Counter prototypeCounter() { return new Counter(); }
}

ctx.getBean("singletonCounter") == ctx.getBean("singletonCounter");   // true: same object
ctx.getBean("prototypeCounter") == ctx.getBean("prototypeCounter");   // false: new each time
```

**Important consequence:** a singleton is shared by every request at the same time, across many threads. **Never keep per-user or per-request data in a field of a singleton.** Keep services *stateless*: data comes in as method parameters and goes out as return values.

## 8. Bean Lifecycle

The container takes every bean through the same steps:

```mermaid
flowchart LR
    A["Create<br/>(constructor)"] --> B["Inject<br/>dependencies"]
    B --> C["@PostConstruct<br/>method"]
    C --> D["Ready:<br/>in use"]
    D --> E["@PreDestroy method<br/>(on shutdown)"]
```

```java
@Component
class CacheWarmer {
    @PostConstruct          // runs once, after injection: safe to use dependencies here
    void load() { System.out.println("Loading cache"); }

    @PreDestroy             // runs when the container closes (singletons only)
    void flush() { System.out.println("Saving cache"); }
}
```

`@PostConstruct` and `@PreDestroy` come from `jakarta.annotation` (the `jakarta.annotation-api` dependency in the `pom.xml` above; Spring Boot includes it for you). The same can be done with `@Bean(initMethod = "load", destroyMethod = "flush")`. Spring does **not** call `@PreDestroy` on prototype beans: it hands them out and forgets them.

## 9. Common Mistakes

| Mistake | What happens | Fix |
|---|---|---|
| Calling `new OrderService(...)` yourself | That object isn't a bean: nothing is injected, `@Transactional` etc. don't work | Let Spring create it; inject it where needed |
| Class outside the scanned package | `NoSuchBeanDefinitionException` | Keep classes in or below the package of the main/config class |
| Two beans of the same type | `NoUniqueBeanDefinitionException` | `@Primary`, `@Qualifier` or inject a `List` |
| Field injection everywhere | Hidden dependencies, hard to test | Constructor injection with `final` fields |
| Per-user data in a singleton's field | Users see each other's data under load | Keep services stateless |
| Circular dependency (A needs B, B needs A) | Startup fails | Move the shared logic into a third bean; usually a design smell |

## 10. Terms Explained

| Term | Meaning |
|---|---|
| Framework | Ready-made code that calls *your* code (as opposed to a library, which your code calls) |
| Maven | Build tool: downloads dependencies, compiles, tests, packages |
| `pom.xml` | Maven's project file ("Project Object Model") |
| Dependency | A library your project uses; also, an object another object needs |
| Coordinates | `groupId:artifactId:version`, the address of a library |
| Transitive dependency | A library pulled in because another library needs it |
| Scope (Maven) | Where a dependency is available: compile, runtime, test, provided |
| IoC (Inversion of Control) | The framework creates and connects objects instead of your code |
| IoC container / `ApplicationContext` | Spring's object factory and registry |
| Bean | An object created and managed by the container |
| DI (Dependency Injection) | The container passing a bean the beans it needs |
| Component scanning | Spring searching packages for `@Component` classes |
| `@Configuration` / `@Bean` | A class of factory methods; each `@Bean` method's result is a bean |
| `@Primary` / `@Qualifier` | Pick the default bean / pick a bean by name |
| Bean scope | How many instances: singleton, prototype, request, session |
| Stateless | Keeps no per-call data in fields |

## 11. Weekly Build - Notification Service

Build a plain Spring (not Boot) app that sends notifications.

**Requirements:**
1. A `MessageSender` interface with `EmailSender`, `SmsSender` and `WhatsAppSender` implementations.
2. `SmsSender` is the default (`@Primary`).
3. An `OrderService` that sends "Order placed" through the default sender and the invoice through email (`@Qualifier`).
4. A `BroadcastService` that injects `List<MessageSender>` and sends a message through every channel.
5. A `Counter` bean as singleton and another as prototype; prove the difference.
6. A bean with `@PostConstruct` and `@PreDestroy` that prints when it starts and stops.
7. `main` starts an `AnnotationConfigApplicationContext`, uses the services, then closes the context.

**Checklist:**
- [ ] `mvn package` builds with no errors
- [ ] No `new` for any service in your code except inside `@Bean` methods
- [ ] All dependencies arrive through constructors, fields are `final`
- [ ] The broadcast prints three lines, one per channel
- [ ] "stopping" prints when the context closes

**Solution sketch** (this exact code runs as a test in the course project):

```java
@Configuration
@ComponentScan(basePackageClasses = AppConfig.class)
class AppConfig {
    @Bean Counter singletonCounter() { return new Counter(); }
    @Bean @Scope("prototype") Counter prototypeCounter() { return new Counter(); }
}

@Service
class BroadcastService {
    private final List<MessageSender> senders;
    BroadcastService(List<MessageSender> senders) { this.senders = senders; }
    void broadcast(String to, String text) {
        senders.forEach(s -> System.out.println(s.send(to, text)));
    }
}

public class Main {
    public static void main(String[] args) {
        try (var ctx = new AnnotationConfigApplicationContext(AppConfig.class)) {
            System.out.println(ctx.getBean(OrderService.class).placeOrder("Asha"));
            ctx.getBean(BroadcastService.class).broadcast("Asha", "Sale starts today");
        }   // closing the context runs @PreDestroy
    }
}
```

## 12. Interview Questions

1. **What is IoC?** The framework, not your code, creates objects and connects them. Spring's container does it.
2. **What is dependency injection, and how is it different from IoC?** IoC is the principle; DI is the technique: dependencies are passed into an object (constructor/setter) instead of the object creating them.
3. **Constructor, setter or field injection: which and why?** Constructor: `final` fields, fails fast at startup, easy to test without Spring. Setters only for optional dependencies.
4. **What is a bean?** An object the Spring container creates, configures and manages.
5. **`@Component` vs `@Bean`?** `@Component` goes on your own class and is found by scanning. `@Bean` goes on a method in a `@Configuration` class; use it for library classes or custom creation logic.
6. **Difference between `@Component`, `@Service`, `@Repository`, `@Controller`?** All are components. `@Service` documents intent, `@Repository` adds database exception translation, `@Controller` handles web requests.
7. **Two beans implement one interface. What happens and how do you fix it?** Startup fails with `NoUniqueBeanDefinitionException`. Use `@Primary`, `@Qualifier`, or inject a `List`/`Map`.
8. **What scopes exist and what is the default?** Singleton (default), prototype, request, session, application.
9. **Is a singleton bean thread-safe?** Not automatically. It's shared by all threads, so keep it stateless or protect shared state.
10. **What does `mvn package` do?** Runs validate, compile, test and package, producing the jar in `target/`.

## 13. Cheat Sheet

```text
MAVEN
  mvn clean package          rebuild + jar          mvn dependency:tree    see all libraries
  scopes: compile | runtime | test | provided       coordinates: groupId:artifactId:version
  lifecycle: validate → compile → test → package → verify → install → deploy

CONTAINER
  new AnnotationConfigApplicationContext(AppConfig.class)    start
  ctx.getBean(Type.class) / ctx.getBean("name")              ask (rare in Boot apps)

DECLARE BEANS
  @Component @Service @Repository @Controller     on your classes (scanned)
  @Configuration + @Bean                          factory methods
  @ComponentScan("pkg")                           where to scan

INJECT
  constructor (preferred, final fields)  |  @Autowired setter (optional deps)  |  field (avoid)
  @Primary = default    @Qualifier("name") = pick one    List<T> = all of them

SCOPES        singleton (default) | prototype | request | session
LIFECYCLE     constructor → inject → @PostConstruct → in use → @PreDestroy
```
