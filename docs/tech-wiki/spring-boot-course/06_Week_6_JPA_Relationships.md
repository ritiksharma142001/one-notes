---
mdx:
  format: md
---

# Week 6 - JPA Relationships

> **Goal of this week:** connect tables the way real data is connected (authors write books, books belong to categories, readers write reviews), and learn to load related data without accidentally running hundreds of queries.
>
> **Prerequisites:** [Week 5](05_Week_5_Spring_Data_JPA_Basics.md): entities, repositories, transactions.
>
> Previous: [Week 5 - Spring Data JPA Basics](05_Week_5_Spring_Data_JPA_Basics.md) · Next: [Week 7 - Production-Ready Features](07_Week_7_Production_Ready_Features.md)

## Table of Contents
1. [Relationships in Tables](#1-relationships-in-tables)
2. [The Four Mapping Annotations](#2-the-four-mapping-annotations)
3. [Owning Side and mappedBy](#3-owning-side-and-mappedby)
4. [The Bookstore Model](#4-the-bookstore-model)
5. [Lazy and Eager Loading](#5-lazy-and-eager-loading)
6. [The N+1 Problem - Measured](#6-the-n1-problem---measured)
7. [Fixing N+1 - Fetch Joins and EntityGraph](#7-fixing-n1---fetch-joins-and-entitygraph)
8. [LazyInitializationException and open-in-view](#8-lazyinitializationexception-and-open-in-view)
9. [Cascade and orphanRemoval](#9-cascade-and-orphanremoval)
10. [The One-to-One Trap](#10-the-one-to-one-trap)
11. [Using Relationships in the Service](#11-using-relationships-in-the-service)
12. [Common Mistakes](#12-common-mistakes)
13. [Terms Explained](#13-terms-explained)
14. [Weekly Build - Authors, Categories, Reviews](#14-weekly-build---authors-categories-reviews)
15. [Interview Questions](#15-interview-questions)
16. [Cheat Sheet](#16-cheat-sheet)

---

## 1. Relationships in Tables

Databases connect tables with **foreign keys**: a column holding the id of a row in another table.

| Relationship | Example | How the tables store it |
|---|---|---|
| One-to-one | An author has one profile | One table has a unique foreign key to the other |
| One-to-many / many-to-one | An author writes many books | `books.author_id` → `author.id` (the "many" side holds the key) |
| Many-to-many | Books have many categories; categories have many books | A **join table** `book_categories(book_id, category_id)` |

```mermaid
erDiagram
    AUTHOR ||--o| AUTHOR_PROFILE : "has"
    AUTHOR ||--o{ BOOKS : "writes"
    BOOKS ||--o{ REVIEW : "has"
    BOOKS }o--o{ CATEGORY : "book_categories"
```

## 2. The Four Mapping Annotations

| Annotation | Read it as | Default fetch |
|---|---|---|
| `@ManyToOne` | Many books → one author | **EAGER** (change it to LAZY) |
| `@OneToMany` | One author → many books | LAZY |
| `@OneToOne` | One author → one profile | **EAGER** (change it to LAZY) |
| `@ManyToMany` | Many books ↔ many categories | LAZY |

**Rule from experience:** set `fetch = FetchType.LAZY` on every `@ManyToOne` and `@OneToOne`. You then decide per query what to load (section 7).

## 3. Owning Side and mappedBy

In Java both objects can point at each other (`book.getAuthor()`, `author.getBooks()`); in the database there's only **one** foreign key. JPA needs to know which field controls that column.

- The **owning side** has the foreign key: `@ManyToOne @JoinColumn(name = "author_id")` on `Book.author`.
- The **inverse side** says "mapped by that field": `@OneToMany(mappedBy = "author")` on `Author.books`. It's a read-only view.

**Only changes to the owning side are saved.** `author.getBooks().add(book)` alone stores nothing; `book.setAuthor(author)` does. For collections you change often, add a helper that sets both sides, like `Book.addReview` below.

For `@OneToMany`/`@ManyToOne` pairs, the owner is always the `@ManyToOne` side (the "many" table has the column).

## 4. The Bookstore Model

The final course project. Every file below is compiled and covered by the tests in week 10.

**`entity/Author.java`**

```java
package com.example.bookstore.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.ArrayList;
import java.util.List;

@Entity
@Getter
@Setter
@NoArgsConstructor
public class Author {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 100)
    private String name;

    // One author has one profile. The author table holds the foreign key (profile_id),
    // so Hibernate knows whether a profile exists and can really load it lazily.
    @OneToOne(cascade = CascadeType.ALL, orphanRemoval = true, fetch = FetchType.LAZY)
    @JoinColumn(name = "profile_id", unique = true)
    private AuthorProfile profile;

    // One author writes many books; Book.author owns the relationship.
    @OneToMany(mappedBy = "author")
    private List<Book> books = new ArrayList<>();

    public Author(String name) {
        this.name = name;
    }
}
```

**`entity/AuthorProfile.java`**

```java
package com.example.bookstore.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Getter
@Setter
@NoArgsConstructor
/** Extra details about an author. Reached through Author.profile (one-directional). */
public class AuthorProfile {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(length = 2000)
    private String bio;

    private String website;
}
```

**`entity/Book.java`**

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
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

@Entity
@Table(name = "books")
@EntityListeners(AuditingEntityListener.class)
@Getter
@Setter
@NoArgsConstructor
public class Book {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 200)
    private String title;

    @Column(nullable = false, unique = true, length = 17)
    private String isbn;

    @Column(nullable = false, precision = 10, scale = 2)
    private BigDecimal price;

    private LocalDate publishedOn;

    private int stock;

    // Many books belong to one author. This side holds the author_id column.
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "author_id")
    private Author author;

    // Many books in many categories, through the book_categories join table.
    @ManyToMany
    @JoinTable(name = "book_categories",
            joinColumns = @JoinColumn(name = "book_id"),
            inverseJoinColumns = @JoinColumn(name = "category_id"))
    private Set<Category> categories = new HashSet<>();

    @OneToMany(mappedBy = "book", cascade = CascadeType.ALL, orphanRemoval = true)
    private List<Review> reviews = new ArrayList<>();

    @CreatedDate
    @Column(updatable = false)
    private Instant createdAt;

    @LastModifiedDate
    private Instant updatedAt;

    public void addReview(Review r) {
        reviews.add(r);
        r.setBook(this);
    }
}
```

**`entity/Category.java`** and **`entity/Review.java`**

```java
package com.example.bookstore.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Getter
@Setter
@NoArgsConstructor
public class Category {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 50)
    private String name;

    public Category(String name) {
        this.name = name;
    }
}
```

```java
package com.example.bookstore.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Getter
@Setter
@NoArgsConstructor
public class Review {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private int rating;

    @Column(length = 1000)
    private String comment;

    private String reviewer;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "book_id")
    private Book book;
}
```

Hibernate created the join table and the foreign keys from these classes (H2 log):

```sql
create table author (id bigint generated by default as identity, name varchar(100) not null,
                     profile_id bigint, primary key (id))
create table book_categories (book_id bigint not null, category_id bigint not null,
                              primary key (book_id, category_id))
create table review (id bigint generated by default as identity, comment varchar(1000),
                     rating integer not null, reviewer varchar(255), book_id bigint not null, primary key (id))
```

**Why `Set` for categories and `List` for reviews?** Hibernate handles a `Set` better for many-to-many (removing one link deletes one row instead of rewriting them all), and a book can't be in the same category twice anyway.

## 5. Lazy and Eager Loading

- **EAGER:** load the related data immediately, every time, whether you need it or not.
- **LAZY:** put a placeholder (a **proxy**) in the field and run the query only when you first use it (`book.getAuthor().getName()`).

EAGER sounds convenient but you can't turn it off per query: listing 1,000 book titles would also load 1,000 authors, their profiles and so on. LAZY everywhere plus loading what each query needs is the standard approach.

## 6. The N+1 Problem - Measured

**What is it?** You run **1** query for a list of N books, then touch each book's lazy author, and Hibernate runs **N** more queries, one per author. With 100 books, 101 queries.

This test (part of the course project) counts the real SQL statements Hibernate sent:

```java
package com.example.bookstore.repository;

import com.example.bookstore.entity.Author;
import com.example.bookstore.entity.AuthorProfile;
import com.example.bookstore.entity.Book;
import com.example.bookstore.entity.Category;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import org.hibernate.LazyInitializationException;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Shows the N+1 problem, its fix, cascading and LazyInitializationException by counting real SQL statements. */
@DataJpaTest(properties = "spring.jpa.properties.hibernate.generate_statistics=true")
@Transactional(propagation = Propagation.NOT_SUPPORTED)   // each repository call gets its own transaction
class RelationshipsTest {

    @Autowired BookRepository books;
    @Autowired AuthorRepository authors;
    @Autowired CategoryRepository categories;
    @Autowired EntityManagerFactory emf;
    @Autowired EntityManager em;

    private Statistics stats() {
        return emf.unwrap(SessionFactory.class).getStatistics();
    }

    private void saveThreeBooksByThreeAuthors() {
        Category fiction = categories.save(new Category("Fiction"));
        String[][] data = {{"Ruskin Bond", "The Blue Umbrella", "9788129103420"},
                {"R. K. Narayan", "Malgudi Days", "9780143039655"},
                {"A. P. J. Abdul Kalam", "Wings of Fire", "9788173711466"}};
        for (String[] d : data) {
            Book b = new Book();
            b.setAuthor(authors.save(new Author(d[0])));
            b.setTitle(d[1]);
            b.setIsbn(d[2]);
            b.setPrice(new BigDecimal("199"));
            b.setCategories(Set.of(fiction));
            books.save(b);
        }
    }

    @AfterEach
    void clean() {
        books.deleteAll();
        authors.deleteAll();
        categories.deleteAll();
    }

    @Test
    @Transactional   // one transaction so the lazy author can still be loaded
    void nPlusOne_thenFixedWithEntityGraph() {
        saveThreeBooksByThreeAuthors();
        em.flush();
        em.clear();                            // forget loaded objects, so the next reads hit the database

        stats().clear();
        List<Book> all = books.findAll();
        all.forEach(b -> b.getAuthor().getName());                     // touch each lazy author
        long nPlusOne = stats().getPrepareStatementCount();

        em.clear();
        stats().clear();
        List<Book> fetched = books.findAllWithAuthorAndCategories();
        fetched.forEach(b -> b.getAuthor().getName());
        long withGraph = stats().getPrepareStatementCount();

        System.out.println("N+1 demo: findAll + authors = " + nPlusOne + " queries, entity graph = " + withGraph + " query");
        assertThat(nPlusOne).isEqualTo(4);   // 1 for the books + 1 per author
        assertThat(withGraph).isEqualTo(1);  // one query with joins
    }

    @Test
    void lazyFieldOutsideTransactionFails() {
        saveThreeBooksByThreeAuthors();
        Book b = books.findByIsbn("9788129103420").orElseThrow();   // its transaction has ended
        assertThatThrownBy(() -> b.getAuthor().getName())
                .isInstanceOf(LazyInitializationException.class)
                .hasMessageContaining("no session");
    }

    @Test
    void cascadeSavesTheProfileWithTheAuthor() {
        Author a = new Author("Ruskin Bond");
        AuthorProfile p = new AuthorProfile();
        p.setBio("Writes about the hills.");
        a.setProfile(p);
        authors.save(a);                       // one save; cascade = ALL inserts the profile too
        assertThat(p.getId()).isNotNull();
    }
}
```

Output:

```text
N+1 demo: findAll + authors = 4 queries, entity graph = 1 query
```

Three books by three authors: 1 query for the books + 3 for the authors. The entity graph version loads everything in **one** query.

**Where it hides:** any loop that touches a relationship, and especially mapping entities to DTOs (`b.getAuthor().getName()` in `BookMapper`). Watch the SQL log in development (`show-sql` or `logging.level.org.hibernate.SQL: DEBUG`): the same query repeated with different ids is N+1.

## 7. Fixing N+1 - Fetch Joins and EntityGraph

**Option 1: `JOIN FETCH` in JPQL**

```java
@Query("select b from Book b join fetch b.author where b.price < :max")
List<Book> cheapWithAuthor(@Param("max") BigDecimal max);
```

**Option 2: `@EntityGraph`**: name the relationships to load; works with derived queries too.

```java
@EntityGraph(attributePaths = {"author", "categories"})
@Query("select b from Book b")
List<Book> findAllWithAuthorAndCategories();

@EntityGraph(attributePaths = "author")
Optional<Book> findWithAuthorById(Long id);
```

The single query Hibernate generated:

```sql
select b1_0.id, b1_0.author_id, a1_0.id, a1_0.name, a1_0.profile_id, c1_0.book_id, c1_1.id, c1_1.name,
       b1_0.created_at, b1_0.isbn, b1_0.price, b1_0.published_on, b1_0.stock, b1_0.title, b1_0.updated_at
from books b1_0
join author a1_0 on a1_0.id=b1_0.author_id
left join book_categories c1_0 on b1_0.id=c1_0.book_id
left join category c1_1 on c1_1.id=c1_0.category_id
```

**Option 3: batch fetching.** `spring.jpa.properties.hibernate.default_batch_fetch_size: 50` makes Hibernate load lazy relations 50 at a time (`where id in (?, ?, …)`), turning N+1 into 1 + N/50. It's a good safety net for the whole app.

**Option 4: DTO projections.** Select only the columns you need, straight into a record: `@Query("select new com.example.bookstore.dto.BookTitle(b.title, b.author.name) from Book b")`.

**Careful with paging:** fetching a *collection* (`categories`, `reviews`) together with `Pageable` makes Hibernate page in memory (it logs a warning). Fetch-join `@ManyToOne` relations freely; for collections on paged lists use batch fetching.

## 8. LazyInitializationException and open-in-view

**What is it?** A lazy proxy can only load its data while the transaction (the Hibernate session) that created it is still open. Touch it afterwards and you get:

```text
org.hibernate.LazyInitializationException: Could not initialize proxy [Author#1] - no session
```

The test `lazyFieldOutsideTransactionFails` above reproduces it.

**Fixes, best first:**
1. Do the work, including mapping to DTOs, **inside the `@Transactional` service method**. That's why `BookService` returns `BookResponse`, never `Book`.
2. Load what you need up front (`@EntityGraph`, `join fetch`).

**open-in-view.** By default, Spring Boot keeps the session open until the HTTP response is written ("Open Session in View"), so lazy loading "works" even in controllers or during JSON serialisation. It hides N+1 problems and holds a database connection for the whole request, and Boot logs a warning about it at startup. This course turns it off:

```yaml
spring:
  jpa:
    open-in-view: false
```

With it off, mistakes fail loudly in development instead of slowly in production.

## 9. Cascade and orphanRemoval

**Cascade** passes an operation from a parent to its children:

| Type | Effect |
|---|---|
| `PERSIST` | Saving the parent saves new children |
| `MERGE` | Merging the parent merges the children |
| `REMOVE` | Deleting the parent deletes the children |
| `ALL` | All of the above (plus `REFRESH`, `DETACH`) |

`orphanRemoval = true` deletes a child that's removed from the parent's collection: `book.getReviews().remove(r)` deletes that review row.

Use them where the child **belongs to** the parent and has no life of its own: `Book → reviews`, `Author → profile`. **Never cascade `REMOVE` on `@ManyToOne` or `@ManyToMany`**: deleting one book must not delete its author or the "Fiction" category shared by other books.

```java
public void addReview(Review r) {   // in Book
    reviews.add(r);
    r.setBook(this);                // set the owning side!
}

find(bookId).addReview(review);     // in BookService: no reviewRepository.save() needed
```

## 10. The One-to-One Trap

A first version of this project mapped the profile with the foreign key in `author_profile.author_id` and `@OneToOne(mappedBy = "author", fetch = LAZY)` on `Author`. The query counter showed **7** queries instead of 4:

```text
N+1 demo: findAll + authors = 7 queries, entity graph = 4 query
```

The extra 3 were `select ... from author_profile where author_id=?` for every author, even though nothing touched the profile.

**Why:** on the side *without* the foreign key, Hibernate can't know if a profile exists (it might be `null`) without querying, so it can't create a lazy proxy. `LAZY` is silently ignored there.

**Fix:** put the foreign key on the side you load most (`author.profile_id`), as in section 4. Other options: `@MapsId` (the profile shares the author's id) or one-directional mapping. Always check the SQL log.

## 11. Using Relationships in the Service

The request now names the author and categories as text, and the service finds or creates them:

```java
package com.example.bookstore.service;

import com.example.bookstore.dto.BookRequest;
import com.example.bookstore.dto.BookResponse;
import com.example.bookstore.dto.PageResponse;
import com.example.bookstore.dto.ReviewRequest;
import com.example.bookstore.entity.Author;
import com.example.bookstore.entity.Book;
import com.example.bookstore.entity.Category;
import com.example.bookstore.entity.Review;
import com.example.bookstore.exception.DuplicateResourceException;
import com.example.bookstore.exception.ResourceNotFoundException;
import com.example.bookstore.repository.AuthorRepository;
import com.example.bookstore.repository.BookRepository;
import com.example.bookstore.repository.CategoryRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

@Service
@RequiredArgsConstructor // constructor injection for every final field
@Slf4j
@Transactional(readOnly = true)
public class BookService {

    private final BookRepository books;
    private final AuthorRepository authors;
    private final CategoryRepository categories;

    public PageResponse<BookResponse> list(String author, Pageable pageable) {
        var page = (author == null || author.isBlank())
                ? books.findAll(pageable)
                : books.findByAuthorNameIgnoreCase(author, pageable);
        return PageResponse.of(page.map(BookMapper::toResponse));
    }

    public BookResponse get(Long id) {
        return BookMapper.toResponse(find(id));
    }

    public List<BookResponse> search(String q) {
        return books.findByTitleContainingIgnoreCase(q).stream().map(BookMapper::toResponse).toList();
    }

    @Transactional
    public BookResponse create(BookRequest req) {
        String isbn = normalise(req.isbn());
        if (books.existsByIsbn(isbn)) throw new DuplicateResourceException("A book with ISBN " + isbn + " already exists");
        Book b = new Book();
        apply(b, req);
        Book saved = books.save(b);
        log.info("Created book {} ({})", saved.getId(), saved.getTitle());
        return BookMapper.toResponse(saved);
    }

    @Transactional
    public BookResponse update(Long id, BookRequest req) {
        Book b = find(id);
        String isbn = normalise(req.isbn());
        if (!isbn.equals(b.getIsbn()) && books.existsByIsbn(isbn))
            throw new DuplicateResourceException("A book with ISBN " + isbn + " already exists");
        apply(b, req);
        // No save() needed: b is managed, so changes are written when the transaction commits.
        return BookMapper.toResponse(b);
    }

    @Transactional
    public void delete(Long id) {
        books.delete(find(id));
    }

    @Transactional
    public void addReview(Long bookId, ReviewRequest req, String reviewer) {
        Review r = new Review();
        r.setRating(req.rating());
        r.setComment(req.comment());
        r.setReviewer(reviewer);
        find(bookId).addReview(r); // cascade = ALL saves the review
    }

    public Double averageRating(Long bookId) {
        find(bookId);
        return books.averageRating(bookId);
    }

    private Book find(Long id) {
        return books.findById(id).orElseThrow(() -> new ResourceNotFoundException("Book", id));
    }

    private void apply(Book b, BookRequest req) {
        b.setTitle(req.title().trim());
        b.setIsbn(normalise(req.isbn()));
        b.setPrice(req.price());
        b.setPublishedOn(req.publishedOn());
        b.setStock(req.stock());
        Author a = authors.findByNameIgnoreCase(req.author().trim())
                .orElseGet(() -> authors.save(new Author(req.author().trim())));
        b.setAuthor(a);
        Set<Category> cats = new HashSet<>();
        if (req.categories() != null) {
            for (String name : req.categories()) {
                cats.add(categories.findByNameIgnoreCase(name.trim())
                        .orElseGet(() -> categories.save(new Category(name.trim()))));
            }
        }
        b.setCategories(cats);
    }

    static String normalise(String isbn) {
        return isbn.replaceAll("[-\\s]", "");
    }
}
```

```java
package com.example.bookstore.service;

import com.example.bookstore.dto.BookResponse;
import com.example.bookstore.entity.Book;
import com.example.bookstore.entity.Category;

final class BookMapper {
    private BookMapper() {}

    static BookResponse toResponse(Book b) {
        return new BookResponse(
                b.getId(), b.getTitle(), b.getIsbn(), b.getPrice(), b.getPublishedOn(), b.getStock(),
                b.getAuthor().getName(),
                b.getCategories().stream().map(Category::getName).sorted().toList());
    }
}
```

Queries can follow relationships with a `.` in JPQL or by joining words in derived names:

```java
Page<Book> findByAuthorNameIgnoreCase(String author, Pageable pageable);   // b.author.name
long countByAuthorId(Long authorId);                                       // b.author.id

@Query("select b from Book b join b.categories c where lower(c.name) = lower(:category)")
List<Book> findInCategory(@Param("category") String category);
```

## 12. Common Mistakes

| Mistake | Symptom | Fix |
|---|---|---|
| Leaving `@ManyToOne` EAGER | Extra joins/queries on every load | `fetch = FetchType.LAZY` |
| Setting only the inverse side | Relationship not saved | Set the owning side (helper methods) |
| Returning entities from controllers | Infinite JSON loops, `LazyInitializationException` | DTOs built inside the transaction |
| `@Data`/`@ToString` on entities | `StackOverflowError` (book → author → books → …) | `@Getter @Setter` only |
| `CascadeType.REMOVE` on shared data | Deleting a book deletes its category | Cascade only parent → owned children |
| `mappedBy` one-to-one "lazy" | Hidden query per row | Foreign key on the loaded side |
| `join fetch` a collection with paging | In-memory paging warning, slow | Batch fetching for collections |
| Relying on open-in-view | N+1 in production | `open-in-view: false` |

## 13. Terms Explained

| Term | Meaning |
|---|---|
| Foreign key | A column holding another table's id |
| Join table | A table that links two others in a many-to-many |
| Owning side | The side whose field controls the foreign key |
| Inverse side / `mappedBy` | The read-only mirror of the owning side |
| Unidirectional / bidirectional | One side knows the other / both do |
| Fetch type | When related data loads: LAZY (on use) or EAGER (always) |
| Proxy | A stand-in object that loads its data on first use |
| N+1 problem | 1 query for a list + 1 per item for a relationship |
| Fetch join | `join fetch` in JPQL: load a relation in the same query |
| `@EntityGraph` | Annotation listing the relations a repository method loads |
| Batch fetching | Loading lazy relations for many rows with one `IN (...)` query |
| `LazyInitializationException` | Touching a lazy relation after the session closed |
| Open Session in View | Keeping the session open for the whole web request |
| Cascade | Passing persist/remove/… from parent to children |
| Orphan removal | Deleting a child removed from its parent's collection |

## 14. Weekly Build - Authors, Categories, Reviews

**Requirements:**
1. Add `Author`, `AuthorProfile`, `Category`, `Review` and the relationships in section 4.
2. `BookRequest` takes `author` (a name) and `categories` (a set of names); the service finds or creates them.
3. `BookResponse` returns the author name and the sorted category names.
4. Endpoints: `GET /api/books?category=Fiction`, `POST /api/books/{id}/reviews`, `GET /api/books/{id}/rating` (native `avg`).
5. Add `RelationshipsTest` and make it pass.
6. Add `GET /api/authors/{id}` returning the author, their profile and their book titles, using one `@EntityGraph` query.

**Checklist:**
- [ ] Every `@ManyToOne`/`@OneToOne` is LAZY
- [ ] `open-in-view: false`, and nothing breaks
- [ ] The SQL log for `GET /api/books` shows no repeated per-row queries (add `default_batch_fetch_size` if needed)
- [ ] Deleting a book deletes its reviews but not its author or categories

## 15. Interview Questions

1. **What is the owning side?** The side with the foreign key (the `@JoinColumn`); only its changes are written to the database. The other side uses `mappedBy`.
2. **Default fetch types?** `@ManyToOne`/`@OneToOne` EAGER; `@OneToMany`/`@ManyToMany` LAZY.
3. **What is the N+1 problem and how do you fix it?** One query for the list plus one per row for a relation; fix with `join fetch`, `@EntityGraph`, batch fetching or DTO projections.
4. **What causes `LazyInitializationException`?** Accessing an uninitialised lazy relation after its session/transaction closed.
5. **What is open-in-view and why disable it?** It keeps the session open through view rendering; it hides N+1 and holds connections. Disable it and load data inside services.
6. **`CascadeType.ALL` vs `orphanRemoval`?** Cascade passes operations to children; orphan removal deletes children removed from the collection.
7. **Why not cascade REMOVE on many-to-many?** The other side is shared; you'd delete data other rows still use.
8. **How is a many-to-many stored?** In a join table with two foreign keys.
9. **Why might a LAZY one-to-one load eagerly?** On the inverse side Hibernate can't tell null from present without a query, so it can't create a proxy.
10. **Why `Set` for `@ManyToMany`?** Efficient updates (Hibernate rewrites a whole `List`-based bag on change) and no duplicates.

## 16. Cheat Sheet

```text
MANY→ONE   @ManyToOne(fetch = LAZY, optional = false) @JoinColumn(name = "author_id") Author author;
ONE→MANY   @OneToMany(mappedBy = "author") List<Book> books = new ArrayList<>();
MANY↔MANY  @ManyToMany @JoinTable(name="book_categories", joinColumns=@JoinColumn(name="book_id"),
                                 inverseJoinColumns=@JoinColumn(name="category_id")) Set<Category> categories;
ONE↔ONE    @OneToOne(cascade = ALL, orphanRemoval = true, fetch = LAZY) @JoinColumn(name="profile_id", unique=true)
OWNED KIDS @OneToMany(mappedBy="book", cascade=ALL, orphanRemoval=true) + addX() helper setting both sides
N+1 FIX    @EntityGraph(attributePaths = {"author","categories"})   "select b from Book b join fetch b.author"
           spring.jpa.properties.hibernate.default_batch_fetch_size: 50
LAZY ERR   map to DTOs inside @Transactional services     spring.jpa.open-in-view: false
NEVER      EAGER everywhere · @Data on entities · cascade REMOVE on shared data · entities in JSON
```
