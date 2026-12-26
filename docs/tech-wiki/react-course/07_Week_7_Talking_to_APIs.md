---
mdx:
  format: md
---

# Week 7 - Talking to APIs

> **Goal of this week:** load and save real data. Run a small API, call it with `fetch` and with Axios, handle loading, error and empty states, see why fetching in `useEffect` is tricky, and then use TanStack Query (React Query) for caching, retries and mutations.
>
> **Prerequisites:** [Week 1](01_Week_1_JavaScript_for_React.md) (promises), [Week 5](05_Week_5_Hooks_in_Depth.md) (effects), [Week 6](06_Week_6_React_Router.md) (routes).
>
> Previous: [Week 6 - React Router](06_Week_6_React_Router.md) · Next: [Week 8 - Testing and Capstone](08_Week_8_Testing_and_Capstone.md)

## Table of Contents
1. [REST APIs in Two Minutes](#1-rest-apis-in-two-minutes)
2. [A Mock API to Work Against](#2-a-mock-api-to-work-against)
3. [The Vite Proxy](#3-the-vite-proxy)
4. [fetch](#4-fetch)
5. [Axios](#5-axios)
6. [Fetching in useEffect, and Why It's Hard](#6-fetching-in-useeffect-and-why-its-hard)
7. [Server State vs Client State](#7-server-state-vs-client-state)
8. [TanStack Query: useQuery](#8-tanstack-query-usequery)
9. [Query Keys and Caching](#9-query-keys-and-caching)
10. [Mutations: Saving Data](#10-mutations-saving-data)
11. [The Finished Search Page](#11-the-finished-search-page)
12. [Several Queries at Once](#12-several-queries-at-once)
13. [Trying It Live](#13-trying-it-live)
14. [Common Mistakes](#14-common-mistakes)
15. [Terms Explained](#15-terms-explained)
16. [Weekly Build - Live Data](#16-weekly-build---live-data)
17. [Interview Questions](#17-interview-questions)
18. [Cheat Sheet](#18-cheat-sheet)

---

## 1. REST APIs in Two Minutes

A REST API exposes **resources** at URLs and uses HTTP methods on them. The app's API:

| Request | Meaning | Response |
|---|---|---|
| `GET /api/stays?city=goa&maxPrice=2000&guests=2` | Search stays | `200` + JSON array |
| `GET /api/stays/3` | One stay | `200` + JSON object, or `404` |
| `POST /api/bookings` with a JSON body | Create a booking | `201` + the booking, or `400` + `{ message }` |

Status codes say what happened: `2xx` success, `4xx` the client's fault (bad input, not found, not allowed), `5xx` the server's fault. (The Spring Boot course builds real APIs like this; see its [week 3](../spring-boot-course/03_Week_3_Spring_MVC_and_REST_APIs.md).)

## 2. A Mock API to Work Against

**What is it?** A tiny server with no dependencies, using only Node's `http` module. It uses the same data and rules as week 2's `server/data.js`, and waits 300 ms before every response so you can see loading states.

```js
// A tiny API for local development. No dependencies: just Node's http module.
// Run it with `npm run api`; Vite forwards /api requests here (see vite.config.js).
import { createServer } from 'node:http';
import { stays, searchStays, checkBooking } from './data.js';

const PORT = Number(process.env.API_PORT ?? 4000);
const DELAY_MS = Number(process.env.API_DELAY_MS ?? 300); // makes loading states visible
let nextBookingId = 1;

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  try {
    return JSON.parse(raw || '{}');
  } catch {
    return null;
  }
}

const server = createServer(async (req, res) => {
  await new Promise((r) => setTimeout(r, DELAY_MS));
  const url = new URL(req.url, `http://localhost:${PORT}`);

  if (req.method === 'GET' && url.pathname === '/api/stays') {
    const num = (k) => (url.searchParams.has(k) ? Number(url.searchParams.get(k)) : undefined);
    return send(res, 200, searchStays({ city: url.searchParams.get('city') ?? '', maxPrice: num('maxPrice'), guests: num('guests') }));
  }

  const match = url.pathname.match(/^\/api\/stays\/(\d+)$/);
  if (req.method === 'GET' && match) {
    const stay = stays.find((s) => s.id === Number(match[1]));
    return stay ? send(res, 200, stay) : send(res, 404, { message: 'Stay not found' });
  }

  if (req.method === 'POST' && url.pathname === '/api/bookings') {
    const body = await readJson(req);
    if (!body) return send(res, 400, { message: 'Body must be JSON' });
    const problems = checkBooking(body);
    if (problems.length) return send(res, 400, { message: problems.join('; ') });
    return send(res, 201, { id: nextBookingId++, ...body });
  }

  send(res, 404, { message: 'Not found' });
});

server.listen(PORT, () => console.log(`Mock API on http://localhost:${PORT}`));
```

Run it in a second terminal:

```bash
npm run api          # Mock API on http://localhost:4000
npm run dev          # the React app, in another terminal
```

## 3. The Vite Proxy

The app runs on port 5173 and the API on 4000. Calling another port from the browser is a **cross-origin** request, which the server would have to allow with CORS headers.

The `proxy` in `vite.config.js` (week 2) avoids that during development: the browser calls `/api/stays` on Vite's own port, and Vite forwards it to `http://localhost:4000/api/stays`. The code just uses relative URLs like `/api/stays`, and in production the API is served from the same domain or configured with an environment variable.

```mermaid
flowchart LR
    B["Browser<br/>localhost:5173"] -->|"/api/stays"| V["Vite dev server<br/>:5173"]
    V -->|"proxy"| A["Mock API<br/>:4000"]
    V -->|"/src/*.jsx, assets"| B
```

## 4. fetch

**What is it?** The browser's built-in function for HTTP requests. It returns a promise of a `Response`.

The project's helper:

```js
import axios from 'axios';

// Two ways to call the same API. Reads use fetch, writes use axios, so you can compare them.

export async function getJson(path) {
  const res = await fetch(path);
  if (!res.ok) {
    // fetch only rejects on network failure; HTTP errors must be checked by hand.
    const body = await res.json().catch(() => ({}));
    throw new Error(body.message ?? `Request failed with ${res.status}`);
  }
  return res.json();
}

// axios rejects on any non-2xx status and parses JSON for you.
export const http = axios.create({ baseURL: '/api', timeout: 5000 });

http.interceptors.response.use(
  (response) => response,
  (error) => Promise.reject(new Error(error.response?.data?.message ?? error.message)),
);
```

The important part of `getJson`: **`fetch` only rejects on network failure.** A `404` or `500` still *resolves*, so you must check `res.ok` (status 200-299) yourself and throw. Then `res.json()` parses the body, which is another promise.

To send data:

```js
await fetch('/api/bookings', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(booking),
});
```

## 5. Axios

**What is it?** A popular HTTP library. Compared with `fetch`, it:
- rejects on any non-2xx status, so no `res.ok` check;
- converts JSON both ways automatically;
- has **instances** with a `baseURL`, a `timeout` and shared headers;
- has **interceptors**: functions that run on every request or response, for adding auth tokens or turning errors into a standard shape.

The same `client.js` above makes an instance and an interceptor that turns the server's `{ message }` into a normal `Error`, so every caller sees the same kind of error, whether it used fetch or Axios. The project uses fetch for reads and Axios for writes only so you can compare them; a real project usually picks one.

## 6. Fetching in useEffect, and Why It's Hard

The "by hand" way looks simple:

```jsx
function StayDetails({ id }) {
  const [stay, setStay] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    setStay(null);
    setError(null);
    fetch(`/api/stays/${id}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then(setStay)
      .catch((err) => {
        if (err.name !== 'AbortError') setError(err);
      });
    return () => controller.abort(); // the id changed or the component left: ignore the old request
  }, [id]);

  if (error) return <p role="alert">{error.message}</p>;
  if (!stay) return <p>Loading...</p>;
  return <h1>{stay.title}</h1>;
}
```

It works, but look at what you had to handle yourself, and what's still missing:

| Problem | Handled above? |
|---|---|
| Loading and error states | Yes, by hand |
| **Race conditions**: a slow response for id 3 arriving after the one for id 4 | Yes, with `AbortController` in the cleanup |
| StrictMode's double effect sending two requests | Partly: the first is aborted |
| Caching: going back to a page shows a spinner again | No |
| Two components needing the same data: two requests | No |
| Refetching stale data when the tab regains focus | No |
| Retries on a flaky network | No |
| Refreshing the list after a POST | No |

This is why most apps use a data-fetching library.

## 7. Server State vs Client State

| | Client state | Server state |
|---|---|---|
| Examples | Is the menu open? What's typed in the filter? | The list of stays, a booking |
| Owned by | Your app | The server; you hold a **copy** |
| Can be out of date? | No | Yes: others can change it |
| Tools | `useState`, context, Zustand/Redux | **TanStack Query**, SWR, RTK Query |

TanStack Query (previously called React Query) manages server state: it fetches, caches, deduplicates, refetches and retries, and tells you the status.

## 8. TanStack Query: useQuery

```bash
npm install @tanstack/react-query
```

Create one `QueryClient` and provide it at the top of the app (week 6's `App.jsx`). Its defaults:

```js
const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
});
```

Then wrap each request in a small hook. The project's API hooks:

```js
import { useMutation, useQuery } from '@tanstack/react-query';
import { getJson, http } from './client.js';

export function staysUrl({ city, maxPrice, guests }) {
  const params = new URLSearchParams();
  if (city) params.set('city', city);
  if (maxPrice) params.set('maxPrice', String(maxPrice));
  if (guests) params.set('guests', String(guests));
  const qs = params.toString();
  return qs ? `/api/stays?${qs}` : '/api/stays';
}

// The query key holds every input of the request, so a new filter means a new cache entry.
export function useStays(filters) {
  return useQuery({
    queryKey: ['stays', filters],
    queryFn: () => getJson(staysUrl(filters)),
    placeholderData: (previous) => previous, // keep old results on screen while new ones load
  });
}

export function useStay(id) {
  return useQuery({
    queryKey: ['stay', id],
    queryFn: () => getJson(`/api/stays/${id}`),
  });
}

export function useCreateBooking() {
  return useMutation({
    mutationFn: (booking) => http.post('/bookings', booking).then((r) => r.data),
  });
}
```

`useQuery({ queryKey, queryFn })` returns an object. The fields you'll use most:

| Field | Meaning |
|---|---|
| `data` | The result (or `undefined` before the first success) |
| `isPending` | No data yet (first load) |
| `isFetching` | A request is in flight, including background refetches |
| `isError` / `error` | The last attempt failed (after retries) |
| `isSuccess` | `data` is available |
| `refetch()` | Fetch again now |

`StayPage` (week 6) is now three lines of data handling: `const { data: stay, isPending, isError, error } = useStay(stayId)`.

## 9. Query Keys and Caching

**The query key is the cache key.** `['stay', '3']` and `['stay', '4']` are different entries. Put **every input** of the request in the key: `['stays', { city, maxPrice, guests }]`. When a filter changes, the key changes and a new request is made automatically. There's no dependency array to forget.

```mermaid
stateDiagram-v2
    [*] --> Fetching: first use of a key
    Fetching --> Fresh: success
    Fresh --> Stale: after staleTime (30 s here)
    Stale --> Fetching: component mounts, window refocus, or refetch()
    Stale --> Removed: unused for gcTime (5 min default)
    Fresh --> Removed: unused for gcTime
```

- **Fresh** data is served from the cache with no request.
- **Stale** data is still shown instantly, and refetched in the background ("stale-while-revalidate").
- **`placeholderData: (previous) => previous`** keeps the old list on screen while a new filter loads, instead of flashing an empty state. `isFetching` is `true` meanwhile, which the page uses to show "(updating)".
- Two components using the same key share **one** request and one cache entry.
- **Retries:** failed queries retry (once here, three times by default) before `isError`.

## 10. Mutations: Saving Data

`useMutation` is for requests that **change** data (POST, PUT, DELETE). Unlike queries, mutations don't run on their own: you call `mutate(variables)` or `await mutateAsync(variables)`.

`useCreateBooking` (above) is used by week 4's `BookingForm`:

```jsx
const booking = useCreateBooking();
await booking.mutateAsync({ ...values, stayId: stay.id }).catch(() => {});
// then: booking.isPending, booking.isSuccess, booking.data, booking.isError, booking.error, booking.reset()
```

After a mutation changes something that a query shows, tell the cache it's out of date so it refetches:

```js
const queryClient = useQueryClient();
useMutation({
  mutationFn: saveReview,
  onSuccess: () => queryClient.invalidateQueries({ queryKey: ['stay', id] }),
});
```

`invalidateQueries({ queryKey: ['stays'] })` matches every key that **starts with** `['stays']`, so all filtered lists refetch.

## 11. The Finished Search Page

Everything from weeks 3 to 7 together: controlled filters, a debounced city, filters in the URL, a keyboard shortcut, derived sorting, and server data with loading, error, empty and updating states:

```jsx
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useStays } from '../api/stays.js';
import SearchFilters from '../components/SearchFilters.jsx';
import StayCard from '../components/StayCard.jsx';
import { useDebouncedValue } from '../hooks/useDebouncedValue.js';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { useFavorites } from '../hooks/useFavorites.jsx';

const toNumber = (v) => (v ? Number(v) : undefined);

export default function HomePage() {
  useDocumentTitle('Search stays');
  // Filters live in the URL (?city=goa&maxPrice=2000), so a search can be bookmarked or shared.
  const [params, setParams] = useSearchParams();
  const [filters, setFilters] = useState(() => ({
    city: params.get('city') ?? '',
    maxPrice: toNumber(params.get('maxPrice')),
    guests: toNumber(params.get('guests')),
  }));
  const [sort, setSort] = useState('rating');
  const { isFavorite, toggle } = useFavorites();
  const searchInput = useRef(null);

  // Typing "goa" should send one request, not three.
  const debouncedCity = useDebouncedValue(filters.city, 300);
  const query = useMemo(() => ({ ...filters, city: debouncedCity }), [filters, debouncedCity]);
  const { data: stays = [], isPending, isError, error, isFetching } = useStays(query);

  useEffect(() => {
    const next = new URLSearchParams();
    Object.entries(query).forEach(([k, v]) => v && next.set(k, String(v)));
    setParams(next, { replace: true });
  }, [query, setParams]);

  // Press "/" anywhere to jump to the search box.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === '/' && document.activeElement !== searchInput.current) {
        e.preventDefault();
        searchInput.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Sorting is derived from data we already have: compute it, don't store it in state.
  const sorted = useMemo(
    () => [...stays].sort((a, b) => (sort === 'price' ? a.pricePerNight - b.pricePerNight : b.rating - a.rating)),
    [stays, sort],
  );

  return (
    <section className="flex flex-col gap-4">
      <SearchFilters ref={searchInput} filters={filters} onChange={setFilters} />
      <div className="flex items-center gap-3 text-sm">
        <span aria-live="polite">
          {isPending ? 'Loading stays...' : `${sorted.length} ${sorted.length === 1 ? 'stay' : 'stays'} found`}
          {isFetching && !isPending ? ' (updating)' : ''}
        </span>
        <label className="ml-auto">
          Sort by{' '}
          <select value={sort} onChange={(e) => setSort(e.target.value)} className="rounded border px-1">
            <option value="rating">Best rated</option>
            <option value="price">Lowest price</option>
          </select>
        </label>
      </div>
      {isError && <p role="alert">Could not load stays: {error.message}</p>}
      {!isPending && !isError && sorted.length === 0 && <p>No stays match these filters.</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {sorted.map((stay) => (
          <StayCard key={stay.id} stay={stay} isFavorite={isFavorite(stay.id)} onToggleFavorite={toggle} />
        ))}
      </div>
    </section>
  );
}
```

## 12. Several Queries at Once

The favourites page loads each saved stay. `useQueries` runs a list of queries in parallel. Because the keys are the same as `StayPage`'s, a stay you opened before appears instantly from the cache:

```jsx
import { useQueries } from '@tanstack/react-query';
import { Link } from 'react-router';
import { getJson } from '../api/client.js';
import StayCard from '../components/StayCard.jsx';
import { useFavorites } from '../hooks/useFavorites.jsx';

export default function FavoritesPage() {
  const { ids, toggle } = useFavorites();
  // One query per saved stay; each is cached under the same key StayPage uses.
  const results = useQueries({
    queries: ids.map((id) => ({ queryKey: ['stay', String(id)], queryFn: () => getJson(`/api/stays/${id}`) })),
  });

  if (ids.length === 0) {
    return (
      <p>
        No favourites yet. <Link to="/" className="underline">Find a stay</Link> and press Save.
      </p>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {results.map((r, i) =>
        r.data ? (
          <StayCard key={ids[i]} stay={r.data} isFavorite onToggleFavorite={toggle} />
        ) : (
          <p key={ids[i]}>{r.isError ? 'Could not load this stay.' : 'Loading...'}</p>
        ),
      )}
    </div>
  );
}
```

## 13. Trying It Live

With `npm run api` and `npm run dev` running, the proxy forwards requests to the mock API (port 5174 was used here; yours is probably 5173):

```bash
curl -s 'localhost:5174/api/stays?city=goa'
```
```json
[{"id":4,"title":"Beach Hut","city":"Goa","pricePerNight":1800,"rating":4.2,"maxGuests":3,"amenities":["wifi","beach access"]},{"id":5,"title":"Sea Breeze Villa","city":"Goa","pricePerNight":7500,"rating":4.7,"maxGuests":8,"amenities":["wifi","pool","kitchen","ac"]}]
```

```bash
curl -s localhost:5174/api/stays/99
```
```json
{"message":"Stay not found"}
```

A booking that breaks every rule. The server rejects it even though the browser form would never send it:

```bash
curl -s -X POST localhost:5174/api/bookings -H 'content-type: application/json' \
  -d '{"stayId":2,"name":"A","email":"x","checkIn":"2099-01-02","checkOut":"2099-01-01","guests":5}'
```
```json
{"message":"Name is required; A valid email is required; Check-out must be after check-in; This stay takes 1 to 2 guests"}
```

A valid one:

```bash
curl -s -X POST localhost:5174/api/bookings -H 'content-type: application/json' \
  -d '{"stayId":2,"name":"Asha","email":"a@b.co","checkIn":"2099-01-01","checkOut":"2099-01-03","guests":2}'
```
```json
{"id":1,"stayId":2,"name":"Asha","email":"a@b.co","checkIn":"2099-01-01","checkOut":"2099-01-03","guests":2}
```

Install the **TanStack Query Devtools** (`@tanstack/react-query-devtools`) to watch keys move between fresh, stale and fetching in the browser.

## 14. Common Mistakes

| Mistake | What happens | Fix |
|---|---|---|
| Not checking `res.ok` with fetch | A 404's error JSON is treated as data | `if (!res.ok) throw ...` |
| Fetching in `useEffect` with no cleanup | Old responses overwrite new ones | `AbortController`, or TanStack Query |
| Leaving an input out of the query key | Changing a filter shows the old cached result | Every input goes in the key |
| Creating `new QueryClient()` inside a component | The cache resets on each render | Create it once, outside |
| Copying query data into `useState` | Two sources of truth, no refetch updates | Use `data` directly; derive from it |
| Forgetting to invalidate after a mutation | The list doesn't show the new item | `invalidateQueries` in `onSuccess` |
| Hard-coding `http://localhost:4000` in components | Breaks in production; needs CORS | Relative `/api` URLs + proxy, or an env variable |
| Only showing a spinner | No error or empty states | Handle pending, error, empty and success |
| Calling `mutate` during render | A request on every render | Call it in a handler |

## 15. Terms Explained

| Term | Meaning |
|---|---|
| REST API | Resources at URLs, used through HTTP methods |
| Status code | Number saying how the request went (2xx, 4xx, 5xx) |
| Mock API | A fake server for development and testing |
| Proxy | A server that forwards requests to another server |
| CORS | Browser rule: pages may only read responses from other origins that allow it |
| `fetch` | Built-in browser HTTP function |
| Axios | HTTP library with instances, interceptors and automatic JSON |
| Interceptor | A function that runs on every request or response |
| Race condition | Results depend on which async operation finishes first |
| `AbortController` | Cancels a fetch |
| Server state | Data owned by the server that the app caches |
| Query | A cached read, identified by a query key |
| Query key | An array that identifies cached data and its inputs |
| `staleTime` | How long data counts as fresh (no refetch) |
| `gcTime` | How long unused data stays in the cache |
| Mutation | A request that changes data on the server |
| Invalidation | Marking cached queries as stale so they refetch |

## 16. Weekly Build - Live Data

1. Add the mock API and the proxy. Run both and check the endpoints with `curl`.
2. Replace the local data in the search page, the stay page and the favourites page with `useStays`, `useStay` and `useQueries`.
3. Show all four states (pending, error, empty, success). Test the error state by stopping the API.
4. Use `useCreateBooking` in the booking form, and show the server's message when it says no.
5. Add `GET /api/stays/:id/reviews` and `POST /api/stays/:id/reviews` to the mock API. Show reviews on the stay page, add a review form, and invalidate the reviews query after posting.
6. Set `API_DELAY_MS=2000`, change filters quickly, and check that the screen always ends on the latest filter's results.

**Checklist:**
- [ ] No `fetch` inside `useEffect` left in the app
- [ ] Every query key includes all its inputs
- [ ] Going back to a page you visited shows data instantly
- [ ] After posting a review it appears without a reload
- [ ] The mock API rejects bad input even when sent with `curl`

## 17. Interview Questions

1. **Does `fetch` reject on a 404?** No. It only rejects on network errors; check `res.ok`.
2. **Why use Axios over fetch?** Automatic JSON, rejection on non-2xx, instances, interceptors and timeouts. Fetch needs no dependency.
3. **What is a race condition when fetching in an effect?** An older, slower response arriving after a newer one and overwriting it. Fix it with an abort or ignore flag in the cleanup.
4. **What's the difference between server state and client state?** Server state is a cached copy of data owned elsewhere that can go stale; client state is owned by the UI.
5. **What does TanStack Query give you?** Caching, request deduplication, background refetching, retries, status flags and mutation helpers.
6. **What is a query key?** The identifier for cached data. It must include every variable the request depends on.
7. **`isPending` vs `isFetching`?** `isPending`: no data yet. `isFetching`: any request in flight, including background refetches.
8. **What is `staleTime`?** How long fetched data counts as fresh, during which no refetch happens.
9. **How do you update the UI after a POST?** Invalidate the affected queries (or update the cache directly) in the mutation's `onSuccess`.
10. **What does a dev proxy solve?** It avoids cross-origin requests in development by serving the API under the app's own origin.

## 18. Cheat Sheet

```text
FETCH       const r = await fetch(url); if (!r.ok) throw new Error(r.status); const d = await r.json()
POST        fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x) })
AXIOS       const http = axios.create({ baseURL: '/api', timeout: 5000 })  http.post('/x', body).then(r => r.data)
            http.interceptors.response.use(ok => ok, err => Promise.reject(...))
PROXY       vite.config.js  server: { proxy: { '/api': 'http://localhost:4000' } }
ABORT       const c = new AbortController(); fetch(url, { signal: c.signal }); return () => c.abort()
SETUP       const qc = new QueryClient(); <QueryClientProvider client={qc}>
QUERY       useQuery({ queryKey: ['stays', filters], queryFn, staleTime, placeholderData: prev => prev })
            { data, isPending, isFetching, isError, error, refetch }
MANY        useQueries({ queries: ids.map(id => ({ queryKey: ['stay', id], queryFn })) })
MUTATION    const m = useMutation({ mutationFn, onSuccess: () => qc.invalidateQueries({ queryKey: ['stays'] }) })
            m.mutate(vars)  await m.mutateAsync(vars)  m.isPending m.isSuccess m.error m.reset()
STATES      pending -> error -> empty -> success     (show all four)
```
