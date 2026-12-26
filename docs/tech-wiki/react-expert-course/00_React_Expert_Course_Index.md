---
mdx:
  format: md
---

# React 1 to 100 - An 8-Week Expert Course (Index)

> **What this is:** the follow-up to [React 0 to 1](../react-course/00_React_Course_Index.md). Eight weeks that take you from "I can build a React app" to "I can design, secure, speed up, test and ship a large one": global state, real authentication, React 19's concurrent APIs, React's internals and performance, design patterns, Next.js with Server Components, and CI/CD to Netlify and AWS.
>
> **Who it's for:** anyone who has finished the fundamentals course or can already build a React app with state, effects, routing, forms and data fetching. Every new word is still explained the first time it appears.
>
> **Built on React 19.** All code comes from two projects that were run with their tests passing: **StayBook** (React 19.3, Vite 8, Redux Toolkit 2.17, React Redux 9.3, Zustand 5.1, React Router 8.5, TanStack Virtual 3.15, Axios 1.23, the React Compiler 1.0) and **Next Stays** (Next.js 16.5).
>
> **Related notes:** [React Complete Guide](../react/React_Complete_Guide.md) · Previous course: [React 0 to 1](../react-course/00_React_Course_Index.md) · Backend: [Spring Boot 0 to 1](../spring-boot-course/00_Spring_Boot_Course_Index.md)

## Table of Contents
1. [How to Use This Course](#1-how-to-use-this-course)
2. [The 8 Weeks](#2-the-8-weeks)
3. [The Projects](#3-the-projects)
4. [Setup](#4-setup)
5. [Verification Status](#5-verification-status)
6. [Downloads](#6-downloads)

---

## 1. How to Use This Course

- **Do the weeks in order.** Weeks 1-6 grow one app, StayBook. Week 7 is a separate Next.js app. Week 8 deploys StayBook and finishes it as the capstone.
- **Run the project while you read.** Download StayBook (below), run `npm test`, then start the mock API and the app. Every code block in weeks 1-6 is a real file from it.
- **Each week has the same parts:** concepts (*what / why / how*), code from the project, common mistakes, terms explained, a weekly build with a checklist, 10 interview questions, and a cheat sheet.
- **Plan about 10 hours a week.** The weekly builds are bigger than in the fundamentals course: they ask you to extend StayBook in ways the code doesn't already show.

## 2. The 8 Weeks

| Week | File | What you learn | Weekly build |
|---|---|---|---|
| 1 | [State Management With Redux Toolkit](01_Week_1_State_Management_with_Redux_Toolkit.md) | When a store helps, `configureStore`, slices and Immer, selectors and `createSelector`, `createAsyncThunk`, entity adapters, RTK Query, testing with a real store | **Trips and compare** |
| 2 | [Zustand and Choosing a State Tool](02_Week_2_Zustand_and_Choosing_a_State_Tool.md) | Zustand stores, selectors, `useShallow`, `persist` and `devtools`, the kinds of state, context vs Redux vs Zustand, a decision guide | **Preferences and recently viewed** |
| 3 | [Authentication: JWT and Google Sign-In](03_Week_3_Authentication_JWT_and_Google_Sign_In.md) | JWTs from scratch, access and refresh tokens, where to keep them, rotation, an Axios interceptor with single-flight refresh, silent sign-in, role-based routes, Google sign-in | **Secure StayBook** |
| 4 | [React 19 Actions and Concurrent APIs](04_Week_4_React_19_Actions_and_Concurrent_APIs.md) | Transitions, async Actions, `useActionState`, `useFormStatus`, `useOptimistic`, `use` with Suspense, `useDeferredValue`, portals, `useImperativeHandle`, focus management | **Likes, bookings and reviews** |
| 5 | [How React Works and Performance](05_Week_5_How_React_Works_and_Performance.md) | Render and commit, reconciliation, keys and identity, Fiber, profiling, memoisation, the React Compiler, debounce and throttle, virtualisation, code and bundle splitting | **A fast list of 2,000 stays** |
| 6 | [React Design Patterns](06_Week_6_React_Design_Patterns.md) | Composition, container/presentational, custom hooks, HOCs, render props, compound components, state reducer, prop getters, controlled-or-uncontrolled | **A small component library** |
| 7 | [Next.js and Server Components](07_Week_7_Nextjs_and_Server_Components.md) | Rendering strategies, Server and Client Components, the App Router, streaming, `use cache`, Server Functions, metadata, route handlers, the Proxy | **Next Stays** |
| 8 | [CI/CD, Deployment and Capstone](08_Week_8_CICD_Deployment_and_Capstone.md) | Production builds, environment variables, SPA fallbacks, caching, GitHub Actions, Netlify, S3 + CloudFront, CodeBuild and CodePipeline, deploying Next.js | **Ship StayBook** |

```mermaid
flowchart LR
    W1["W1<br/>Redux"] --> W2["W2<br/>Zustand"]
    W2 --> W3["W3<br/>Auth"]
    W3 --> W4["W4<br/>React 19"]
    W4 --> W5["W5<br/>Performance"]
    W5 --> W6["W6<br/>Patterns"]
    W6 --> W7["W7<br/>Next.js"]
    W7 --> W8["W8<br/>CI/CD + capstone"]
```

## 3. The Projects

**StayBook** is a holiday-rental booking app: search 2,000 stays, open one, like it, read reviews, book it in a dialog, see and cancel your trips, compare up to three stays, change currency, edit your profile, and (as a host) see bookings per stay.

```mermaid
flowchart TD
    App["App<br/>Redux Provider · AuthProvider · RouterProvider"] --> Layout["Layout<br/>nav, currency (Zustand), logout, Suspense"]
    Layout --> Search["SearchPage<br/>RTK Query + useDeferredValue + virtual list"]
    Layout --> Stay["StayPage (lazy)<br/>LikeButton · Tabs · Reviews (use) · Modal + BookingForm"]
    Layout --> Login["LoginPage<br/>useActionState"]
    Layout --> Guard["RequireRole"]
    Guard --> Trips["TripsPage (lazy)<br/>Redux thunks"]
    Guard --> Profile["ProfilePage (lazy)"]
    Guard --> Host["HostPage (lazy, host/admin)"]
    Layout --> Compare["ComparePage (lazy)"]
    Search -. "axios + JWT interceptor" .-> API["Mock API<br/>(Node server, or MSW in tests)"]
    Stay -.-> API
    Trips -.-> API
```

The mock API is a real program, not canned data: it hashes passwords, signs and checks JWTs, rotates refresh tokens, checks booking dates and overlaps, and enforces roles. In the tests, the **same code** answers every request through MSW, so the tests exercise the real rules.

**Next Stays** (week 7) is a small Next.js 16 site with six stays, built to show Server Components, streaming, caching, Server Functions and the Proxy.

## 4. Setup

As in the fundamentals course: **Node.js 22.22 or newer**, VS Code, Git, and a browser with React Developer Tools. Add:
- the **Redux DevTools** browser extension (weeks 1 and 2);
- optionally, free **Netlify** and **AWS** accounts (week 8), and a **Google Cloud** project for Google sign-in (week 3).

```bash
unzip react-expert-staybook.zip && cd staybook
npm install
npm test           # 36 tests
npm run api        # terminal 1: mock API on http://localhost:4000
npm run dev        # terminal 2: http://localhost:5173
```

Sample accounts (local mock API only): `guest@staybook.test` / `guest-pass-1`, `host@staybook.test` / `host-pass-1`, `admin@staybook.test` / `admin-pass-1`.

## 5. Verification Status

| What | Checked on |
|---|---|
| Versions | React 19.3.1, Vite 8.4, Redux Toolkit 2.17, React Redux 9.3, Zustand 5.1, React Router 8.5, TanStack Virtual 3.15, Axios 1.23, babel-plugin-react-compiler 1.0, Vitest 5.1, MSW 3.0, Next.js 16.5, Node 22 |
| StayBook tests | 36 tests (mock-API rules, the single-flight refresh, the store, Zustand, patterns, throttling, and full pages with routing, auth, optimistic likes, the dialog and Suspense), all passing in repeated runs, and again from a fresh unzip of the download |
| Tests catch bugs | Removing the single-flight refresh fails the refresh test (week 3); the JWT tamper test fails on the first version of `verifyJwt` (week 3) |
| Running app | Mock API and dev server run together; login, `/me`, refresh rotation, reuse of an old refresh token, booking, overlap, roles, likes and logout all called through the Vite proxy with `curl` (week 3) |
| Builds | With and without the React Compiler, with and without vendor chunks; the sizes in week 5 are real |
| Next Stays | Built with `next build`; run with `next start`. Streaming timings, caching, the Server Function (called with `curl`), metadata, route handler, and 404 statuses with and without the Proxy were all checked against the running server; 4 Vitest tests for the server code (week 7) |
| CI/CD files | The workflow and `buildspec.yml` parse as YAML and every shell command passes `bash -n`; `netlify.toml` parses as TOML |
| **Not run** | Google sign-in (needs a real Google OAuth client), and the Netlify, GitHub Actions and AWS deploys themselves (need those accounts). No screenshots in a real browser: all UI checks ran in jsdom |

Surprises found while checking, and covered in the weeks:
- The first JWT verifier accepted a token with its last character changed, because several base64url endings decode to the same bytes (week 3).
- Firing several requests with an expired token signs the user out unless the refresh is shared (week 3).
- React 19 resets a form after its action, so a retyped field must be cleared first in tests, and error states should return the values (week 4).
- The virtual list renders no rows in jsdom until the container has a height (week 5).
- The React Compiler makes page chunks slightly *bigger*, in exchange for less work at runtime (week 5).
- In Next.js 16, a streamed page that calls `notFound()` returns status 200 with `noindex`; a Proxy gives a real 404 (week 7).

## 6. Downloads

- **[react-expert-staybook.zip](https://ritiksharma142001.github.io/one-notes/downloads/react-expert-staybook.zip)**: StayBook (weeks 1-6 and 8), with the mock API, 36 tests, and the CI/CD files
- **[react-expert-next-stays.zip](https://ritiksharma142001.github.io/one-notes/downloads/react-expert-next-stays.zip)**: Next Stays (week 7)

The course outline follows the public syllabus of Coding Shuttle's "React 19 0 to 100" programme; all explanations and code here are original.
