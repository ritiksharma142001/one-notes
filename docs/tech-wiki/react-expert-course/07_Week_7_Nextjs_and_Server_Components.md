---
mdx:
  format: md
---

# Week 7 - Next.js and Server Components

> **Goal of this week:** understand React Server Components and build a small Next.js 16 app with them: the App Router, server and client components, streaming with Suspense, caching with `use cache`, Server Functions for writes, metadata for SEO, route handlers, and a Proxy that runs before every page.
>
> **Prerequisites:** [Week 4](04_Week_4_React_19_Actions_and_Concurrent_APIs.md) (Actions, `useActionState`, `useOptimistic`, Suspense).
>
> Previous: [Week 6 - Design Patterns](06_Week_6_React_Design_Patterns.md) · Next: [Week 8 - CI/CD, Deployment and Capstone](08_Week_8_CICD_Deployment_and_Capstone.md)

## Table of Contents
1. [Why a Framework](#1-why-a-framework)
2. [Rendering Strategies](#2-rendering-strategies)
3. [React Server Components](#3-react-server-components)
4. [Creating the App](#4-creating-the-app)
5. [The App Router: Files Are Routes](#5-the-app-router-files-are-routes)
6. [Server Components That Fetch Data](#6-server-components-that-fetch-data)
7. [Client Components and the Boundary](#7-client-components-and-the-boundary)
8. [Streaming With Suspense](#8-streaming-with-suspense)
9. [Caching With use cache](#9-caching-with-use-cache)
10. [Server Functions: Writes From the Browser](#10-server-functions-writes-from-the-browser)
11. [Metadata, Static Params and Not Found](#11-metadata-static-params-and-not-found)
12. [Route Handlers and the Proxy](#12-route-handlers-and-the-proxy)
13. [Building and Checking It](#13-building-and-checking-it)
14. [Testing Server Code](#14-testing-server-code)
15. [SPA or Next.js?](#15-spa-or-nextjs)
16. [Common Mistakes](#16-common-mistakes)
17. [Terms Explained](#17-terms-explained)
18. [Weekly Build - Next Stays](#18-weekly-build---next-stays)
19. [Interview Questions](#19-interview-questions)
20. [Cheat Sheet](#20-cheat-sheet)

---

## 1. Why a Framework

A Vite single-page app (SPA) sends an almost empty HTML page plus JavaScript, and the browser builds the page. That has costs:
- Nothing shows until the JavaScript downloads and runs, and then the data loads: a **waterfall**.
- Search engines and link previews see an empty page unless they run JavaScript.
- Every library used for rendering (a Markdown parser, a date library) is downloaded by every visitor.

A **framework** such as Next.js renders on the server too, and adds routing, data loading, caching, image and font handling, and deployment conventions. React's own docs recommend starting new apps with a framework.

## 2. Rendering Strategies

| Strategy | HTML made | Good for |
|---|---|---|
| **CSR** (client-side rendering) | In the browser | Apps behind a login, dashboards |
| **SSR** (server-side rendering) | On the server, for each request | Pages that differ per request or user |
| **SSG** (static generation) | Once, at build time | Pages that rarely change: docs, marketing |
| **ISR / revalidation** | At build time, then refreshed in the background | Mostly static pages with occasional updates |
| **Streaming** | On the server, sent in pieces as each part is ready | Pages with one slow part |
| **PPR** (partial prerendering) | A static shell at build time + dynamic holes streamed per request | Most real pages: static layout, some live data |

Next.js 16 with `cacheComponents` mixes these **per component**, not per page: cached parts go into the prerendered shell, and uncached parts stream in through Suspense.

## 3. React Server Components

**What are they?** Components that run **only on the server**. Their code never goes to the browser; only their **result** does (a serialised description of the UI, the "RSC payload", plus HTML for the first load).

| | Server Component (the default in Next.js) | Client Component (`'use client'`) |
|---|---|---|
| Runs | On the server (at build time or per request) | On the server for the first HTML, then in the browser |
| Can be `async` and `await` data | Yes | No (use `use()` or a data library) |
| Can read databases, files, secrets | Yes | No |
| Hooks (`useState`, `useEffect`), event handlers | No | Yes |
| Adds to the JavaScript bundle | No | Yes |

**How do they work together?** A Server Component can render Client Components and pass them **serialisable props** (plain data, JSX, promises, and Server Functions). A Client Component can't import a Server Component, but it can receive one as `children`.

```mermaid
flowchart TD
    L["layout.jsx (server)"] --> P["page.jsx (server)<br/>await getStay(id)"]
    P --> H["h1 title (server: HTML only)"]
    P --> LB["LikeButton (client)<br/>useOptimistic"]
    P --> S["Suspense boundary"]
    S --> R["Reviews (server)<br/>await getReviews(id), slow"]
    P --> RF["ReviewForm (client)<br/>useActionState"]
```

## 4. Creating the App

The quickest start is `npx create-next-app@latest`. This course builds the project by hand so every file is visible:

```bash
mkdir next-stays && cd next-stays
npm init -y
npm install next react react-dom server-only
npm install -D vitest
```

```json
{
  "name": "next-stays",
  "private": true,
  "version": "1.0.0",
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "test": "vitest run"
  },
  "dependencies": {
    "next": "^16.5.3",
    "react": "^19.3.1",
    "react-dom": "^19.3.1",
    "server-only": "^0.0.1"
  },
  "devDependencies": {
    "vitest": "^5.1.2"
  }
}
```

```js
/** @type {import('next').NextConfig} */
const nextConfig = {
  // The current Next.js caching model: nothing is cached unless you say 'use cache',
  // and uncached data must sit inside <Suspense> so the rest of the page can be prerendered.
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
```

- `cacheComponents: true` turns on the Next.js 16 model: data is **not** cached unless you say so with `'use cache'`, and pages are prerendered as a static shell with dynamic parts streamed in.
- `partialPrefetching: true` lets `<Link>` prefetch only the static shell of linked pages.

## 5. The App Router: Files Are Routes

```text
app/
  layout.jsx              the HTML shell for every page
  page.jsx                /
  SearchBox.jsx           (a component, not a route: only page.jsx files become routes)
  actions.js              Server Functions
  error.jsx               error UI for the routes below it
  not-found.jsx           404 UI
  api/stays/route.js      GET /api/stays     (route handler, no UI)
  stays/[id]/
    page.jsx              /stays/1, /stays/2, ...
    loading.jsx           shown while the page loads
    LikeButton.jsx
    ReviewForm.jsx
lib/
  data.js                 data access (server only)
proxy.js                  runs before matching requests
```

| File | Purpose |
|---|---|
| `page.jsx` | The UI of a route; makes the folder a URL |
| `layout.jsx` | UI that wraps pages and stays mounted when navigating between them |
| `loading.jsx` | An automatic Suspense fallback for the page |
| `error.jsx` | An automatic error boundary (must be a Client Component) |
| `not-found.jsx` | Shown by `notFound()` and for unknown URLs |
| `route.js` | An HTTP endpoint (`GET`, `POST`, ...) |
| `[id]` folder | A dynamic segment: `params.id` |

```jsx
import Link from 'next/link';
import './globals.css';

export const metadata = { title: { default: 'Next Stays', template: '%s | Next Stays' } };

// The root layout wraps every page. It's a Server Component: it never ships as JavaScript.
export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <header>
          <Link href="/">Next Stays</Link>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
```

## 6. Server Components That Fetch Data

The data layer. In a real app these functions would query a database or call an API; here they read arrays with an artificial delay:

```js
import 'server-only'; // importing this file from a Client Component is now a build error
import { cacheLife, cacheTag } from 'next/cache';
import { STAY_IDS } from './stay-ids.js';

// Stands in for a database. It lives in the server process; the browser never receives it.
const stays = [
  { id: 1, title: 'Lakeview Cabin', city: 'Udaipur', pricePerNight: 3200, likes: 12 },
  { id: 2, title: 'Old Town Loft', city: 'Jaipur', pricePerNight: 2100, likes: 7 },
  { id: 3, title: 'Tea Garden Cottage', city: 'Munnar', pricePerNight: 2800, likes: 30 },
  { id: 4, title: 'Beach Hut', city: 'Goa', pricePerNight: 1800, likes: 4 },
  { id: 5, title: 'Sea Breeze Villa', city: 'Goa', pricePerNight: 7500, likes: 21 },
  { id: 6, title: 'Pine Ridge Homestay', city: 'Manali', pricePerNight: 1500, likes: 9 },
];
const reviews = new Map([
  [1, [{ id: 1, author: 'Kiran', text: 'Calm and spotless.' }]],
  [4, [{ id: 1, author: 'Neha', text: 'Steps from the sea.' }, { id: 2, author: 'Arjun', text: 'Basic but fun.' }]],
]);

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const stayIds = () => STAY_IDS;

// Cached: the result is stored and reused until its tag is invalidated or it expires.
export async function getStays(query = '') {
  'use cache';
  cacheLife('minutes');
  cacheTag('stays');
  await wait(300);
  const q = query.trim().toLowerCase();
  return stays.filter((s) => !q || s.title.toLowerCase().includes(q) || s.city.toLowerCase().includes(q));
}

export async function getStay(id) {
  'use cache';
  cacheLife('minutes');
  cacheTag(`stay-${id}`);
  await wait(200);
  return stays.find((s) => s.id === id) ?? null;
}

// Not cached: always fresh, so pages must render it inside <Suspense> (it streams in later).
export async function getReviews(id) {
  await wait(800);
  return reviews.get(id) ?? [];
}

export async function likeStay(id) {
  await wait(150);
  const stay = stays.find((s) => s.id === id);
  stay.likes += 1;
  return stay.likes;
}

export async function addReview(id, author, text) {
  const list = reviews.get(id) ?? [];
  list.push({ id: list.length + 1, author, text });
  reviews.set(id, list);
}
```

- `import 'server-only'` makes the **build fail** if a Client Component ever imports this file, so database code or secrets can't leak into the browser bundle.
- `'use cache'`, `cacheLife` and `cacheTag` are section 9.

The home page is an `async` Server Component. It awaits data directly: no `useEffect`, no loading state, no API call from the browser:

```jsx
import Link from 'next/link';
import { Suspense } from 'react';
import { getStays } from '../lib/data.js';
import SearchBox from './SearchBox.jsx';

// A Server Component can be async and read data directly: no useEffect, no API call, no loading state code.
async function Results({ searchParams }) {
  const { q = '' } = await searchParams; // reading the URL makes this part dynamic
  const stays = await getStays(q);
  if (stays.length === 0) return <p>No stays match &quot;{q}&quot;.</p>;
  return (
    <ul style={{ listStyle: 'none', padding: 0 }}>
      {stays.map((s) => (
        <li key={s.id} className="card">
          <Link href={`/stays/${s.id}`}>{s.title}</Link> <span className="muted">{s.city} · ₹{s.pricePerNight}</span>
        </li>
      ))}
    </ul>
  );
}

export default function HomePage({ searchParams }) {
  return (
    <>
      <h1>Find a stay</h1>
      {/* The static parts above are prerendered; these two stream in per request. */}
      <Suspense fallback={<input disabled placeholder="Search" />}>
        <SearchBox />
      </Suspense>
      <Suspense fallback={<p>Loading stays...</p>}>
        <Results searchParams={searchParams} />
      </Suspense>
    </>
  );
}
```

`searchParams` (and `params`) are **promises** in Next.js 16. Reading them makes that part of the page depend on the request, so it can't be in the static shell; that's why `Results` is inside `Suspense`.

## 7. Client Components and the Boundary

`'use client'` at the top of a file marks the **boundary**: this component and everything it imports are sent to the browser.

```jsx
'use client';
// A Client Component: it runs in the browser too, so it can use state, effects and events.
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState, useTransition } from 'react';

export default function SearchBox() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [text, setText] = useState(params.get('q') ?? '');
  const [isPending, startTransition] = useTransition();

  function handleChange(e) {
    setText(e.target.value);
    const next = new URLSearchParams(params);
    e.target.value ? next.set('q', e.target.value) : next.delete('q');
    // Navigation is a transition: the old results stay on screen (dimmed) until the new ones are ready.
    // If the user types again first, React drops the older navigation, so a slow old
    // response can never replace a newer one (no race condition to handle by hand).
    startTransition(() => router.replace(`${pathname}?${next}`));
  }

  return (
    <label className={isPending ? 'pending' : undefined}>
      Search <input value={text} onChange={handleChange} placeholder="City or name" />
      {isPending && <span className="muted"> searching...</span>}
    </label>
  );
}
```

- It updates the URL with `router.replace` inside `startTransition`. Next.js re-renders the Server Components for the new URL on the server and streams the result; the transition keeps the old results visible (dimmed via `isPending`) until the new ones arrive.
- The input starts from `q` in the URL, so the box is filled after a reload or when someone opens a shared link.

**Keep client components small and at the leaves.** Put `'use client'` on the button, not on the page: everything under the boundary ships to the browser.

## 8. Streaming With Suspense

The stay page:

```jsx
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { likeAction, reviewAction } from '../../actions.js';
import { getReviews, getStay, stayIds } from '../../../lib/data.js';
import LikeButton from './LikeButton.jsx';
import ReviewForm from './ReviewForm.jsx';

// Build-time list of ids: these pages are prerendered. Other ids are rendered on demand.
export function generateStaticParams() {
  return stayIds().map((id) => ({ id: String(id) }));
}

export async function generateMetadata({ params }) {
  const stay = await getStay(Number((await params).id));
  return { title: stay ? stay.title : 'Not found' };
}

async function Reviews({ stayId }) {
  const reviews = await getReviews(stayId); // slow and uncached: streams in after the rest
  if (reviews.length === 0) return <p>No reviews yet.</p>;
  return (
    <ul>
      {reviews.map((r) => (
        <li key={r.id}>
          <strong>{r.author}</strong>: {r.text}
        </li>
      ))}
    </ul>
  );
}

export default async function StayPage({ params }) {
  const id = Number((await params).id);
  const stay = await getStay(id);
  if (!stay) notFound();

  return (
    <article>
      <h1>{stay.title}</h1>
      <p className="muted">
        {stay.city} · ₹{stay.pricePerNight} / night
      </p>
      {/* A Server Component passes a Server Function to a Client Component as a prop. */}
      <LikeButton stayId={stay.id} likes={stay.likes} like={likeAction} />
      <h2>Reviews</h2>
      <Suspense fallback={<p>Loading reviews...</p>}>
        <Reviews stayId={stay.id} />
      </Suspense>
      <ReviewForm action={reviewAction.bind(null, stay.id)} />
    </article>
  );
}
```

`getReviews` takes 800 ms and isn't cached. Because `Reviews` is inside `<Suspense>`, Next.js sends the page **immediately** with the fallback, then sends the reviews' HTML later **in the same response**, with a tiny script that swaps it in.

Measured against the production server (`next start`), reading `/stays/4` as it arrived:

```text
0.01s  first chunk with: Beach Hut</h1>
0.01s  first chunk with: Loading reviews...
0.82s  first chunk with: Steps from the sea
```

The title, price and like button were on screen 0.8 s before the reviews, instead of everything waiting for the slowest query.

`loading.jsx` is the same idea for a whole route: Next.js wraps the page in `<Suspense fallback={<Loading />}>` automatically:

```jsx
// Shown instantly while this route segment renders: Next.js wraps page.jsx in <Suspense fallback={<Loading />}>.
export default function Loading() {
  return <p>Loading stay...</p>;
}
```

## 9. Caching With use cache

**What is it?** `'use cache'` at the top of an async function (or component, or file) caches its **result**, keyed by its arguments. Cached results can be part of the prerendered static shell.

| API (from `next/cache`) | Use |
|---|---|
| `'use cache'` | Cache this function's result |
| `cacheLife('minutes')` | How long it stays fresh (`'seconds'`, `'minutes'`, `'hours'`, `'days'`, `'max'`, or a custom profile) |
| `cacheTag('stay-4')` | Label the entry so it can be expired on demand |
| `updateTag('stay-4')` | In a Server Function: expire the tag, so this user's next render reads fresh data ("read your own writes") |
| `revalidateTag('stays', 'max')` | Mark a tag stale; the next request gets the old value while a fresh one is computed in the background |
| `refresh()` | In a Server Function: re-render the current page's uncached parts |

Measured: the first `/?q=goa` took 0.36 s (the 300 ms `getStays` delay); the second took 0.04 s, from the cache.

**What not to cache:** per-user data (the cache is shared between users unless you use `'use cache: private'`), and anything that must always be current. The reviews here stay uncached, and stream.

## 10. Server Functions: Writes From the Browser

**What are they?** Async functions in a `'use server'` file (or with `'use server'` inside them). Client Components call them like normal functions, or pass them to `<form action>`. Next.js turns each call into a `POST` request to the server. React calls these **Server Functions**; when used for forms and writes, they're also called **Server Actions**.

```js
'use server';
// Server Functions: called from the browser like normal functions, but they run on the server.
// Treat every argument as untrusted input: anyone can call these with any values.
import { refresh, updateTag } from 'next/cache';
import { addReview, likeStay } from '../lib/data.js';

export async function likeAction(stayId) {
  const id = Number(stayId);
  if (!Number.isInteger(id)) throw new Error('Bad stay id');
  const likes = await likeStay(id);
  updateTag(`stay-${id}`); // expire the cached stay so the next render reads the new count
  return likes;
}

// Used with useActionState: (previousState, formData) => newState. The stay id is bound in advance.
export async function reviewAction(stayId, previousState, formData) {
  const author = String(formData.get('author') ?? '').trim();
  const text = String(formData.get('text') ?? '').trim();
  if (author.length < 2) return { error: 'Enter your name', author, text };
  if (text.length < 5) return { error: 'Write at least 5 characters', author, text };
  await addReview(Number(stayId), author, text);
  refresh(); // re-render the current page so the uncached reviews list shows the new one
  return { error: null, message: 'Thanks for your review!' };
}
```

The like button is week 4's optimistic button, now calling the server directly:

```jsx
'use client';
import { useOptimistic, useState, useTransition } from 'react';

export default function LikeButton({ stayId, likes, like }) {
  const [count, setCount] = useState(likes);
  const [optimisticCount, addOne] = useOptimistic(count, (current) => current + 1);
  const [isPending, startTransition] = useTransition();

  return (
    <button
      onClick={() =>
        startTransition(async () => {
          addOne(); // show +1 at once
          const saved = await like(stayId); // calls the server
          startTransition(() => setCount(saved));
        })
      }
    >
      Like ({optimisticCount}){isPending ? ' ...' : ''}
    </button>
  );
}
```

The review form uses `useActionState`. The page **binds** the stay id in advance (`reviewAction.bind(null, stay.id)`), so the form action only receives `(previousState, formData)`:

```jsx
'use client';
import { useActionState } from 'react';

export default function ReviewForm({ action }) {
  const [state, formAction, isPending] = useActionState(action, { error: null });
  return (
    <form action={formAction} className="card">
      <h3>Add a review</h3>
      <p>
        <label>
          Name <input name="author" defaultValue={state.author} />
        </label>
      </p>
      <p>
        <label>
          Review <input name="text" defaultValue={state.text} />
        </label>
      </p>
      {state.error && <p role="alert">{state.error}</p>}
      {state.message && <p role="status">{state.message}</p>}
      <button disabled={isPending}>{isPending ? 'Sending...' : 'Send review'}</button>
    </form>
  );
}
```

**Security:** every Server Function is a public HTTP endpoint. Anyone can call it with any arguments. Validate every input, and check that the user is signed in and allowed, inside the function, not only in the UI. To show that, the action was called with `curl`, the way any attacker could:

```text
before:            Like (4)
POST /stays/4  Next-Action: <likeAction id>  body [4]     -> 200, new RSC payload
POST /stays/4  Next-Action: <likeAction id>  body [4]     -> 200
after:             Like (6)
POST ... body ["x"]                                       -> 500 (the 'Bad stay id' check)
```

(Next.js hides the real error message from the client in production; it shows a digest you can find in the server logs.)

## 11. Metadata, Static Params and Not Found

From the stay page above:
- `generateMetadata` sets the page's `<title>` (and could set description and Open Graph tags for link previews). With the layout's `title.template`, stay 4's title is **"Beach Hut | Next Stays"**.
- `generateStaticParams` lists ids to **prerender at build time**. The build output shows `/stays/[id]` with 6 paths.
- `notFound()` stops rendering and shows `not-found.jsx`:

```jsx
import Link from 'next/link';

export default function NotFound() {
  return (
    <>
      <h1>Not found</h1>
      <Link href="/">Back to search</Link>
    </>
  );
}
```

And the error boundary for unexpected errors. In Next.js 16 it receives `retry`, which re-renders the segment:

```jsx
'use client'; // error boundaries must be Client Components

export default function Error({ error, retry }) {
  return (
    <div role="alert">
      <p>Something went wrong{error.digest ? ` (reference ${error.digest})` : ''}.</p>
      <button onClick={() => retry()}>Try again</button>
    </div>
  );
}
```

**A streaming surprise:** without the Proxy below, `/stays/99` showed the not-found page but with status **200**, plus a `<meta name="robots" content="noindex">` tag. Because the page streams, the `200` status has already been sent by the time rendering reaches `notFound()`. Next.js adds `noindex` so search engines don't index it, which is acceptable for SEO. For a real `404` status, check before rendering starts: that's what the Proxy does.

## 12. Route Handlers and the Proxy

A **route handler** is an HTTP endpoint without UI, for webhooks, mobile apps or other services:

```js
import { getStays } from '../../../lib/data.js';

// A Route Handler: a plain HTTP endpoint inside the Next.js app, for other clients (mobile apps, webhooks).
export async function GET(request) {
  const q = request.nextUrl.searchParams.get('q') ?? '';
  return Response.json(await getStays(q));
}
```

`curl 'localhost:3100/api/stays?q=goa'` returned the JSON for the two Goa stays.

The **Proxy** (called Middleware before Next.js 16) runs **before** a request reaches a page. It can redirect, rewrite, set headers, or check a cookie. Here it sends unknown stay ids to a path with no page, so Next.js answers with a real 404:

```js
import { NextResponse } from 'next/server';
import { STAY_IDS } from './lib/stay-ids.js';

// Proxy (called middleware before Next.js 16) runs before a request reaches a page.
// Pages stream, and a streamed response has already sent "200 OK" by the time the page could
// call notFound(). Checking the id here, before rendering starts, gives a real 404 status.
export function proxy(request) {
  const id = Number(request.nextUrl.pathname.split('/')[2]);
  if (!STAY_IDS.includes(id)) {
    // Serve a path that has no page: Next.js renders app/not-found.jsx with a 404 status.
    return NextResponse.rewrite(new URL('/_missing', request.url));
  }
}

export const config = { matcher: '/stays/:id' };
```

```js
// The ids that exist. Shared by the data module and proxy.js (which must stay small and fast).
export const STAY_IDS = [1, 2, 3, 4, 5, 6];
```

The ids are in their own small file because the Proxy must not import `lib/data.js` (which is `server-only` and has the cache directives).

| Request | Before the Proxy | With the Proxy |
|---|---|---|
| `/stays/4` | 200 `<h1>Beach Hut</h1>` | 200 `<h1>Beach Hut</h1>` |
| `/stays/99` | 200 + `noindex` (not-found UI) | **404** `<h1>Not found</h1>` |
| `/stays/abc` | 200 + `noindex` | **404** |
| `/nope` | 404 | 404 |

Keep Proxy code fast and simple: it runs on every matching request. Don't do slow database work there.

## 13. Building and Checking It

```bash
npm run build
npm start -- -p 3100
```

The build prints each route and how it's rendered:

```text
Route (app)
┌ ◐ /
├ ○ /_not-found
├ ƒ /api/stays
└   /stays/[id]
  ├ ◐ /stays/[id]
  ├ ◐ /stays/1
  ├ ◐ /stays/2
  └ ◐ [+4 more paths]

ƒ Proxy (Middleware)

○  (Static)             prerendered as static content
◐  (Partial Prerender)  prerendered as static HTML with dynamic server-streamed content
ƒ  (Dynamic)            server-rendered on demand
```

`◐` is partial prerendering: the static shell is built ahead of time, and the Suspense parts stream on each request.

## 14. Testing Server Code

Server Functions and data functions are plain async functions, so Vitest can call them directly. The Next.js-only imports are replaced with test doubles:

```js
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Outside Next.js there is no request or cache, so replace those imports with spies.
vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ cacheLife: vi.fn(), cacheTag: vi.fn(), updateTag: vi.fn(), refresh: vi.fn() }));

const cache = await import('next/cache');
const { likeAction, reviewAction } = await import('../app/actions.js');
const { getReviews, getStays } = await import('../lib/data.js');

const form = (fields) => {
  const data = new FormData();
  Object.entries(fields).forEach(([k, v]) => data.set(k, v));
  return data;
};

beforeEach(() => vi.clearAllMocks());

describe('server actions', () => {
  it('likeAction counts the like and expires that stay\'s cache entry', async () => {
    expect(await likeAction(4)).toBe(5);
    expect(cache.updateTag).toHaveBeenCalledWith('stay-4');
  });

  it('likeAction rejects input that is not a stay id', async () => {
    await expect(likeAction('x')).rejects.toThrow('Bad stay id');
  });

  it('reviewAction validates, keeps what was typed, and saves valid reviews', async () => {
    expect(await reviewAction(2, null, form({ author: 'A', text: 'Great stay' }))).toEqual({ error: 'Enter your name', author: 'A', text: 'Great stay' });
    expect(await reviewAction(2, null, form({ author: 'Asha', text: 'ok' }))).toMatchObject({ error: 'Write at least 5 characters' });
    expect(cache.refresh).not.toHaveBeenCalled();

    expect(await reviewAction(2, null, form({ author: 'Asha', text: 'Great stay' }))).toEqual({ error: null, message: 'Thanks for your review!' });
    expect(cache.refresh).toHaveBeenCalledTimes(1);
    expect(await getReviews(2)).toEqual([{ id: 1, author: 'Asha', text: 'Great stay' }]);
  });
});

describe('data', () => {
  it('searches by city or name and tags the cache entry', async () => {
    expect((await getStays('goa')).map((s) => s.title)).toEqual(['Beach Hut', 'Sea Breeze Villa']);
    expect(cache.cacheTag).toHaveBeenCalledWith('stays');
  });
});
```

For whole pages, test the running app end to end with a browser tool such as Playwright, because async Server Components can't be rendered by Testing Library yet.

## 15. SPA or Next.js?

| Choose a Vite SPA when | Choose Next.js when |
|---|---|
| Everything is behind a login (no SEO needed) | Public pages must be indexed and shared |
| You already have a separate API | You want the server code next to the UI |
| Hosting must be static files (S3, any CDN) | You can run a Node server or use a platform such as Vercel |
| The app is very interactive (editors, dashboards) | Pages are content-heavy and first-load speed matters |

StayBook (weeks 1-6) is a good SPA: it's an app behind a login. Next Stays is a good Next.js site: public, indexable listing pages.

## 16. Common Mistakes

| Mistake | What happens | Fix |
|---|---|---|
| `'use client'` at the top of every page | Everything ships to the browser | Client boundaries at the leaves |
| Importing server code into a client component | Secrets or DB code in the bundle | `import 'server-only'` in server modules |
| Passing functions (other than Server Functions) or class instances to client components | Serialisation error | Plain data only |
| Not awaiting `params` / `searchParams` | Errors in Next.js 16 | `const { id } = await params` |
| Reading request data outside Suspense | Build error: "Uncached data was accessed outside of Suspense" | Wrap that part in `<Suspense>` |
| No validation or auth checks in Server Functions | Anyone can call them with anything | Validate and authorise inside each one |
| Caching per-user data with `'use cache'` | One user's data shown to another | Don't cache it, or use `'use cache: private'` |
| Expecting `notFound()` to give a 404 status on a streamed page | 200 + `noindex` | Check in the Proxy, or before anything streams |
| Using tutorials for `getServerSideProps` / the `pages/` router | A different, older model | The App Router |

## 17. Terms Explained

| Term | Meaning |
|---|---|
| CSR / SSR / SSG | Rendering in the browser / on the server per request / at build time |
| Hydration | React attaching event handlers to server-rendered HTML in the browser |
| Server Component | A component that runs only on the server and sends no code to the browser |
| Client Component | A component marked `'use client'`; also runs in the browser |
| RSC payload | The serialised result of Server Components sent to the browser |
| App Router | Next.js routing based on the `app/` folder |
| Layout | UI that wraps pages and persists across navigation |
| Dynamic segment | A `[param]` folder in a route |
| Streaming | Sending HTML in pieces as parts become ready |
| Partial prerendering | Static shell built ahead of time, dynamic parts streamed |
| `'use cache'` | Directive that caches a function's result |
| Cache tag | A label for expiring cached entries on demand |
| Server Function / Server Action | A server function the browser can call; Next.js sends it as a POST |
| Route handler | A `route.js` HTTP endpoint |
| Proxy (Middleware) | Code that runs before matching requests |
| `server-only` | Package that fails the build if a module is imported on the client |

## 18. Weekly Build - Next Stays

1. Create the project and the data layer. Build the home page with search in the URL.
2. Build the stay page with streamed reviews. Use `curl -N` (or the browser's network panel) to watch the reviews arrive later in the same response.
3. Add `'use cache'` to the stay list and stay lookups, with tags. Measure the first and second request.
4. Add the like button (Server Function + `useOptimistic`) and the review form (`useActionState`).
5. Add metadata, `generateStaticParams`, `not-found.jsx`, `error.jsx`, and the Proxy. Check the status codes with `curl -o /dev/null -w '%{http_code}'`.
6. Add an `opengraph-image` or a `description` to each stay's metadata, and a `sitemap.js` listing all stays.
7. Protect the review action: read a session cookie with `cookies()` from `next/headers` and reject anonymous reviews.

**Checklist:**
- [ ] The build shows `◐` for pages with streamed parts
- [ ] No file under `lib/` can be imported by a client component
- [ ] Every Server Function validates its input
- [ ] Unknown stays return a real 404

## 19. Interview Questions

1. **What are React Server Components?** Components that run only on the server, can await data directly, and send their rendered result, not their code, to the browser.
2. **Server vs Client Components?** Server: async, data access, no hooks or events, no bundle cost. Client: hooks, events, browser APIs, shipped to the browser.
3. **What does `'use client'` mean?** It marks a boundary: that module and its imports become part of the client bundle.
4. **What is streaming?** Sending the page in chunks: the shell first, then each Suspense section as its data arrives.
5. **What is partial prerendering?** Prerendering a static shell at build time and streaming the dynamic parts per request.
6. **How does caching work in Next.js 16?** Nothing is cached by default; `'use cache'` caches a function's result, `cacheLife` sets its lifetime, and tags allow on-demand expiry.
7. **What are Server Functions, and what's the security concern?** Server-side functions callable from the client via POST. They're public endpoints, so they must validate input and check authorisation.
8. **How do you expire cached data after a write?** `updateTag` (read-your-own-writes) or `revalidateTag` in the Server Function.
9. **Why might `notFound()` return status 200?** On a streamed response the status has already been sent; Next.js adds `noindex`. A Proxy check can return a real 404.
10. **When choose an SPA over Next.js?** For apps behind a login with a separate API and static hosting, where SEO and first-load HTML don't matter.

## 20. Cheat Sheet

```text
NEW APP       npx create-next-app@latest          next.config: { cacheComponents: true }
ROUTES        app/page.jsx  app/x/page.jsx  app/x/[id]/page.jsx  layout loading error not-found  route.js
SERVER        export default async function Page({ params, searchParams }) { const { id } = await params; ... }
CLIENT        'use client' at the top; hooks + events; keep it small
STREAM        <Suspense fallback={...}><SlowServerComponent /></Suspense>    loading.jsx = route fallback
CACHE         async function get() { 'use cache'; cacheLife('minutes'); cacheTag('x'); ... }
ACTIONS       'use server' file; validate + authorise; updateTag('x') / revalidateTag('x', 'max') / refresh()
FORM          const [state, action, pending] = useActionState(serverFn.bind(null, id), init)
META          export async function generateMetadata({ params }) { return { title } }
STATIC        export function generateStaticParams() { return [{ id: '1' }] }
404           notFound()  (streamed page: 200 + noindex)   real 404: check in proxy.js
GUARD         import 'server-only' in server modules
BUILD         ○ static  ◐ partial prerender  ƒ dynamic
```
