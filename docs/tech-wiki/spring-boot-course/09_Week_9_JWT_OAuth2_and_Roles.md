---
mdx:
  format: md
---

# Week 9 - JWT, OAuth2 and Roles

> **Goal of this week:** replace "password on every request" with signed tokens (JWT), write your own security filter, protect individual methods with roles, and add "Sign in with Google" (OAuth2).
>
> **Prerequisites:** [Week 8](08_Week_8_Spring_Security_Basics.md): the filter chain, `UserDetailsService`, BCrypt, 401 vs 403.
>
> Previous: [Week 8 - Spring Security Basics](08_Week_8_Spring_Security_Basics.md) · Next: [Week 10 - Testing and Capstone](10_Week_10_Testing_and_Capstone.md)

## Table of Contents
1. [Why Tokens](#1-why-tokens)
2. [What a JWT Is](#2-what-a-jwt-is)
3. [The Token Flow](#3-the-token-flow)
4. [Creating and Checking Tokens - JwtService](#4-creating-and-checking-tokens---jwtservice)
5. [Your Own Filter - JwtAuthFilter](#5-your-own-filter---jwtauthfilter)
6. [Login and Register Endpoints](#6-login-and-register-endpoints)
7. [The Final SecurityConfig](#7-the-final-securityconfig)
8. [Roles on Methods - PreAuthorize](#8-roles-on-methods---preauthorize)
9. [Who Is Calling - AuthenticationPrincipal](#9-who-is-calling---authenticationprincipal)
10. [Security Errors as JSON](#10-security-errors-as-json)
11. [Sign in with Google - OAuth2](#11-sign-in-with-google---oauth2)
12. [Token Safety Rules](#12-token-safety-rules)
13. [Trying It With curl](#13-trying-it-with-curl)
14. [Common Mistakes](#14-common-mistakes)
15. [Terms Explained](#15-terms-explained)
16. [Weekly Build - Token-Secured Bookstore](#16-weekly-build---token-secured-bookstore)
17. [Interview Questions](#17-interview-questions)
18. [Cheat Sheet](#18-cheat-sheet)

---

## 1. Why Tokens

With HTTP Basic (week 8) the password travels with **every** request and is checked with BCrypt **every** time (about 65 ms each). With a token:

1. The user sends the password **once**, to `/api/auth/login`.
2. The server answers with a signed **token**.
3. The client sends `Authorization: Bearer <token>` on later requests. The server checks the signature (microseconds), not the password.

The token is **self-contained**: it carries who the user is and when it expires, so the server stays stateless and any server instance can check it.

## 2. What a JWT Is

A **JSON Web Token** is three Base64URL-encoded parts joined by dots: `header.payload.signature`. A real token from the course project:

```text
eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhc2hhQGV4YW1wbGUuY29tIiwicm9sZSI6IlVTRVIiLCJpYXQiOjE3OTgyMzM4MzUsImV4cCI6MTc5ODIzNzQzNX0.9bjITUyb9REtEmA-mYhrzjoAFzvxmouEWZmPqf6Tkpw
```

Decoded:

```text
header:    {"alg": "HS256"}
payload:   {"sub": "asha@example.com", "role": "USER", "iat": 1798233835, "exp": 1798237435}
signature: 9bjITUyb9REtEmA-mYhrzjoAFzvxmouEWZmPqf6Tkpw
```

| Claim | Meaning |
|---|---|
| `sub` | Subject: who the token is about |
| `iat` | Issued at (seconds since 1970) |
| `exp` | Expires at: here one hour later |
| `role` | A custom claim we added |

**The payload is only encoded, not encrypted.** Anyone can read it (paste it into a decoder). Never put passwords or private data in it.

**The signature** is an HMAC-SHA256 of header + payload using a secret only the server knows. Change one character of the payload and the signature no longer matches. Verified: changing `"role":"USER"` to `"role":"ADMIN"` in Asha's token got **401**.

## 3. The Token Flow

```mermaid
sequenceDiagram
    participant C as Client
    participant A as AuthController
    participant M as AuthenticationManager
    participant F as JwtAuthFilter
    participant B as BookController
    C->>A: POST /api/auth/login {email, password}
    A->>M: authenticate (UserDetailsService + BCrypt)
    M-->>A: OK
    A-->>C: {"token": "eyJ..."}
    Note over C: stores the token
    C->>F: POST /api/books/1/reviews<br/>Authorization: Bearer eyJ...
    F->>F: check signature + expiry, load user
    F->>B: request is now signed in
    B-->>C: 201 Created
```

## 4. Creating and Checking Tokens - JwtService

The course uses the **jjwt** library:

```xml
<dependency>
    <groupId>io.jsonwebtoken</groupId>
    <artifactId>jjwt-api</artifactId>
    <version>0.13.0</version>
</dependency>
<dependency>
    <groupId>io.jsonwebtoken</groupId>
    <artifactId>jjwt-impl</artifactId>
    <version>0.13.0</version>
    <scope>runtime</scope>
</dependency>
<dependency>
    <groupId>io.jsonwebtoken</groupId>
    <artifactId>jjwt-jackson</artifactId>
    <version>0.13.0</version>
    <scope>runtime</scope>
</dependency>
```

```java
package com.example.bookstore.security;

import com.example.bookstore.config.BookstoreProperties;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.Optional;

@Service
public class JwtService {

    private final SecretKey key;
    private final Duration expiry;

    public JwtService(BookstoreProperties props) {
        // HMAC-SHA256 needs a secret of at least 32 bytes.
        this.key = Keys.hmacShaKeyFor(props.jwt().secret().getBytes(StandardCharsets.UTF_8));
        this.expiry = Duration.ofMinutes(props.jwt().expiryMinutes());
    }

    public String create(String email, String role) {
        Instant now = Instant.now();
        return Jwts.builder()
                .subject(email)
                .claim("role", role)
                .issuedAt(Date.from(now))
                .expiration(Date.from(now.plus(expiry)))
                .signWith(key)
                .compact();
    }

    /** The token's claims if the signature is valid and it hasn't expired. */
    public Optional<Claims> parse(String token) {
        try {
            return Optional.of(Jwts.parser().verifyWith(key).build().parseSignedClaims(token).getPayload());
        } catch (JwtException | IllegalArgumentException e) {
            return Optional.empty();
        }
    }
}
```

The secret and lifetime come from `BookstoreProperties` (week 7): `bookstore.jwt.secret: ${JWT_SECRET:...}` and `expiry-minutes: 60`. In production set `JWT_SECRET` to a long random value, for example from `openssl rand -base64 48`, and never commit it. Anyone with the secret can create tokens for any user.

`parse` returns empty for a bad signature, an expired token or garbage, and the request simply stays anonymous.

## 5. Your Own Filter - JwtAuthFilter

```java
package com.example.bookstore.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

/** Reads "Authorization: Bearer <token>" and, if valid, signs the request in. */
@Component
@RequiredArgsConstructor
public class JwtAuthFilter extends OncePerRequestFilter {

    private final JwtService jwt;
    private final UserDetailsService users;

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws ServletException, IOException {
        String header = req.getHeader("Authorization");
        if (header != null && header.startsWith("Bearer ")
                && SecurityContextHolder.getContext().getAuthentication() == null) {
            jwt.parse(header.substring(7)).ifPresent(claims -> {
                try {
                    UserDetails user = users.loadUserByUsername(claims.getSubject());
                    var auth = new UsernamePasswordAuthenticationToken(user, null, user.getAuthorities());
                    auth.setDetails(new WebAuthenticationDetailsSource().buildDetails(req));
                    SecurityContextHolder.getContext().setAuthentication(auth);
                } catch (UsernameNotFoundException ignored) {
                    // token for a deleted user: stay anonymous
                }
            });
        }
        chain.doFilter(req, res);
    }
}
```

- `OncePerRequestFilter` guarantees one run per request.
- It **reloads the user from the database** instead of trusting the `role` claim. A role change or deleted account takes effect immediately; the token only proves identity.
- It never rejects a request itself. With no valid token the request continues anonymously and the URL rules or `@PreAuthorize` return 401/403.
- Because it's a `@Component`, Spring Boot would *also* register it as an ordinary servlet filter outside Spring Security. The `FilterRegistrationBean` with `setEnabled(false)` in `SecurityConfig` below prevents that.

## 6. Login and Register Endpoints

```java
package com.example.bookstore.controller;

import com.example.bookstore.entity.AppUser;
import com.example.bookstore.exception.DuplicateResourceException;
import com.example.bookstore.repository.AppUserRepository;
import com.example.bookstore.security.JwtService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AppUserRepository users;
    private final PasswordEncoder encoder;
    private final AuthenticationManager authManager;
    private final JwtService jwt;

    public record RegisterRequest(@Email @NotBlank String email,
                                  @NotBlank @Size(min = 8, message = "Password needs at least 8 characters") String password,
                                  @NotBlank String name) {}

    public record LoginRequest(@NotBlank String email, @NotBlank String password) {}

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, String> register(@Valid @RequestBody RegisterRequest req) {
        if (users.existsByEmailIgnoreCase(req.email())) throw new DuplicateResourceException("Email already registered");
        AppUser u = new AppUser();
        u.setEmail(req.email().toLowerCase());
        u.setName(req.name());
        u.setPassword(encoder.encode(req.password())); // store only the BCrypt hash
        users.save(u);
        return Map.of("token", jwt.create(u.getEmail(), u.getRole().name()));
    }

    @PostMapping("/login")
    public ResponseEntity<Map<String, String>> login(@Valid @RequestBody LoginRequest req) {
        try {
            authManager.authenticate(new UsernamePasswordAuthenticationToken(req.email(), req.password()));
        } catch (AuthenticationException e) {
            throw new BadCredentialsException("Wrong email or password");
        }
        AppUser u = users.findByEmailIgnoreCase(req.email()).orElseThrow();
        return ResponseEntity.ok(Map.of("token", jwt.create(u.getEmail(), u.getRole().name())));
    }
}
```

`AuthenticationManager.authenticate` runs the same check HTTP Basic used: `UserDetailsService` + `PasswordEncoder`. A wrong password throws; we turn it into one message for both "no such user" and "wrong password", so attackers can't discover which emails are registered.

## 7. The Final SecurityConfig

```java
package com.example.bookstore.security;

import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

@Configuration
@EnableMethodSecurity // turns on @PreAuthorize
@RequiredArgsConstructor
public class SecurityConfig {

    private final JwtAuthFilter jwtAuthFilter;
    private final OAuth2LoginSuccessHandler oauthSuccess;

    @Bean
    SecurityFilterChain api(HttpSecurity http, ObjectProvider<ClientRegistrationRepository> google) throws Exception {
        http
            // A stateless JSON API with tokens in a header isn't open to CSRF, so it's off here.
            .csrf(csrf -> csrf.disable())
            // The H2 console draws itself in frames from the same site.
            .headers(h -> h.frameOptions(f -> f.sameOrigin()))
            .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(auth -> auth
                .requestMatchers("/api/auth/**", "/actuator/health", "/actuator/info",
                        "/swagger-ui.html", "/swagger-ui/**", "/v3/api-docs/**", "/error").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/books/**", "/api/lookup/**").permitAll()
                // The H2 console only exists in the dev profile (it's off in prod).
                .requestMatchers("/h2-console/**").permitAll()
                .requestMatchers("/actuator/**").hasRole("ADMIN")
                .anyRequest().authenticated())
            // 401 with no login page for API clients that aren't signed in.
            .exceptionHandling(e -> e.authenticationEntryPoint((req, res, ex) -> res.sendError(HttpServletResponse.SC_UNAUTHORIZED)))
            .addFilterBefore(jwtAuthFilter, UsernamePasswordAuthenticationFilter.class);
        // Google sign-in only when its client id/secret are configured.
        if (google.getIfAvailable() != null) {
            http.oauth2Login(o -> o.successHandler(oauthSuccess));
        }
        return http.build();
    }

    /** JwtAuthFilter is a @Component, so Boot would also run it as a plain servlet filter. Only the security chain should. */
    @Bean
    FilterRegistrationBean<JwtAuthFilter> jwtFilterRegistration(JwtAuthFilter filter) {
        FilterRegistrationBean<JwtAuthFilter> registration = new FilterRegistrationBean<>(filter);
        registration.setEnabled(false);
        return registration;
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    AuthenticationManager authenticationManager(AuthenticationConfiguration config) throws Exception {
        return config.getAuthenticationManager();
    }
}
```

Compared with week 8:
- `httpBasic` is gone; `addFilterBefore(jwtAuthFilter, UsernamePasswordAuthenticationFilter.class)` puts our filter into the chain.
- `@EnableMethodSecurity` switches on `@PreAuthorize`, so the URL rules can stay simple.
- A custom **authentication entry point** returns a plain 401 instead of a `WWW-Authenticate` challenge that makes browsers show a login popup.
- Google sign-in is switched on only if Google is configured (section 11).

## 8. Roles on Methods - PreAuthorize

URL rules get unwieldy as an API grows. Put the rule on the method it protects:

```java
@PostMapping
@PreAuthorize("hasRole('ADMIN')")
public ResponseEntity<BookResponse> create(@Valid @RequestBody BookRequest req) { ... }
```

The whole controller:

```java
package com.example.bookstore.controller;

import com.example.bookstore.dto.BookRequest;
import com.example.bookstore.dto.BookResponse;
import com.example.bookstore.dto.PageResponse;
import com.example.bookstore.dto.ReviewRequest;
import com.example.bookstore.service.BookService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/books")
@RequiredArgsConstructor
@Validated
@Tag(name = "Books")
public class BookController {

    private final BookService service;

    // GET /api/books?author=Ruskin%20Bond&page=0&size=10&sort=price,asc
    @GetMapping
    @Operation(summary = "List books, optionally by author, with paging and sorting")
    public PageResponse<BookResponse> list(@RequestParam(required = false) String author,
                                           @PageableDefault(size = 10, sort = "title", direction = Sort.Direction.ASC) Pageable pageable) {
        return service.list(author, pageable);
    }

    @GetMapping("/{id}")
    public BookResponse get(@PathVariable Long id) {
        return service.get(id);
    }

    @GetMapping("/search")
    public List<BookResponse> search(@RequestParam @Size(min = 2, message = "Search needs at least 2 letters") String q) {
        return service.search(q);
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    public ResponseEntity<BookResponse> create(@Valid @RequestBody BookRequest req) {
        BookResponse created = service.create(req);
        var location = ServletUriComponentsBuilder.fromCurrentRequest().path("/{id}").buildAndExpand(created.id()).toUri();
        return ResponseEntity.created(location).body(created); // 201 + Location header
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public BookResponse update(@PathVariable Long id, @Valid @RequestBody BookRequest req) {
        return service.update(id, req);
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable Long id) {
        service.delete(id);
    }

    @PostMapping("/{id}/reviews")
    @ResponseStatus(HttpStatus.CREATED)
    public void review(@PathVariable Long id, @Valid @RequestBody ReviewRequest req, @AuthenticationPrincipal UserDetails user) {
        service.addReview(id, req, user.getUsername());
    }

    @GetMapping("/{id}/rating")
    public Map<String, Object> rating(@PathVariable Long id) {
        Double avg = service.averageRating(id);
        return Map.of("bookId", id, "average", avg == null ? 0 : avg);
    }
}
```

`@PreAuthorize` takes a **SpEL** expression, checked before the method runs:

| Expression | Allows |
|---|---|
| `hasRole('ADMIN')` | Users with `ROLE_ADMIN` |
| `hasAnyRole('ADMIN','EDITOR')` | Either role |
| `isAuthenticated()` | Any signed-in user |
| `#email == authentication.name` | Only the user whose email is the `email` parameter (needs `-parameters`, on by default with Boot's Maven plugin) |
| `@bookSecurity.canEdit(#id, authentication)` | Your own bean decides (complex rules) |

`@PostAuthorize` checks the *returned* value (`returnObject.owner == authentication.name`). It works on any Spring bean, so services can be protected too.

**Roles vs permissions:** small apps check roles. Larger ones give roles fine-grained authorities (`book:write`, `review:delete`) and check those with `hasAuthority('book:write')`, so changing what a role may do doesn't touch code.

## 9. Who Is Calling - AuthenticationPrincipal

```java
@PostMapping("/{id}/reviews")
@ResponseStatus(HttpStatus.CREATED)
public void review(@PathVariable Long id, @Valid @RequestBody ReviewRequest req,
                   @AuthenticationPrincipal UserDetails user) {
    service.addReview(id, req, user.getUsername());   // the reviewer comes from the token, not the request body
}
```

Never let clients say who they are in the body (`"reviewer":"someone-else"`): take identity from the security context. Elsewhere: `SecurityContextHolder.getContext().getAuthentication()`.

## 10. Security Errors as JSON

`@PreAuthorize` failures happen inside your controller call, so the week 4 `@RestControllerAdvice` can turn them into the same `ApiError` shape:

```java
@ExceptionHandler(org.springframework.security.core.AuthenticationException.class)
public ResponseEntity<ApiError> unauthenticated(Exception ex, HttpServletRequest req) {
    return build(HttpStatus.UNAUTHORIZED, ex.getMessage(), req);
}

@ExceptionHandler(AccessDeniedException.class)
public ResponseEntity<ApiError> denied(AccessDeniedException ex, HttpServletRequest req) {
    return build(HttpStatus.FORBIDDEN, "You don't have permission to do that", req);
}
```

Real response when Asha (USER) tries to create a book:

```json
{"timestamp":"2026-12-25T21:23:55.611Z","status":403,"error":"Forbidden","message":"You don't have permission to do that","path":"/api/books"}
```

Without these handlers, the catch-all `Exception` handler would turn an `AccessDeniedException` into a 500. URL-rule failures happen in the filter chain, before any controller, so they use the entry point (401) and access-denied handler (403) instead.

## 11. Sign in with Google - OAuth2

**What is it?** **OAuth 2.0** lets users sign in with an account they already have, without giving you their password. **OpenID Connect** (OIDC) is the layer on top that tells you *who* they are (email, name).

```mermaid
sequenceDiagram
    participant U as Browser
    participant S as Bookstore
    participant G as Google
    U->>S: GET /oauth2/authorization/google
    S-->>U: 302 to accounts.google.com (client_id, state, nonce, PKCE)
    U->>G: sign in, approve
    G-->>U: 302 back to /login/oauth2/code/google?code=...
    U->>S: the code
    S->>G: exchange code + client secret for tokens
    G-->>S: ID token (email, name)
    S->>S: OAuth2LoginSuccessHandler: find or create user, issue OUR JWT
    S-->>U: {"token":"eyJ..."}
```

**Step 1: create credentials in Google Cloud Console.** *APIs & Services → Credentials → Create credentials → OAuth client ID → Web application.* Add the redirect URI `http://localhost:8080/login/oauth2/code/google` (and later your real domain). Copy the client ID and secret.

**Step 2: dependency** (Boot 4 name; the old `spring-boot-starter-oauth2-client` is deprecated):

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-security-oauth2-client</artifactId>
</dependency>
```

**Step 3: configuration from environment variables**, never committed:

```bash
export SPRING_SECURITY_OAUTH2_CLIENT_REGISTRATION_GOOGLE_CLIENT_ID=...apps.googleusercontent.com
export SPRING_SECURITY_OAUTH2_CLIENT_REGISTRATION_GOOGLE_CLIENT_SECRET=...
```

Boot maps these to `spring.security.oauth2.client.registration.google.client-id` / `client-secret`. It already knows Google's addresses, and asks for the `openid`, `profile` and `email` scopes by default.

**Step 4: what to do after sign-in**:

```java
package com.example.bookstore.security;

import com.example.bookstore.entity.AppUser;
import com.example.bookstore.repository.AppUserRepository;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.security.web.authentication.AuthenticationSuccessHandler;
import org.springframework.stereotype.Component;

import java.io.IOException;

/** After "Sign in with Google": create the user if new, then hand back our own JWT. */
@Component
@RequiredArgsConstructor
public class OAuth2LoginSuccessHandler implements AuthenticationSuccessHandler {

    private final AppUserRepository users;
    private final JwtService jwt;

    @Override
    public void onAuthenticationSuccess(HttpServletRequest req, HttpServletResponse res, Authentication auth) throws IOException {
        OAuth2User google = (OAuth2User) auth.getPrincipal();
        String email = google.getAttribute("email");
        AppUser user = users.findByEmailIgnoreCase(email).orElseGet(() -> {
            AppUser u = new AppUser();
            u.setEmail(email);
            u.setName(google.getAttribute("name"));
            return users.save(u);
        });
        String token = jwt.create(user.getEmail(), user.getRole().name());
        res.setContentType("application/json");
        res.getWriter().write("{\"token\":\"" + token + "\"}");
    }
}
```

Google proves the identity; from then on the client uses **our** JWT like everyone else. New Google users get `USER` and no password (`AppUserDetailsService` gives them an empty one, so password login can't work for them).

Real redirect produced by the project (with a demo client id):

```text
302 → https://accounts.google.com/o/oauth2/v2/auth?response_type=code&client_id=demo-client-id
      &scope=openid%20profile%20email&state=gWKVEz6z...&redirect_uri=http://localhost:8080/login/oauth2/code/google
      &nonce=6s81rUMa...&code_challenge=Be7r_GZh...&code_challenge_method=S256
```

Spring adds the protections for you: `state` (stops forged callbacks), `nonce` (stops replayed ID tokens) and **PKCE** (`code_challenge`, stops stolen codes being used). `redirect_uri_mismatch` from Google means the URI in Google Cloud Console doesn't exactly match this one.

## 12. Token Safety Rules

| Rule | Why |
|---|---|
| HTTPS everywhere | A stolen token works until it expires |
| Short lifetime (15-60 min) | Limits the damage of a leaked token |
| Long random secret from the environment | Anyone with it can create admin tokens |
| No private data in claims | The payload is readable |
| Re-check the user on each request (or keep tokens very short) | Role changes and bans apply immediately |
| Store tokens carefully in browsers | `localStorage` is readable by any XSS script; an `HttpOnly` cookie isn't (but then CSRF protection is needed again) |
| Logout = client deletes the token | JWTs can't be "un-issued"; for instant revocation keep a deny-list or use short tokens + refresh tokens |

**Refresh tokens** (next step after this course): a short-lived access token (15 min) plus a long-lived refresh token stored server-side, exchanged at `/api/auth/refresh` for new access tokens and revocable at logout.

For bigger systems, an **authorization server** (Keycloak, Auth0, Okta, Spring Authorization Server) issues tokens and your API becomes a *resource server* (`spring-boot-starter-security-oauth2-resource-server`) that only validates them.

## 13. Trying It With curl

Real results from the final project (the admin is the dev-only test account):

```bash
TOKEN=$(curl -s -X POST localhost:8080/api/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"asha@example.com","password":"reading-is-fun"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')

curl -X POST localhost:8080/api/books/1/reviews -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"rating":5,"comment":"Lovely"}'
```

| Request | Status |
|---|---|
| `POST /api/auth/register` (new email) | `201` `{"token":"eyJ..."}` |
| `POST /api/auth/login` wrong password | `401` "Wrong email or password" |
| Review with Asha's token | `201` |
| `GET /api/books/1/rating` | `200` `{"bookId":1,"average":5.0}` |
| Review with no token | `401` |
| Review with a tampered token (role → ADMIN) | `401` |
| `POST /api/books` with Asha's token | `403` (JSON above) |
| `POST /api/books` with the admin's token | `201`, `Location: http://localhost:8080/api/books/4` |
| `GET /actuator/metrics` with Asha's / the admin's token | `403` / `200` |

In Swagger UI (week 7), click **Authorize**, paste the token, and every request sends it.

## 14. Common Mistakes

| Mistake | Symptom | Fix |
|---|---|---|
| Short or committed JWT secret | jjwt `WeakKeyException`; or anyone can forge tokens | ≥ 32 random bytes from an env var |
| Trusting the role claim alone | Demoted users keep admin rights until expiry | Reload the user, or use very short tokens |
| Tokens that never expire | A leak is permanent | `exp` of minutes to an hour |
| Private data in claims | Readable by anyone | Only ids and roles |
| Forgetting `@EnableMethodSecurity` | `@PreAuthorize` silently ignored | Add it to a config class |
| Catch-all handler swallowing `AccessDeniedException` | 500 instead of 403 | Specific handler (section 10) |
| JWT filter registered twice | Runs outside the security chain too | `FilterRegistrationBean.setEnabled(false)` |
| Identity taken from the request body | Users act as someone else | `@AuthenticationPrincipal` |
| Redirect URI typo in Google Console | `redirect_uri_mismatch` | Exact match, including port and path |
| OAuth client secret in `application.yml` | Leaked in git | Environment variables |

## 15. Terms Explained

| Term | Meaning |
|---|---|
| Token | A string proving who the client is |
| Bearer token | Whoever holds ("bears") it is treated as the user: `Authorization: Bearer …` |
| JWT | JSON Web Token: header.payload.signature |
| Claim | One field in the payload (`sub`, `exp`, `role`) |
| HMAC / HS256 | Signature using one shared secret |
| RS256 | Signature with a private key, checked with a public key |
| Access / refresh token | Short-lived token for API calls / long-lived token to get new access tokens |
| `OncePerRequestFilter` | Base class for filters that run once per request |
| Method security | Rules on methods: `@PreAuthorize`, `@PostAuthorize` |
| SpEL | Spring Expression Language, used inside `@PreAuthorize` |
| OAuth 2.0 | Standard for delegated access ("let this app act for me") |
| OpenID Connect | Identity layer on OAuth 2.0 (who the user is) |
| Authorization code flow | Browser gets a one-time code; the server swaps it for tokens |
| PKCE / state / nonce | Protections against stolen codes / forged callbacks / replayed ID tokens |
| Client ID / secret | Your app's identity at the provider |
| Resource server | An API that only validates tokens issued elsewhere |

## 16. Weekly Build - Token-Secured Bookstore

**Requirements:**
1. Add jjwt, `JwtService`, `JwtAuthFilter`; remove HTTP Basic.
2. `POST /api/auth/login` and `/register` return `{"token": ...}`.
3. Move admin rules to `@PreAuthorize`; keep only public/authenticated rules in `SecurityConfig`.
4. Reviews take the reviewer from `@AuthenticationPrincipal`.
5. 401/403 from method security come back as `ApiError` JSON.
6. Google sign-in with credentials from environment variables; a new Google user gets a JWT.
7. Bonus: refresh tokens (store them in a table, rotate on use, delete on logout).

**Checklist:**
- [ ] Decode your token and find `sub`, `exp` and the role
- [ ] Editing one character of the payload gives 401
- [ ] A USER token can review but not create books (403 JSON)
- [ ] Changing a user's role in the database takes effect on their next request
- [ ] No secret (JWT or Google) in any committed file

## 17. Interview Questions

1. **What is a JWT made of?** Header, payload (claims) and signature, Base64URL-encoded and dot-separated.
2. **Is a JWT encrypted?** No (for signed JWTs/JWS); anyone can read it. The signature only prevents tampering.
3. **How does a JWT filter work in Spring?** It reads the Bearer token, validates it, loads the user and puts an `Authentication` into the `SecurityContext` before the authorization checks.
4. **How do you log out with JWTs?** The client discards the token; for server-side revocation use short lifetimes plus refresh tokens or a deny-list.
5. **Session vs JWT?** Sessions keep state on the server (easy revocation, needs shared storage, CSRF risk); JWTs are stateless and scale easily but are harder to revoke.
6. **What does `@EnableMethodSecurity` enable?** `@PreAuthorize`, `@PostAuthorize` and related annotations on Spring beans.
7. **URL rules vs `@PreAuthorize`?** URL rules are coarse, central and run in the filter chain; method rules sit next to the code and can use parameters and beans.
8. **What is the OAuth2 authorization code flow?** Redirect to the provider, user consents, provider returns a code, the server exchanges code + secret for tokens.
9. **What is PKCE for?** It binds the code to the client that started the flow, so an intercepted code is useless.
10. **HS256 vs RS256?** One shared secret signs and verifies vs a private key signs and a public key verifies (better when many services verify).

## 18. Cheat Sheet

```text
DEPS       io.jsonwebtoken:jjwt-api/impl/jackson:0.13.0      spring-boot-starter-security-oauth2-client
CREATE     Jwts.builder().subject(email).claim("role", r).issuedAt(now).expiration(exp).signWith(key).compact()
KEY        Keys.hmacShaKeyFor(secret.getBytes(UTF_8))   (≥ 32 bytes, from ${JWT_SECRET})
PARSE      Jwts.parser().verifyWith(key).build().parseSignedClaims(t).getPayload()
FILTER     class JwtAuthFilter extends OncePerRequestFilter → SecurityContextHolder.getContext().setAuthentication(...)
           http.addFilterBefore(jwtAuthFilter, UsernamePasswordAuthenticationFilter.class)
           FilterRegistrationBean(filter).setEnabled(false)   ← don't run it twice
LOGIN      authManager.authenticate(new UsernamePasswordAuthenticationToken(email, pw))
METHODS    @EnableMethodSecurity   @PreAuthorize("hasRole('ADMIN')")   #param == authentication.name
WHO        @AuthenticationPrincipal UserDetails user
OAUTH2     SPRING_SECURITY_OAUTH2_CLIENT_REGISTRATION_GOOGLE_CLIENT_ID / _SECRET
           start: /oauth2/authorization/google   callback: /login/oauth2/code/google
           http.oauth2Login(o -> o.successHandler(handler))
RULES      HTTPS · short exp · secret in env · no private claims · reload user · 401 vs 403 as JSON
```
