---
mdx:
  format: md
---

# React 0 to 1 - An 8-Week Course (Index)

> **What this is:** a free, complete path from "I know a little JavaScript" to "I can build, test and ship a real React app". Eight weeks, one topic block per week, one project that grows every week.
>
> **Who it's for:** anyone who can write basic JavaScript (variables, `if`, loops, functions). Week 1 fills in the rest of the JavaScript React needs. Every new word is explained the first time it appears.
>
> **Built on React 19.** Every code sample comes from two real projects that were run with their tests passing: React 19.3, Vite 8, React Router 8, TanStack Query 5, React Hook Form 7, Zod 4, Tailwind CSS 4 and Vitest 5. Where these versions differ from the older tutorials you'll find online, the notes say so.
>
> **Related notes:** [React Complete Guide](../react/React_Complete_Guide.md) (one long reference) · Next course: [React 1 to 100 (expert)](../react-expert-course/00_React_Expert_Course_Index.md)

## Table of Contents
1. [How to Use This Course](#1-how-to-use-this-course)
2. [The 8 Weeks](#2-the-8-weeks)
3. [The Project You Build](#3-the-project-you-build)
4. [Setup (Week 0)](#4-setup-week-0)
5. [A Weekly Routine That Works](#5-a-weekly-routine-that-works)
6. [Verification Status](#6-verification-status)
7. [Downloads](#7-downloads)

---

## 1. How to Use This Course

- **Read the weeks in order.** Each week uses what the previous one built.
- **Type the code yourself.** Copy-pasting teaches your clipboard, not you. Every week has a **Weekly Build**: try it before you look at the finished project.
- **Each week has the same parts:**
  1. Concepts, each explained as *What is it? / Why is it needed? / How does it work?*
  2. Code from the real project
  3. **Common mistakes** to avoid
  4. **Terms explained**: every new word in one table
  5. **Weekly Build** with a checklist
  6. **10 interview questions** with short answers
  7. **Cheat sheet** for revision
- **Plan about 8-10 hours a week**: 3-4 hours reading and typing the examples, 4-5 hours on the weekly build, 1 hour on the interview questions.

## 2. The 8 Weeks

| Week | File | What you learn | Weekly build |
|---|---|---|---|
| 1 | [JavaScript for React](01_Week_1_JavaScript_for_React.md) | Values and equality, truthy/falsy, `??` and `?.`, closures, `map`/`filter`/`reduce`, destructuring, spread, immutable updates, modules, promises, `async`/`await`, the event loop, `node --test` | **JavaScript toolkit** with 23+ tests |
| 2 | [Your First React App](02_Week_2_Your_First_React_App.md) | What React is, React from a script tag, why bundlers, Vite, how the app starts, JSX, components, props, `children`, lists and keys, conditions, Tailwind CSS | **Static stays page** |
| 3 | [State, Props and Events](03_Week_3_State_Props_and_Events.md) | `useState`, trigger/render/commit, state as a snapshot, updater functions, batching, objects and arrays in state, events, controlled inputs, lifting state up, derived values | **Filters and favourites** |
| 4 | [Forms and Validation](04_Week_4_Forms_and_Validation.md) | Controlled forms, `FormData`, React Hook Form, Zod schemas, `zodResolver`, accessible errors, server-side errors, error boundaries | **Booking form** with live price |
| 5 | [Hooks in Depth](05_Week_5_Hooks_in_Depth.md) | `useEffect` and cleanup, when not to use effects, `useRef`, `ref` as a prop (no more `forwardRef`), `useMemo`, `useCallback`, `memo`, context, `useReducer`, custom hooks | **Saved favourites and keyboard search** |
| 6 | [React Router](06_Week_6_React_Router.md) | Client-side routing, route objects, layouts and `Outlet`, `Link`/`NavLink`, `useParams`, `useSearchParams`, `useNavigate`, protected and role-based routes, 404s and hosting | **Multi-page Stays Finder** |
| 7 | [Talking to APIs](07_Week_7_Talking_to_APIs.md) | A mock API, the Vite proxy, `fetch`, Axios, race conditions in effects, server vs client state, TanStack Query queries, keys, caching and mutations | **Live data** |
| 8 | [Testing and Capstone](08_Week_8_Testing_and_Capstone.md) | Vitest, React Testing Library, queries by role, user-event, async tests, MSW, full-page tests, checking that tests catch bugs, production builds, Netlify, the capstone | **26 green tests** and a deployable build |

```mermaid
flowchart LR
    W1["W1<br/>JavaScript"] --> W2["W2<br/>First app"]
    W2 --> W3["W3<br/>State"]
    W3 --> W4["W4<br/>Forms"]
    W4 --> W5["W5<br/>Hooks"]
    W5 --> W6["W6<br/>Router"]
    W6 --> W7["W7<br/>APIs"]
    W7 --> W8["W8<br/>Testing"]
```

## 3. The Project You Build

One app, **Stays Finder**, a small holiday-rental search, grows across the weeks:

| After week | Stays Finder can... |
|---|---|
| 2 | Show a grid of stays as cards, styled with Tailwind |
| 3 | Filter by city, price and guests, sort, and save favourites |
| 4 | Take a booking through a validated form with a live price |
| 5 | Remember favourites after a reload, debounce the search, focus it with `/` |
| 6 | Have real pages and URLs: search, stay details, favourites, sign-in, a protected account page, 404 |
| 7 | Load and save everything through an API, with caching, loading and error states |
| 8 | Prove all of it with 26 automated tests, and build for production |

```mermaid
flowchart TD
    App["App<br/>QueryClientProvider · AuthProvider · FavoritesProvider · RouterProvider"] --> Layout["Layout<br/>header, nav, ErrorBoundary, Outlet"]
    Layout --> Home["HomePage<br/>SearchFilters + StayCard grid"]
    Layout --> Stay["StayPage<br/>details + BookingForm"]
    Layout --> Fav["FavoritesPage"]
    Layout --> Login["LoginPage"]
    Layout --> Guard["RequireAuth"] --> Account["AccountPage"]
    Home -. "useStays" .-> API["/api (mock API or MSW in tests)"]
    Stay -. "useStay, useCreateBooking" .-> API
    Fav -. "useQueries" .-> API
```

## 4. Setup (Week 0)

| Tool | Why | Check it works |
|---|---|---|
| **Node.js 22.22 or newer** (nodejs.org, or `nvm`/`fnm`) | Runs Vite, the tests and the mock API. React Router 8 needs 22.22+ | `node --version` |
| **VS Code** with the ESLint and Tailwind CSS IntelliSense extensions | Writing code | Open a folder, see JSX highlighting |
| **A modern browser** with **React Developer Tools** | See components, props, state, and profile renders | A "Components" tab in DevTools |
| **Git** and a GitHub account | Saving and deploying your work | `git --version` |
| `curl` (built into macOS, Linux and Windows 10+) | Calling the API by hand | `curl --version` |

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
| Versions | React 19.3.1, Vite 8.4, React Router 8.5, TanStack Query 5.108, React Hook Form 7.94, Zod 4.6, Axios 1.23, Tailwind 4.3, Vitest 5.1, MSW 3.0, Node 22 |
| JavaScript exercises (week 1) | 23 tests with `node --test`, all passing; the demo output in the lesson is the real output |
| Stays Finder tests | 26 tests (unit, hook, component, and full pages with routing, forms and the API through MSW), all passing, also from a fresh unzip of the download |
| Tests catch bugs | Changing the service fee made 2 tests fail, as expected (week 8) |
| Running app | Built with `vite build`; run with the dev server and the mock API, and every endpoint called through the Vite proxy with `curl` (week 7) |
| Lesson-only snippets | The examples that are not part of the project (week 3's search page, week 4's newsletter and contact forms and the Zod example, week 5's guest picker, week 6's role guard, week 7's effect-based fetch) were each rendered and exercised in a test |
| **Not run** | The script-tag page in week 2 (it needs a browser and a CDN), the Netlify deploy in week 8, and no screenshots in a real browser: all UI checks ran in jsdom |

Surprises found while checking, and covered in the weeks:
- React Router 8 is current, and works the same as version 7 for everything in this course; only its framework mode changed. It needs Node 22.22+ (week 6).
- Zod 4 takes `{ error: '...' }` for messages (`message` is deprecated), and `z.email()` is now top level (week 4).
- In React 19, `ref` is a normal prop and a context is its own provider (`<Ctx value>`) (week 5).
- `fetch` doesn't reject on 404, which the tests check through MSW (week 7).
- The production bundle is 553 kB (174 kB gzipped) before any code splitting (week 8).

## 7. Downloads

- **[react-fundamentals-stays-finder.zip](https://ritiksharma142001.github.io/one-notes/downloads/react-fundamentals-stays-finder.zip)**: the Stays Finder app (weeks 2-8), with its tests and mock API
- **[react-fundamentals-js-basics.zip](https://ritiksharma142001.github.io/one-notes/downloads/react-fundamentals-js-basics.zip)**: the JavaScript exercises (week 1)

The course outline follows the public syllabus of Coding Shuttle's "React 19 0 to 100" programme; all explanations and code here are original.
