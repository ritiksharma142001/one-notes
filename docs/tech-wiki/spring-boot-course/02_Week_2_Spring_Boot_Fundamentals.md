---
mdx:
  format: md
---

# Week 2 - Spring Boot Fundamentals

> **Goal of this week:** create your first Spring Boot app, understand what Boot does for you (starters, auto-configuration, the embedded server) and what actually happens when it starts. Learn to configure it with `application.yml`, typed settings and profiles.
>
> **Prerequisites:** [Week 1](01_Week_1_Spring_Core_and_Maven.md): beans, dependency injection, Maven.
>
> Previous: [Week 1 - Spring Core and Maven](01_Week_1_Spring_Core_and_Maven.md) · Next: [Week 3 - Spring MVC and REST APIs](03_Week_3_Spring_MVC_and_REST_APIs.md)

## Table of Contents
1. [What Spring Boot Adds](#1-what-spring-boot-adds)
2. [Creating a Project with Spring Initializr](#2-creating-a-project-with-spring-initializr)
3. [Starters and the Parent POM](#3-starters-and-the-parent-pom)
4. [The Main Class and SpringBootApplication](#4-the-main-class-and-springbootapplication)
5. [Auto-Configuration](#5-auto-configuration)
6. [What Happens When the App Starts](#6-what-happens-when-the-app-starts)
7. [Configuration - application.yml](#7-configuration---applicationyml)
8. [Typed Settings with ConfigurationProperties](#8-typed-settings-with-configurationproperties)
9. [Profiles - dev and prod](#9-profiles---dev-and-prod)
10. [DevTools and Running the Jar](#10-devtools-and-running-the-jar)
11. [Common Mistakes](#11-common-mistakes)
12. [Terms Explained](#12-terms-explained)
13. [Weekly Build - Bookstore Skeleton](#13-weekly-build---bookstore-skeleton)
14. [Interview Questions](#14-interview-questions)
15. [Cheat Sheet](#15-cheat-sheet)

---

## 1. What Spring Boot Adds

**What is it?** Spring Boot is Spring with sensible defaults. It's not a different framework: it's the same container, beans and injection from week 1, plus:

| Boot feature | What it saves you |
|---|---|
| **Starters** | One dependency per feature instead of 10 libraries with matching versions |
| **Auto-configuration** | Beans created for you (a web server, a database connection, JSON conversion) based on what's on the classpath |
| **Embedded server** | Tomcat runs *inside* your app; no separate server to install |
| **Externalised configuration** | Settings in `application.yml`, environment variables or command-line flags, without code changes |
| **Production features** | Health checks, metrics, logging set up out of the box (week 7) |
| **Executable jar** | `java -jar app.jar` runs everything |

**Why needed?** Plain Spring web apps used to need pages of configuration and a Tomcat installation. With Boot, a working web server is one annotation and one dependency away.

## 2. Creating a Project with Spring Initializr

**Spring Initializr** (start.spring.io, also built into IntelliJ and VS Code) generates a ready project.

1. Open **start.spring.io**.
2. Choose: **Project** Maven, **Language** Java, **Spring Boot** 4.2.x (the newest non-SNAPSHOT), **Java** 17.
3. **Group** `com.example`, **Artifact** `bookstore`, **Package name** `com.example.bookstore`, **Packaging** Jar.
4. **Dependencies**: *Spring Web*, *Validation*, *Lombok*, *Spring Boot DevTools*. (We'll add the rest in later weeks.)
5. Click **Generate**, unzip, open the folder in your IDE.

You get:

```text
bookstore/
├── mvnw, mvnw.cmd          Maven wrapper: runs Maven without installing it
├── pom.xml
└── src
    ├── main/java/com/example/bookstore/BookstoreApplication.java
    ├── main/resources/application.properties
    └── test/java/com/example/bookstore/BookstoreApplicationTests.java
```

Run it: `./mvnw spring-boot:run` (or the green run button next to `main`). You'll see the Spring banner and, near the end:

```text
o.s.boot.tomcat.TomcatWebServer          : Tomcat started on port 8080 (http) with context path '/'
c.e.bookstore.BookstoreApplication       : Started BookstoreApplication in 2.1 seconds
```

Open `http://localhost:8080`: a "Whitelabel Error Page" means the server works; there's just nothing at `/` yet.

## 3. Starters and the Parent POM

**The parent POM** fixes the versions of hundreds of libraries so they're known to work together:

```xml
<parent>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-parent</artifactId>
    <version>4.2.1</version>
</parent>
```

That's why Boot dependencies have **no `<version>`**: the parent decides.

**Starters** are dependencies that bring a whole feature. In **Spring Boot 4 the starters are more modular** than in Boot 3, and each feature has a matching test starter:

| Feature | Boot 4 starter | Boot 3 name you'll see in older tutorials |
|---|---|---|
| REST APIs / web MVC | `spring-boot-starter-webmvc` | `spring-boot-starter-web` |
| Database with JPA | `spring-boot-starter-data-jpa` | same |
| Validation | `spring-boot-starter-validation` | same |
| Security | `spring-boot-starter-security` | same |
| Google / OAuth2 login | `spring-boot-starter-security-oauth2-client` | `spring-boot-starter-oauth2-client` |
| Health, metrics | `spring-boot-starter-actuator` | same |
| Calling other APIs | `spring-boot-starter-restclient` | part of `starter-web` |
| H2 web console | `spring-boot-h2console` | part of the H2 setup |
| Tests for web MVC | `spring-boot-starter-webmvc-test` | `spring-boot-starter-test` (one for everything) |

```xml
<dependencies>
    <dependency>
        <groupId>org.springframework.boot</groupId>
        <artifactId>spring-boot-starter-webmvc</artifactId>
    </dependency>
    <dependency>
        <groupId>org.springframework.boot</groupId>
        <artifactId>spring-boot-starter-validation</artifactId>
    </dependency>
    <dependency>
        <groupId>org.projectlombok</groupId>
        <artifactId>lombok</artifactId>
        <optional>true</optional>
    </dependency>
    <dependency>
        <groupId>org.springframework.boot</groupId>
        <artifactId>spring-boot-starter-webmvc-test</artifactId>
        <scope>test</scope>
    </dependency>
</dependencies>
```

`spring-boot-starter-webmvc` alone brings Spring MVC, embedded Tomcat, Jackson (JSON) and logging.

**The Spring Boot Maven plugin** (already in the generated `pom.xml`) builds the runnable "fat jar" that contains your code *and* every library.

## 4. The Main Class and SpringBootApplication

```java
package com.example.bookstore;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class BookstoreApplication {
    public static void main(String[] args) {
        SpringApplication.run(BookstoreApplication.class, args);
    }
}
```

`@SpringBootApplication` is three annotations in one:

| Part | Does |
|---|---|
| `@SpringBootConfiguration` | This class is a `@Configuration`: it can hold `@Bean` methods |
| `@EnableAutoConfiguration` | Turn on auto-configuration (section 5) |
| `@ComponentScan` | Scan **this package and every package below it** for components |

That last point matters: keep the main class in the top package (`com.example.bookstore`) and every other class in sub-packages (`com.example.bookstore.service`, …). A class in `com.example.other` won't be found.

## 5. Auto-Configuration

**What is it?** Boot ships hundreds of `@Configuration` classes that each create beans **only if certain conditions are true**. For example, the Tomcat configuration only applies if Tomcat is on the classpath; the `DataSource` configuration only if a database driver is present and you haven't defined your own `DataSource`.

**How it works:** each auto-configuration is guarded by conditions like:

| Condition | Applies when |
|---|---|
| `@ConditionalOnClass(X.class)` | Class X is on the classpath (a dependency is present) |
| `@ConditionalOnMissingBean` | You haven't defined that bean yourself |
| `@ConditionalOnProperty("x.enabled")` | A setting is on |
| `@ConditionalOnWebApplication` | The app is a web app |

So the rule is: **Boot backs off when you define your own bean.** Write your own `ObjectMapper` or `PasswordEncoder` bean and Boot's default disappears.

Boot finds its auto-configurations in `META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports` files inside the jars.

**See what was configured and why:** start with `--debug` (or `debug: true` in `application.yml`) to print the **condition evaluation report**: "Positive matches" (applied, and why) and "Negative matches" (skipped, and why). This is the first thing to check when "Boot didn't create my bean".

**Turn one off:** `@SpringBootApplication(exclude = DataSourceAutoConfiguration.class)` or `spring.autoconfigure.exclude=...`.

## 6. What Happens When the App Starts

`SpringApplication.run(...)` in order:

```mermaid
flowchart TD
    A["main() calls SpringApplication.run"] --> B["Decide the app type<br/>(servlet web app)"]
    B --> C["Load configuration:<br/>application.yml, env vars, args, profiles"]
    C --> D["Print the banner,<br/>create the ApplicationContext"]
    D --> E["Component scan + auto-configuration:<br/>register bean definitions"]
    E --> F["Create singleton beans,<br/>inject dependencies, @PostConstruct"]
    F --> G["Start embedded Tomcat<br/>on server.port"]
    G --> H["Run CommandLineRunner /<br/>ApplicationRunner beans"]
    H --> I["Ready: 'Started ... in N seconds'"]
```

Then each HTTP request is handed by Tomcat to Spring's `DispatcherServlet`, which finds the right controller method (week 3).

**Run code at startup** with a `CommandLineRunner` bean, which is how the course project loads sample data:

```java
@Bean
CommandLineRunner hello() {
    return args -> System.out.println("App is up!");
}
```

## 7. Configuration - application.yml

Boot reads settings from `src/main/resources/application.properties` **or** `application.yml` (pick one; YAML is easier to read when nested). Rename the generated file to `application.yml`:

```yaml
spring:
  application:
    name: bookstore

server:
  port: 8080

logging:
  level:
    com.example.bookstore: INFO
```

The same in `.properties` style is `server.port=8080`.

**Where settings can come from** (later ones override earlier ones):
1. `application.yml` inside the jar
2. `application-{profile}.yml` for active profiles
3. Environment variables: `SERVER_PORT=9090` (dots become `_`, all capitals)
4. Command-line arguments: `java -jar app.jar --server.port=9090`

**Boot 4 renamed some properties.** Older tutorials use the Boot 3 names. Some old names no longer work at all; others still work but are deprecated. Two that this course uses:

| Boot 4 name | Boot 3 name in older tutorials | Old name on Boot 4.2.1 |
|---|---|---|
| `spring.web.error.include-message` | `server.error.include-message` | Had no effect when tested |
| `spring.http.clients.connect-timeout` / `read-timeout` | `spring.http.client.connect-timeout` / `read-timeout` | Deprecated, still listed with its replacement |

If a setting seems ignored, check the name in the IDE (it highlights unknown keys) or in the Spring Boot reference.

This lets the **same jar** run anywhere with different settings, and keeps secrets out of the code:

```yaml
bookstore:
  jwt:
    secret: ${JWT_SECRET:change-me-this-dev-secret-is-at-least-32-bytes}   # env var, or this default
```

**Reading one value** with `@Value`:

```java
@Value("${server.port}")
private int port;
```

Fine for one value; for groups of settings use the next section.

## 8. Typed Settings with ConfigurationProperties

**What is it?** A Java record (or class) whose fields are filled from settings with a common prefix.

**Why needed?** Typed, validated, auto-completed in the IDE, and all in one place, instead of `@Value` strings scattered around.

```yaml
bookstore:
  name: Bookstore
  max-page-size: 50
  jwt:
    secret: ${JWT_SECRET:change-me-this-dev-secret-is-at-least-32-bytes}
    expiry-minutes: 60
  book-info:
    base-url: https://openlibrary.org
```

```java
@ConfigurationProperties(prefix = "bookstore")
@Validated                                   // check the values at startup
public record BookstoreProperties(
        @NotBlank String name,
        @Min(1) int maxPageSize,             // max-page-size → maxPageSize (relaxed binding)
        Jwt jwt,
        BookInfo bookInfo
) {
    public record Jwt(@NotBlank String secret, @Min(1) long expiryMinutes) {}
    public record BookInfo(@NotBlank String baseUrl) {}
}
```

Register it once, on any `@Configuration` class:

```java
@Configuration
@EnableConfigurationProperties(BookstoreProperties.class)
public class AppConfig { }
```

Then inject it like any bean:

```java
@RestController
@RequiredArgsConstructor
class InfoController {
    private final BookstoreProperties props;

    @GetMapping("/api/info")
    Map<String, Object> info() {
        return Map.of("name", props.name(), "maxPageSize", props.maxPageSize());
    }
}
```

If `bookstore.name` is missing or `max-page-size` is 0, the app **refuses to start** with a clear message. Much better than failing at 3 a.m. in production.

## 9. Profiles - dev and prod

**What is it?** A profile is a named set of settings (and beans) that only applies when that profile is active.

**Why needed?** On your laptop you want an in-memory database and detailed logs; in production, MySQL and quiet logs. Same code, different settings.

One `application.yml` can hold several profiles, separated by `---`:

```yaml
spring:
  profiles:
    default: dev              # used when nothing else is chosen

---
spring:
  config:
    activate:
      on-profile: dev
  datasource:
    url: jdbc:h2:mem:bookstore

---
spring:
  config:
    activate:
      on-profile: prod
  datasource:
    url: jdbc:mysql://${DB_HOST:localhost}:3306/bookstore
    username: ${DB_USER}
    password: ${DB_PASSWORD}
```

Or use separate files: `application-dev.yml`, `application-prod.yml`.

**Choose the profile:**

```bash
java -jar bookstore.jar --spring.profiles.active=prod
SPRING_PROFILES_ACTIVE=prod java -jar bookstore.jar
```

**Profile-specific beans:**

```java
@Configuration
@Profile("dev")            // only exists when the dev profile is active
public class DataSeeder { ... }
```

## 10. DevTools and Running the Jar

**DevTools** (`spring-boot-devtools`, scope `runtime`, `optional`) restarts the app automatically when you recompile, so you see changes in a second or two. In IntelliJ, enable *Build project automatically* or press Ctrl+F9. DevTools switches itself off in a packaged jar, so it's never in production.

**Build and run the real thing:**

```bash
./mvnw clean package          # creates target/bookstore-0.0.1-SNAPSHOT.jar
java -jar target/bookstore-0.0.1-SNAPSHOT.jar
java -jar target/bookstore-0.0.1-SNAPSHOT.jar --server.port=9090 --spring.profiles.active=prod
```

That one jar is everything needed to run your server on any machine with Java 17+.

## 11. Common Mistakes

| Mistake | Symptom | Fix |
|---|---|---|
| Classes outside the main class's package | Controller returns 404, bean "not found" | Move them under `com.example.bookstore` |
| Port 8080 already in use | `Web server failed to start. Port 8080 was already in use.` | Stop the other app, or `server.port=8081` |
| Adding versions to Boot dependencies | Version clashes | Let the parent POM manage versions |
| Following a Boot 3 tutorial on Boot 4 | `spring-boot-starter-web` "deprecated", test classes not found | Use the Boot 4 starter names (section 3) |
| Both `application.properties` and `application.yml` | Confusing overrides | Keep one |
| Secrets written in `application.yml` and pushed to GitHub | Leaked passwords | `${ENV_VAR}` placeholders; real values in the environment |
| Tabs in YAML | `while scanning for the next token found character '\t'` | Use spaces only |

## 12. Terms Explained

| Term | Meaning |
|---|---|
| Spring Boot | Spring plus defaults, starters, auto-configuration and an embedded server |
| Spring Initializr | Website/tool that generates a new Boot project |
| Starter | A dependency that brings everything for one feature |
| Parent POM | `spring-boot-starter-parent`: fixes compatible versions for all libraries |
| Auto-configuration | Boot's conditional `@Configuration` classes that create default beans |
| Condition evaluation report | What `--debug` prints: which auto-configurations applied and why |
| Embedded server | Tomcat running inside your app's process |
| Classpath | All the classes and jars your app can load |
| `application.yml` | The app's settings file |
| Relaxed binding | `max-page-size`, `maxPageSize` and `MAX_PAGE_SIZE` all map to the same setting |
| `@ConfigurationProperties` | Binds a group of settings to a typed object |
| Profile | A named set of settings/beans, e.g. `dev`, `prod` |
| `CommandLineRunner` | A bean whose `run` method executes once after startup |
| Fat jar | A jar containing your code and every dependency, runnable with `java -jar` |
| DevTools | Automatic restart during development |

## 13. Weekly Build - Bookstore Skeleton

**Requirements:**
1. Generate `bookstore` with Spring Initializr (Boot 4.2.x, Java 17): Spring Web, Validation, Lombok, DevTools.
2. Convert settings to `application.yml` with `bookstore.name`, `bookstore.max-page-size`, `bookstore.jwt.secret` (from `JWT_SECRET` with a dev default) and `bookstore.jwt.expiry-minutes`.
3. Bind them to a validated `BookstoreProperties` record.
4. `GET /api/info` returns the name, max page size and the active profiles (inject `Environment` and call `getActiveProfiles()`).
5. Two profiles: `dev` (default, `logging.level.com.example.bookstore: DEBUG`) and `prod` (`INFO`, port from `PORT` env var with default 8080).
6. A `CommandLineRunner` that logs "Bookstore ready on port N".

**Checklist:**
- [ ] `./mvnw package` produces a jar; `java -jar` starts it
- [ ] `curl localhost:8080/api/info` shows `"profiles":["dev"]`
- [ ] `--spring.profiles.active=prod` switches profile and log level
- [ ] Setting `bookstore.max-page-size: 0` stops startup with a validation message
- [ ] Starting with `--debug` prints the condition evaluation report; find `TomcatWebServer` in the positive matches

## 14. Interview Questions

1. **Spring vs Spring Boot?** Boot is Spring plus starters, auto-configuration, an embedded server and externalised configuration. Same container underneath.
2. **What does `@SpringBootApplication` do?** Combines `@SpringBootConfiguration`, `@EnableAutoConfiguration` and `@ComponentScan` (of its package and sub-packages).
3. **How does auto-configuration work?** Conditional `@Configuration` classes listed in `AutoConfiguration.imports` apply when their conditions match (class present, bean missing, property set).
4. **How do you override an auto-configured bean?** Define your own bean of that type; `@ConditionalOnMissingBean` makes Boot back off. Or exclude the auto-configuration.
5. **What is a starter?** A dependency bundling everything for a feature with compatible versions.
6. **How does Boot find out what to configure?** It checks the classpath, existing beans and properties against each auto-configuration's conditions.
7. **Order of configuration sources?** Command-line args override env vars, which override profile files, which override `application.yml`.
8. **`@Value` vs `@ConfigurationProperties`?** `@Value` for a single value; `@ConfigurationProperties` for typed, validated groups.
9. **What is a profile and how do you activate one?** A named set of settings/beans; activate with `spring.profiles.active` (arg, env var or file).
10. **What happens inside `SpringApplication.run`?** Loads config, creates the context, scans and auto-configures, creates beans, starts the embedded server, runs runners.

## 15. Cheat Sheet

```text
CREATE      start.spring.io → Maven, Java 17, Boot 4.2.x → Generate
RUN         ./mvnw spring-boot:run      ./mvnw clean package && java -jar target/*.jar
MAIN        @SpringBootApplication = @SpringBootConfiguration + @EnableAutoConfiguration + @ComponentScan
BOOT 4      spring-boot-starter-webmvc (was -web), per-feature test starters (…-webmvc-test)

AUTO-CONFIG @ConditionalOnClass / OnMissingBean / OnProperty     --debug = condition report
            your own bean wins          exclude = XAutoConfiguration.class

CONFIG      application.yml   ${ENV_VAR:default}   --server.port=9090   SERVER_PORT=9090
            @Value("${x.y}")  |  @ConfigurationProperties("x") record + @EnableConfigurationProperties
PROFILES    spring.profiles.default: dev    --spring.profiles.active=prod
            ---  spring.config.activate.on-profile: prod     @Profile("dev") on beans
STARTUP     CommandLineRunner bean runs once after start
```
