---
mdx:
  format: md
---

# Week 8 - Spring Security Basics

> **Goal of this week:** protect the API. Users register with a hashed password and prove who they are on each request; URL rules decide who may do what; and you understand the attacks behind CSRF, CORS and XSS well enough to configure them on purpose instead of copying settings.
>
> **Prerequisites:** [Week 7](07_Week_7_Production_Ready_Features.md). This week builds on the week 5 project (books, H2/MySQL).
>
> Previous: [Week 7 - Production-Ready Features](07_Week_7_Production_Ready_Features.md) · Next: [Week 9 - JWT, OAuth2 and Roles](09_Week_9_JWT_OAuth2_and_Roles.md)

## Table of Contents
1. [Authentication vs Authorization](#1-authentication-vs-authorization)
2. [What Happens When You Add the Starter](#2-what-happens-when-you-add-the-starter)
3. [The Security Filter Chain](#3-the-security-filter-chain)
4. [Users in the Database - UserDetailsService](#4-users-in-the-database---userdetailsservice)
5. [Password Hashing with BCrypt](#5-password-hashing-with-bcrypt)
6. [Registration](#6-registration)
7. [Your SecurityFilterChain](#7-your-securityfilterchain)
8. [Sessions vs Stateless](#8-sessions-vs-stateless)
9. [CSRF](#9-csrf)
10. [CORS](#10-cors)
11. [XSS and Security Headers](#11-xss-and-security-headers)
12. [Trying It With curl](#12-trying-it-with-curl)
13. [Common Mistakes](#13-common-mistakes)
14. [Terms Explained](#14-terms-explained)
15. [Weekly Build - Secured Bookstore](#15-weekly-build---secured-bookstore)
16. [Interview Questions](#16-interview-questions)
17. [Cheat Sheet](#17-cheat-sheet)

---

## 1. Authentication vs Authorization

| | Authentication | Authorization |
|---|---|---|
| Question | **Who are you?** | **What may you do?** |
| Example | Email + password, a token, Google sign-in | "Only admins can delete books" |
| Failure status | **401 Unauthorized** (really "unauthenticated") | **403 Forbidden** |
| Comes | First | After authentication |

Spring Security handles both. Its vocabulary:

| Term | Meaning |
|---|---|
| Principal | The signed-in user (usually their username/email) |
| Credentials | The proof (password, token) |
| `Authentication` | Object holding principal, credentials and authorities |
| `GrantedAuthority` | One permission, like `ROLE_ADMIN` |
| Role | An authority named `ROLE_…`; `hasRole("ADMIN")` checks `ROLE_ADMIN` |
| `SecurityContext` | Where the current request's `Authentication` lives (`SecurityContextHolder`) |

## 2. What Happens When You Add the Starter

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-security</artifactId>
</dependency>
```

With **no other change**, every endpoint is locked. Tested on the week 5 project:

```text
Using generated security password: 981c4a4a-044b-440d-9bc7-b45eafb4bc98

This generated password is for development use only. Your security configuration must be updated before running your application in production.
```

| Request | Result |
|---|---|
| `curl localhost:8080/api/books` | `401` with `WWW-Authenticate: Basic realm="Realm"` |
| `curl -u user:<generated password> localhost:8080/api/books` | `200` |
| The same URL in a browser (`Accept: text/html`) | `302` redirect to a generated `/login` page |
| Signed-in browser session, `POST` with no CSRF token | `403` |

Boot also adds protective response headers to everything (section 11). From here on you replace the defaults with your own rules.

## 3. The Security Filter Chain

**What is it?** Spring Security is a chain of **servlet filters** that every request passes through *before* it reaches the `DispatcherServlet` and your controllers.

```mermaid
flowchart LR
    R["HTTP request"] --> C["CorsFilter"]
    C --> X["CsrfFilter"]
    X --> A["Authentication filters<br/>(Basic, form login, JWT in week 9)"]
    A --> E["ExceptionTranslationFilter<br/>turns failures into 401/403"]
    E --> Z["AuthorizationFilter<br/>checks your URL rules"]
    Z --> D["DispatcherServlet → controller"]
```

- An **authentication filter** reads credentials (a Basic header, a login form, a token), checks them through the `AuthenticationManager`, and on success puts an `Authentication` into the `SecurityContext`.
- The **authorization filter** compares that `Authentication` with your rules.
- Failures become **401** (not authenticated, handled by an *authentication entry point*) or **403** (authenticated but not allowed, handled by an *access denied handler*).

Because the CSRF filter runs *before* the authentication filters, a request that fails the CSRF check is still anonymous at that moment. That's why, with the default setup, a `POST` using HTTP Basic but no CSRF token got **401**, while the same `POST` from a signed-in browser session got **403**.

The startup log at `DEBUG` (`logging.level.org.springframework.security: DEBUG`) prints the filter chain and explains each decision. Use it when a rule doesn't do what you expect.

## 4. Users in the Database - UserDetailsService

Spring Security doesn't know where your users are. You tell it by providing a `UserDetailsService` bean, a single method that loads a user by username.

**`entity/AppUser.java`**

```java
package com.example.bookstore.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "app_users")
@Getter
@Setter
@NoArgsConstructor
public class AppUser {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true)
    private String email;

    /** BCrypt hash, never the plain password. Null for Google-only accounts. */
    private String password;

    private String name;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Role role = Role.USER;

    public enum Role { USER, ADMIN }
}
```

**`repository/AppUserRepository.java`**

```java
package com.example.bookstore.repository;

import com.example.bookstore.entity.AppUser;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface AppUserRepository extends JpaRepository<AppUser, Long> {
    Optional<AppUser> findByEmailIgnoreCase(String email);
    boolean existsByEmailIgnoreCase(String email);
}
```

**`security/AppUserDetailsService.java`**

```java
package com.example.bookstore.security;

import com.example.bookstore.repository.AppUserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;

/** Tells Spring Security how to find a user by email. */
@Service
@RequiredArgsConstructor
public class AppUserDetailsService implements UserDetailsService {

    private final AppUserRepository users;

    @Override
    public UserDetails loadUserByUsername(String email) {
        return users.findByEmailIgnoreCase(email)
                .map(u -> User.withUsername(u.getEmail())
                        .password(u.getPassword() == null ? "" : u.getPassword())
                        .roles(u.getRole().name()) // becomes the authority ROLE_USER / ROLE_ADMIN
                        .build())
                .orElseThrow(() -> new UsernameNotFoundException("No user " + email));
    }
}
```

When a request arrives with credentials, Spring calls `loadUserByUsername`, then checks the password with the `PasswordEncoder` bean. You never compare passwords yourself.

**Roles become authorities:** `.roles("ADMIN")` stores the authority `ROLE_ADMIN`. Spring Security 7 also adds a factor authority recording *how* the user signed in, as seen in the `/me` response below: `["ROLE_USER","FACTOR_PASSWORD"]`. It's the base for its multi-factor authentication support; you can ignore it for now.

## 5. Password Hashing with BCrypt

**Never store passwords.** Store a **hash**: a one-way fingerprint. At login, hash what the user typed and compare.

Why not a fast hash like SHA-256? Attackers who steal the table can try billions of guesses per second. **BCrypt** is deliberately slow and adds a random **salt** to every password, so equal passwords get different hashes and precomputed tables are useless.

Real output from `BCryptPasswordEncoder` hashing the same password twice:

```text
$2a$10$nfvSZ/XkI4iP888Oh5cU4ebTKi439tesccXTmG6YoIfvpKzGSSxW.
$2a$10$5jpA1tMTKfepxi4ZdC6rtOKBeLIan36FB7tsgisM8QPS0z95VCFWG
same hash? false
matches(right)? true
matches(wrong)? false
one hash took 65 ms
```

| Part | Meaning |
|---|---|
| `$2a$` | BCrypt version |
| `10$` | Cost: 2¹⁰ rounds. Each +1 doubles the time |
| next 22 characters | The salt |
| the rest | The hash |

65 ms is nothing for one login and enormous for an attacker trying billions of passwords.

```java
@Bean
PasswordEncoder passwordEncoder() {
    return new BCryptPasswordEncoder();          // or new BCryptPasswordEncoder(12) for a higher cost
}

encoder.encode("reading-is-fun");                 // at registration
encoder.matches(typed, storedHash);               // Spring does this at login
```

`PasswordEncoderFactories.createDelegatingPasswordEncoder()` stores the algorithm as a prefix (`{bcrypt}$2a$10$…`), so you can move to a newer algorithm later without breaking old hashes.

## 6. Registration

```java
package com.example.bookstore.controller;

import com.example.bookstore.entity.AppUser;
import com.example.bookstore.exception.DuplicateResourceException;
import com.example.bookstore.repository.AppUserRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AppUserRepository users;
    private final PasswordEncoder encoder;

    public record RegisterRequest(
            @NotBlank @Email String email,
            @NotBlank @Size(min = 8, message = "Password needs at least 8 characters") String password,
            @NotBlank String name) {}

    public record UserResponse(Long id, String email, String name, String role) {}

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public UserResponse register(@Valid @RequestBody RegisterRequest req) {
        if (users.existsByEmailIgnoreCase(req.email())) {
            throw new DuplicateResourceException("Email already registered");
        }
        AppUser u = new AppUser();
        u.setEmail(req.email().toLowerCase());
        u.setName(req.name());
        u.setPassword(encoder.encode(req.password()));   // store only the hash
        users.save(u);                                   // role defaults to USER
        return new UserResponse(u.getId(), u.getEmail(), u.getName(), u.getRole().name());
    }

    /** Who am I? Spring passes in the signed-in user. */
    @GetMapping("/me")
    public Map<String, Object> me(Authentication auth) {
        return Map.of("email", auth.getName(),
                "authorities", auth.getAuthorities().stream().map(GrantedAuthority::getAuthority).toList());
    }
}
```

- Validate the input (week 4): a real email, a minimum password length.
- Normalise the email (lower case) and reject duplicates with 409.
- Hash with the encoder. The response never contains the password or hash.
- New users are always `USER`. Admins are created another way (here a dev-only seeder; in real systems an admin screen or a database script):

```java
package com.example.bookstore.config;

import com.example.bookstore.entity.AppUser;
import com.example.bookstore.repository.AppUserRepository;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.security.crypto.password.PasswordEncoder;

/** A test admin account for local development only. */
@Configuration
@Profile("dev")
public class DataSeeder {

    @Bean
    CommandLineRunner seedAdmin(AppUserRepository users, PasswordEncoder encoder) {
        return args -> {
            if (!users.existsByEmailIgnoreCase("admin@bookstore.test")) {
                AppUser admin = new AppUser();
                admin.setEmail("admin@bookstore.test");
                admin.setName("Admin");
                admin.setPassword(encoder.encode("admin12345"));   // test password for dev only
                admin.setRole(AppUser.Role.ADMIN);
                users.save(admin);
            }
        };
    }
}
```

## 7. Your SecurityFilterChain

Define a `SecurityFilterChain` bean and Boot's defaults step aside:

```java
package com.example.bookstore.security;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.List;

@Configuration
public class SecurityConfig {

    @Bean
    SecurityFilterChain api(HttpSecurity http) throws Exception {
        http
            // Rules are checked top to bottom; the first match wins.
            .authorizeHttpRequests(auth -> auth
                .requestMatchers("/api/auth/register", "/error").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/books/**").permitAll()
                .requestMatchers("/h2-console/**").permitAll()          // dev only: the console is off in prod
                .requestMatchers(HttpMethod.POST, "/api/books/*/sell").hasAnyRole("USER", "ADMIN")
                .requestMatchers("/api/books/**").hasRole("ADMIN")      // create, update, delete
                .anyRequest().authenticated())
            .httpBasic(Customizer.withDefaults())                        // email + password in every request
            // Clients send credentials with every request, so no server session is needed.
            .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            // CSRF attacks ride on cookies the browser sends by itself. With no session cookie
            // there is nothing to ride on, so a stateless API can turn the check off.
            .csrf(csrf -> csrf.disable())
            .cors(Customizer.withDefaults())                             // use the corsConfigurationSource bean
            .headers(h -> h.frameOptions(f -> f.sameOrigin()));          // the H2 console uses frames
        return http.build();
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();      // slow on purpose, with a random salt per password
    }

    /** Lets a front end on another address (a React dev server here) call this API from the browser. */
    @Bean
    CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration cors = new CorsConfiguration();
        cors.setAllowedOrigins(List.of("http://localhost:5173"));
        cors.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE"));
        cors.setAllowedHeaders(List.of("Authorization", "Content-Type"));
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/**", cors);
        return source;
    }
}
```

**How the rules read:**
- `permitAll()`: anyone, signed in or not.
- `authenticated()`: any signed-in user.
- `hasRole("ADMIN")`, `hasAnyRole("USER","ADMIN")`, `hasAuthority("ROLE_ADMIN")`.
- `requestMatchers(HttpMethod.GET, "/api/books/**")`: method + path patterns. `*` is one path segment, `**` any number.
- **Order matters: first match wins.** Put specific rules before general ones; `/api/books/*/sell` must come before `/api/books/**`. End with `anyRequest()` so nothing is left open by accident.

Week 9 adds method-level rules (`@PreAuthorize`) and replaces HTTP Basic with tokens.

## 8. Sessions vs Stateless

**Session-based (classic websites).** After a form login, the server stores the `Authentication` in an HTTP session and sends a `JSESSIONID` cookie. The browser sends the cookie with every request automatically.
- Simple for server-rendered sites; logout = invalidate the session.
- The server must remember sessions (shared storage like Redis when you run several servers).
- Because the browser sends the cookie **automatically**, sessions need CSRF protection.

**Stateless (APIs).** The client sends credentials or a token with **every** request (`Authorization` header). The server remembers nothing between requests.
- Any server can handle any request; scales easily; fits mobile apps and SPAs.
- This week uses HTTP Basic (email and password in each request, Base64-encoded, so **HTTPS only**). Week 9 replaces it with a signed token so the password is sent only once.

`SessionCreationPolicy.STATELESS` tells Spring Security never to create a session.

Session settings you'll meet in session-based apps: `server.servlet.session.timeout: 30m`, `.sessionManagement(s -> s.maximumSessions(1))` (one login per user), and session fixation protection (a new session id after login, on by default).

## 9. CSRF

**What is it?** *Cross-Site Request Forgery.* You're signed in to `bank.example` (a session cookie). You visit an evil page containing a hidden form that posts to `bank.example/transfer`. Your browser **attaches your bank cookie automatically**, and the bank sees a valid signed-in request you never meant to make.

**The defence:** a secret **CSRF token** the real site puts in its pages and the server requires on every state-changing request (`POST`, `PUT`, `PATCH`, `DELETE`). The evil page can't read it, so its forged request fails. Spring Security does this by default.

Verified on the default setup:

| Request (signed-in session cookie) | Status |
|---|---|
| `POST /api/books` with no CSRF token | `403` |
| `POST /api/books` with header `X-CSRF-TOKEN: <token from the login page>` | Passes security (then `400` from validation, since the body was `{}`) |

**When is it safe to disable?** When the API doesn't use cookies for authentication, so the browser has nothing to attach automatically. A stateless API with an `Authorization` header (Basic or JWT) can turn it off, as this project does. **If you use session cookies, keep CSRF on.** For SPAs that do use cookies, `csrf.csrfTokenRepository(CookieCsrfTokenRepository.withHttpOnlyFalse())` lets JavaScript read the token from a cookie and send it back as a header.

## 10. CORS

**What is it?** Browsers block JavaScript on one **origin** (scheme + host + port, like `http://localhost:5173`) from reading responses from another (`http://localhost:8080`) unless that server allows it. This is the *same-origin policy*; **CORS** (*Cross-Origin Resource Sharing*) is how a server says "this origin may call me".

For non-simple requests (JSON bodies, `Authorization` headers), the browser first sends a **preflight** `OPTIONS` request asking permission. Real responses from the configuration above:

```bash
curl -i -X OPTIONS localhost:8080/api/books -H 'Origin: http://localhost:5173' -H 'Access-Control-Request-Method: POST'
```
```text
HTTP/1.1 200
Access-Control-Allow-Origin: http://localhost:5173
Access-Control-Allow-Methods: GET,POST,PUT,DELETE
```

```bash
curl -i -X OPTIONS localhost:8080/api/books -H 'Origin: https://evil.example' -H 'Access-Control-Request-Method: POST'
```
```text
HTTP/1.1 403
Invalid CORS request
```

**Important:** CORS is enforced by **browsers** only. `curl`, Postman and other servers ignore it. It protects users' browsers; it is not authentication.

- Configure it in Spring Security (`.cors(...)` + a `CorsConfigurationSource` bean) so preflight requests aren't rejected as unauthenticated.
- List exact origins. `allowedOrigins("*")` can't be combined with credentials, and is too open for anything private.
- For a single controller, `@CrossOrigin(origins = "http://localhost:5173")` also works.

## 11. XSS and Security Headers

**What is it?** *Cross-Site Scripting.* An attacker stores something like `<script>steal(document.cookie)</script>` in your data (a book review). If a web page later inserts that text into HTML unescaped, the script runs in other users' browsers, with their session.

**Defences:**
1. **Escape output.** Templates (Thymeleaf `th:text`) and front-end frameworks (React `{value}`) escape by default. Never insert user text as raw HTML (`th:utext`, `dangerouslySetInnerHTML`, `innerHTML`).
2. **Validate input** (week 4): lengths, allowed characters where it makes sense.
3. **`HttpOnly` cookies**: JavaScript can't read them, so a script can't steal the session (Spring's session cookie is `HttpOnly`).
4. **Content-Security-Policy**: tells the browser which scripts may run at all:

```java
.headers(h -> h.contentSecurityPolicy(csp -> csp.policyDirectives("default-src 'self'; script-src 'self'")))
```

A JSON API is less exposed (browsers don't run JSON as HTML), but whatever front end shows your data must escape it.

**Headers Spring Security adds by default** (real response):

```text
X-Content-Type-Options: nosniff                                  ← don't guess content types
X-XSS-Protection: 0                                              ← turn off old, buggy browser XSS filters
Cache-Control: no-cache, no-store, max-age=0, must-revalidate    ← don't cache private responses
Pragma: no-cache
Expires: 0
X-Frame-Options: DENY                                            ← no framing (clickjacking)
```

Over HTTPS it also sends `Strict-Transport-Security` (always use HTTPS). This project relaxes `X-Frame-Options` to `SAMEORIGIN` only because the H2 console draws itself in frames.

**SQL injection**, the other classic, was handled in week 5: repository methods and `:named` parameters never concatenate input into SQL.

## 12. Trying It With curl

Real responses from the week 8 project (the admin is the dev-only test account from the seeder):

```bash
# Register
curl -X POST localhost:8080/api/auth/register -H 'Content-Type: application/json' \
  -d '{"email":"asha@example.com","password":"reading-is-fun","name":"Asha"}'
```
```text
{"id":2,"email":"asha@example.com","name":"Asha","role":"USER"}   201
```

| Request | Status |
|---|---|
| Register `Asha@example.com` again | `409` "Email already registered" |
| `GET /api/auth/me` as Asha (`-u asha@example.com:reading-is-fun`) | `200` `{"email":"asha@example.com","authorities":["ROLE_USER","FACTOR_PASSWORD"]}` |
| `GET /api/auth/me` with a wrong password | `401` |
| `GET /api/auth/me` with no credentials | `401` |
| `GET /api/books` with no credentials | `200` (public) |
| `POST /api/books` as Asha (USER) | `403` |
| `POST /api/books` as the admin | `201` |
| `POST /api/books/1/sell?qty=1` as Asha | `204` |
| `DELETE /api/books/1` as Asha | `403` |

## 13. Common Mistakes

| Mistake | Symptom | Fix |
|---|---|---|
| Storing plain or SHA-hashed passwords | One breach exposes every password | BCrypt (or Argon2) via `PasswordEncoder` |
| `hasRole("ROLE_ADMIN")` | Never matches (`ROLE_ROLE_ADMIN`) | `hasRole("ADMIN")` or `hasAuthority("ROLE_ADMIN")` |
| General rule before a specific one | Specific rule never applies | Specific first; `anyRequest()` last |
| Disabling CSRF with session cookies | CSRF attacks work | Keep CSRF on for cookie auth |
| CORS only in `WebMvcConfigurer` while security is on | Preflight gets 401 | `.cors(...)` in the filter chain |
| `allowedOrigins("*")` | Any site can call your API from users' browsers | Exact origins |
| HTTP Basic over plain HTTP | Passwords readable on the network | HTTPS always |
| Mixing up 401 and 403 | Confused clients | 401 = who are you? 403 = not allowed |
| Returning the password hash in JSON | Hashes leaked | Response DTOs |

## 14. Terms Explained

| Term | Meaning |
|---|---|
| Authentication | Proving who you are |
| Authorization | Deciding what you may do |
| Principal | The authenticated user |
| Authority / role | A permission; roles are authorities prefixed `ROLE_` |
| `SecurityContext` | Holds the current request's `Authentication` |
| Filter chain | The ordered security filters every request passes |
| `UserDetailsService` | Loads a user by username for Spring Security |
| `PasswordEncoder` | Hashes and checks passwords |
| Hash / salt | One-way fingerprint / random data added per password |
| BCrypt | Slow, salted password hashing algorithm |
| HTTP Basic | Username and password in the `Authorization` header on every request |
| Session / `JSESSIONID` | Server-side login state / its cookie |
| Stateless | The server keeps no login state between requests |
| CSRF | Forged requests that ride on automatic cookies |
| CORS / origin / preflight | Browser rules for cross-origin calls / scheme+host+port / the `OPTIONS` permission check |
| XSS | Injected scripts running in other users' browsers |
| CSP | Header listing which scripts a page may run |
| Clickjacking | Tricking users into clicking a framed page (`X-Frame-Options` stops it) |

## 15. Weekly Build - Secured Bookstore

**Requirements:**
1. Add the security starter; see the generated password and the 401s yourself.
2. Add `AppUser`, `AppUserRepository`, `AppUserDetailsService`, BCrypt.
3. `POST /api/auth/register` (201, 409 on duplicate) and `GET /api/auth/me`.
4. Rules: book reads public; selling for any signed-in user; create/update/delete for `ADMIN`; everything else signed in.
5. CORS for `http://localhost:5173`.
6. A dev-only seeded admin with a test password.
7. Bonus: a second filter chain with form login and sessions for `/admin/**` pages, with CSRF **on**, using `@Order` and `securityMatcher("/admin/**")`.

**Checklist:**
- [ ] The database holds only `$2a$10$…` hashes
- [ ] Every row of the table in section 12 gives the same status for you
- [ ] A preflight from an unknown origin gets 403
- [ ] You can explain why CSRF is off here and when it must be on

## 16. Interview Questions

1. **Authentication vs authorization?** Who you are (401 on failure) vs what you may do (403 on failure).
2. **How does Spring Security plug into a web app?** As a chain of servlet filters (via `DelegatingFilterProxy`/`FilterChainProxy`) that runs before the `DispatcherServlet`.
3. **What does `UserDetailsService` do?** Loads a user (username, password hash, authorities) by username for authentication.
4. **Why BCrypt?** Slow and salted, so stolen hashes resist brute force and rainbow tables.
5. **`hasRole` vs `hasAuthority`?** `hasRole("X")` checks the authority `ROLE_X`; `hasAuthority` checks the exact string.
6. **What is CSRF and when can you disable protection?** Forged state-changing requests using automatic cookies; safe to disable only when no cookie-based authentication is used.
7. **What is CORS? Does it secure your API?** A browser mechanism letting servers allow cross-origin JavaScript calls; it doesn't stop non-browser clients, so it's not access control.
8. **How do you prevent XSS?** Escape output, validate input, HttpOnly cookies, Content-Security-Policy.
9. **Stateful vs stateless authentication?** Server-side session + cookie vs credentials/token on every request with no server state.
10. **Why does rule order matter in `authorizeHttpRequests`?** The first matching rule decides; a broad rule placed first hides later specific ones.

## 17. Cheat Sheet

```text
STARTER    spring-boot-starter-security → everything locked, generated password in the log
CHAIN      @Bean SecurityFilterChain api(HttpSecurity http) { http....; return http.build(); }
RULES      .authorizeHttpRequests(a -> a
               .requestMatchers("/api/auth/register").permitAll()
               .requestMatchers(HttpMethod.GET, "/api/books/**").permitAll()
               .requestMatchers("/api/books/**").hasRole("ADMIN")
               .anyRequest().authenticated())                       first match wins
LOGIN      .httpBasic(Customizer.withDefaults())   .formLogin(Customizer.withDefaults())
USERS      @Service class X implements UserDetailsService { loadUserByUsername(email) }
           User.withUsername(e).password(hash).roles("ADMIN").build()   → ROLE_ADMIN
PASSWORDS  @Bean PasswordEncoder → new BCryptPasswordEncoder()   encode() / matches()
SESSIONS   .sessionManagement(s -> s.sessionCreationPolicy(STATELESS))
CSRF       on by default; .csrf(c -> c.disable()) ONLY without cookie auth
CORS       .cors(Customizer.withDefaults()) + @Bean CorsConfigurationSource (exact origins)
HEADERS    nosniff, X-Frame-Options DENY, no-cache, HSTS on HTTPS; CSP via .headers(h -> h.contentSecurityPolicy(...))
STATUS     401 = not authenticated   403 = authenticated, not allowed
DEBUG      logging.level.org.springframework.security=DEBUG
```
