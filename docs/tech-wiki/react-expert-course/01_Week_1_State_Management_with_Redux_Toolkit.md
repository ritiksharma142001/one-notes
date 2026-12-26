---
mdx:
  format: md
---

# Week 1 - State Management With Redux Toolkit

> **Goal of this week:** learn when an app needs a global store, and use Redux Toolkit properly: the store, slices, Immer, selectors and memoised selectors, async thunks, entity adapters, and RTK Query for server data.
>
> **Prerequisites:** the [React 0 to 1 course](../react-course/00_React_Course_Index.md), especially context and `useReducer` (its week 5) and TanStack Query (its week 7).
>
> Previous: [Course index](00_React_Expert_Course_Index.md) · Next: [Week 2 - Zustand and Choosing a State Tool](02_Week_2_Zustand_and_Choosing_a_State_Tool.md)

## Table of Contents
1. [The Problem a Store Solves](#1-the-problem-a-store-solves)
2. [Redux in One Picture](#2-redux-in-one-picture)
3. [Setting Up the Store](#3-setting-up-the-store)
4. [Slices and Immer](#4-slices-and-immer)
5. [Reading State: useSelector and Selectors](#5-reading-state-useselector-and-selectors)
6. [Memoised Selectors With createSelector](#6-memoised-selectors-with-createselector)
7. [Async Logic: createAsyncThunk](#7-async-logic-createasyncthunk)
8. [Entity Adapters](#8-entity-adapters)
9. [RTK Query](#9-rtk-query)
10. [Using It in Components](#10-using-it-in-components)
11. [Testing Redux Code](#11-testing-redux-code)
12. [Common Mistakes](#12-common-mistakes)
13. [Terms Explained](#13-terms-explained)
14. [Weekly Build - Trips and Compare](#14-weekly-build---trips-and-compare)
15. [Interview Questions](#15-interview-questions)
16. [Cheat Sheet](#16-cheat-sheet)

---

## 1. The Problem a Store Solves

**What is it?** A **store** is one object outside the component tree that holds app-wide state. Any component can read from it or ask it to change.

**Why is it needed?** In the fundamentals course, state lived in components and context. That works until:
- many distant components read and change the **same** data (the trips list shows up in the header, the trips page, the booking dialog and the host dashboard);
- the change rules get complicated (booking adds a trip, cancelling removes one, signing out clears everything);
- you want to see **every** change, in order, to debug it.

Context re-renders every consumer whenever its value changes, and has no built-in way to trace changes. A store lets each component subscribe to just the piece it needs, and records every change as a plain object.

**When not to use one:** form inputs, open/closed menus and anything only one component uses should stay in local state. Server data is usually better in a data-fetching cache (TanStack Query or RTK Query, section 9).

## 2. Redux in One Picture

```mermaid
flowchart LR
    UI["Component"] -- "dispatch({ type: 'compare/toggleCompare', payload: 7 })" --> Store
    subgraph Store["Redux store"]
        R["Reducers<br/>(state, action) => newState"] --> S["State<br/>{ trips, compare, staysApi }"]
    end
    S -- "useSelector(selectCompareIds)" --> UI
    MW["Middleware<br/>(thunks, RTK Query)"] -.-> R
```

Three rules:
1. **One store** holds the state.
2. State changes only by **dispatching an action**: a plain object `{ type, payload }` that says *what happened*.
3. **Reducers** are pure functions `(state, action) => newState` that decide *how* state changes. This is week 5's `useReducer`, but for the whole app.

**Redux Toolkit (RTK)** is the official, modern way to write Redux. It removes the old boilerplate (action-type constants, hand-written action creators, `switch` statements, copying every level by hand). If you see `createStore` from `redux` in a tutorial, it's from before RTK.

```bash
npm install @reduxjs/toolkit react-redux
```

## 3. Setting Up the Store

```js
import { configureStore } from '@reduxjs/toolkit';
import compare from './compareSlice.js';
import { staysApi } from './staysApi.js';
import trips from './tripsSlice.js';

// A function, so every test can start from a fresh store.
export function makeStore(preloadedState) {
  return configureStore({
    reducer: { trips, compare, [staysApi.reducerPath]: staysApi.reducer },
    // The dev-only serializability check walks the state and each action. RTK Query's cache holds
    // plain JSON (2,000 stays here), so skip that part of the state, and only warn when the check
    // of a big action (the 2,000-stay response) takes over 128 ms instead of 32 ms.
    middleware: (getDefault) =>
      getDefault({ serializableCheck: { ignoredPaths: [staysApi.reducerPath], warnAfter: 128 } }).concat(staysApi.middleware),
    preloadedState,
  });
}
```

- `configureStore` combines the reducers, adds the thunk middleware, and turns on the Redux DevTools browser extension and development checks automatically.
- The store is made by a **function** so every test gets a fresh one.
- The serializability check warns if you put non-serialisable values (class instances, functions, promises) into state. Here it skips the RTK Query cache, which holds 2,000 stays of plain JSON, because checking all of them after every action was slow enough to trigger the check's own warning in the tests.

The app provides the store once, at the top:

```jsx
import { Provider } from 'react-redux';
import { RouterProvider, createBrowserRouter } from 'react-router';
import { AuthProvider } from './auth/AuthProvider.jsx';
import { routes } from './routes.jsx';
import { makeStore } from './store/index.js';

const store = makeStore();
const router = createBrowserRouter(routes);

export default function App() {
  return (
    <Provider store={store}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </Provider>
  );
}
```

## 4. Slices and Immer

**What is it?** A **slice** is one feature's state, its reducers and its action creators, made by `createSlice`.

The simplest slice in the project: which stays the user picked to compare (at most three):

```js
import { createSlice } from '@reduxjs/toolkit';

export const MAX_COMPARE = 3;

// Plain client state: which stays the user picked to compare.
const compareSlice = createSlice({
  name: 'compare',
  initialState: { ids: [] },
  reducers: {
    toggleCompare(state, action) {
      const id = action.payload;
      if (state.ids.includes(id)) state.ids = state.ids.filter((x) => x !== id);
      else if (state.ids.length < MAX_COMPARE) state.ids.push(id);
    },
    clearCompare(state) {
      state.ids = [];
    },
  },
});

export const { toggleCompare, clearCompare } = compareSlice.actions;
export const selectCompareIds = (state) => state.compare.ids;
export default compareSlice.reducer;
```

**How does it work?**
- `createSlice` generates an **action creator** for each reducer: `toggleCompare(7)` returns `{ type: 'compare/toggleCompare', payload: 7 }`.
- Inside reducers you can write `state.ids.push(id)`. That looks like mutation, but RTK uses **Immer**: you edit a *draft*, and Immer produces a new, immutable object with only the changed parts copied. You get week 1's immutable updates without writing the spreads.
- Either change the draft **or** return a new value, never both.
- Reducers must still be **pure**: no API calls, no random numbers, no `Date.now()`. Those go in thunks (section 7) or in `prepare` callbacks.

## 5. Reading State: useSelector and Selectors

```jsx
const compareIds = useSelector(selectCompareIds);      // subscribe to one piece
const dispatch = useDispatch();
dispatch(toggleCompare(stay.id));
```

**How does it work?** `useSelector(fn)` runs `fn(state)` after every action and re-renders the component only if the result changed (`===`). That is why it's cheaper than context: a component reading `compare.ids` doesn't re-render when `trips` changes.

A **selector** is any function `(state) => value`. Export them from the slice file, so components don't know the state's shape: `selectCompareIds = (state) => state.compare.ids`.

## 6. Memoised Selectors With createSelector

**The trap:** a selector that builds a new array, such as `state => state.trips.filter(...)`, returns a *different* array every time. `useSelector` sees a "change" after every action and re-renders forever-ish.

**The fix:** `createSelector(inputSelectors, resultFn)` caches the result and recomputes only when an input changes. The trips slice exports two:

```js
export const selectUpcomingTrips = createSelector(
  [selectAllTrips, (state, today) => today],
  (trips, today) => trips.filter((t) => t.checkOut >= today),
);
```

A test checks that two calls with the same state return the very same array (`toBe`), which is what keeps components from re-rendering.

## 7. Async Logic: createAsyncThunk

**What is it?** Reducers can't do async work. A **thunk** is a function you dispatch instead of an action; it can `await` requests and dispatch real actions along the way. `createAsyncThunk` writes the common pattern for you: it dispatches `pending`, then `fulfilled` (with the result) or `rejected` (with the error).

The full trips slice:

```js
import { createAsyncThunk, createEntityAdapter, createSelector, createSlice } from '@reduxjs/toolkit';
import { http } from '../api/http.js';
import { staysApi } from './staysApi.js';

// Thunks: async logic that dispatches pending/fulfilled/rejected actions for you.
export const fetchTrips = createAsyncThunk('trips/fetch', async () => (await http.get('/trips')).data);

export const bookTrip = createAsyncThunk('trips/book', async (booking, { dispatch, rejectWithValue }) => {
  try {
    const trip = (await http.post('/trips', booking)).data;
    dispatch(staysApi.util.invalidateTags(['HostStays'])); // a host's booking counts changed
    return trip;
  } catch (error) {
    return rejectWithValue(error.message); // becomes action.payload on the rejected action
  }
});

export const cancelTrip = createAsyncThunk('trips/cancel', async (id) => {
  await http.delete(`/trips/${id}`);
  return id;
});

// An entity adapter stores items as { ids: [], entities: { [id]: item } } with ready-made reducers.
const adapter = createEntityAdapter({ sortComparer: (a, b) => a.checkIn.localeCompare(b.checkIn) });

const tripsSlice = createSlice({
  name: 'trips',
  initialState: adapter.getInitialState({ status: 'idle', error: null }),
  reducers: {
    tripsCleared: (state) => {
      adapter.removeAll(state);
      state.status = 'idle';
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchTrips.pending, (state) => {
        state.status = 'loading'; // Immer lets you "mutate" a draft; Redux still gets a new object
        state.error = null;
      })
      .addCase(fetchTrips.fulfilled, (state, action) => {
        state.status = 'succeeded';
        adapter.setAll(state, action.payload);
      })
      .addCase(fetchTrips.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.error.message;
      })
      .addCase(bookTrip.fulfilled, adapter.addOne)
      .addCase(cancelTrip.fulfilled, adapter.removeOne);
  },
});

export const { tripsCleared } = tripsSlice.actions;
export default tripsSlice.reducer;

export const { selectAll: selectAllTrips, selectById: selectTripById } = adapter.getSelectors((state) => state.trips);

// Memoised selectors: recomputed only when their inputs change.
export const selectUpcomingTrips = createSelector(
  [selectAllTrips, (state, today) => today],
  (trips, today) => trips.filter((t) => t.checkOut >= today),
);
export const selectNightsBooked = createSelector([selectAllTrips], (trips) =>
  trips.reduce((sum, t) => sum + (new Date(t.checkOut) - new Date(t.checkIn)) / 86_400_000, 0),
);
```

**How does it work?**
- `fetchTrips()` dispatches `trips/fetch/pending`, calls the API, then `trips/fetch/fulfilled` with the trips as `payload`.
- `extraReducers` handles actions defined *outside* the slice, such as the thunks' lifecycle actions. `builder.addCase(...)` keeps it readable.
- `rejectWithValue(message)` puts your own error value in the rejected action's `payload`. Without it, you get a serialised `error` with a generic message.
- A component can `await dispatch(bookTrip(data)).unwrap()`: `unwrap()` returns the payload or **throws** the rejected value. Week 4's booking form relies on that.
- A thunk gets `{ dispatch, getState }`, so it can coordinate other parts of the store. `bookTrip` tells RTK Query that the host's booking counts are out of date.

## 8. Entity Adapters

**What is it?** `createEntityAdapter` stores a collection **normalised**, as `{ ids: [1, 2], entities: { 1: {...}, 2: {...} } }`, and gives you reducers (`addOne`, `setAll`, `removeOne`, `updateOne`, `upsertMany`, ...) and selectors (`selectAll`, `selectById`, `selectTotal`).

**Why is it needed?** Looking up, updating or removing one item by id is instant, with no `find` or `map` over arrays, and the same item never exists twice. `sortComparer` keeps `ids` sorted: here, trips by check-in date.

The adapter's reducers can be passed straight to `addCase`: `.addCase(bookTrip.fulfilled, adapter.addOne)`.

## 9. RTK Query

**What is it?** Redux Toolkit's data-fetching and caching layer, built on the store. It does what TanStack Query does (caching, deduplication, loading flags, invalidation), but the cache lives in Redux, so it shows up in the DevTools and thunks can talk to it.

```js
import { createApi } from '@reduxjs/toolkit/query/react';
import { http } from '../api/http.js';

// RTK Query: Redux Toolkit's data-fetching layer (like TanStack Query, but inside the Redux store).
// The base query reuses our Axios instance, so tokens and refreshes work here too.
const axiosBaseQuery = async ({ url, method = 'GET', data, params }) => {
  try {
    const result = await http({ url, method, data, params });
    return { data: result.data };
  } catch (error) {
    return { error: { status: error.status, message: error.message } };
  }
};

export const staysApi = createApi({
  reducerPath: 'staysApi',
  baseQuery: axiosBaseQuery,
  tagTypes: ['Stay', 'HostStays'],
  endpoints: (build) => ({
    searchStays: build.query({
      query: ({ q = '', maxPrice, page = 1, pageSize = 2000 } = {}) => ({
        url: '/stays',
        params: { q, page, pageSize, ...(maxPrice ? { maxPrice } : {}) },
      }),
    }),
    getStay: build.query({
      query: (id) => ({ url: `/stays/${id}` }),
      providesTags: (result, error, id) => [{ type: 'Stay', id }],
    }),
    getHostStays: build.query({
      query: () => ({ url: '/host/stays' }),
      providesTags: ['HostStays'],
    }),
  }),
});

export const { useSearchStaysQuery, useGetStayQuery, useGetHostStaysQuery } = staysApi;
```

| Piece | Meaning |
|---|---|
| `createApi` | Defines all endpoints of one API in one place |
| `baseQuery` | How to send a request. Here a small adapter around the app's Axios instance, so tokens and refreshes (week 3) also apply |
| `build.query` | A read; generates a hook `useXxxQuery(arg)` |
| `build.mutation` | A write; generates `useXxxMutation()` |
| `providesTags` / `invalidatesTags` | Cache labels: invalidating a tag refetches every query that provides it |
| `staysApi.util.invalidateTags([...])` | Invalidate from anywhere, such as a thunk |

The hooks return `{ data, isLoading, isFetching, error, refetch }`: the same ideas as TanStack Query's `useQuery`.

**TanStack Query or RTK Query?** If the app already uses Redux, RTK Query avoids a second cache library and lets thunks and the cache cooperate. If it doesn't, TanStack Query is lighter and has more features. Both are good choices; don't use both in one app.

## 10. Using It in Components

The trips page is a **container**: it knows about Redux and loading states, and passes plain data to a presentational list (week 6 covers this pattern):

```jsx
import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { today } from '../lib/money.js';
import { cancelTrip, fetchTrips, selectNightsBooked, selectUpcomingTrips } from '../store/tripsSlice.js';
import TripList from './TripList.jsx';

// Container component: knows about Redux, loading and errors; hands plain data to TripList.
export default function TripsPage() {
  const dispatch = useDispatch();
  const status = useSelector((s) => s.trips.status);
  const error = useSelector((s) => s.trips.error);
  const trips = useSelector((s) => selectUpcomingTrips(s, today()));
  const nightsBooked = useSelector(selectNightsBooked);
  const [cancellingId, setCancellingId] = useState(null);

  useEffect(() => {
    if (status === 'idle') dispatch(fetchTrips());
  }, [status, dispatch]);

  async function handleCancel(id) {
    setCancellingId(id);
    await dispatch(cancelTrip(id));
    setCancellingId(null);
  }

  if (status === 'loading' || status === 'idle') return <p>Loading trips...</p>;
  if (status === 'failed') return <p role="alert">{error}</p>;
  return (
    <section className="flex flex-col gap-3">
      <h1 className="text-2xl font-bold">Your trips</h1>
      <p>{nightsBooked} nights booked in total.</p>
      <TripList trips={trips} onCancel={handleCancel} cancellingId={cancellingId} />
    </section>
  );
}
```

- The effect fetches only while the status is `'idle'`, so going back to the page doesn't refetch, and signing out (which dispatches `tripsCleared`) makes the next visit fetch again.
- `useSelector((s) => selectUpcomingTrips(s, today()))` passes an extra argument to a memoised selector.

## 11. Testing Redux Code

Test the store the way the app uses it: create a real store, dispatch, and check the state through selectors. Thunks hit the mock API through MSW (week 3 explains the setup):

```js
import axios from 'axios';
import { describe, expect, it } from 'vitest';
import { setAccessToken } from '../api/http.js';
import { MAX_COMPARE, clearCompare, selectCompareIds, toggleCompare } from './compareSlice.js';
import { makeStore } from './index.js';
import { bookTrip, cancelTrip, fetchTrips, selectAllTrips, selectNightsBooked, selectUpcomingTrips } from './tripsSlice.js';

async function signIn() {
  const { data } = await axios.post('/api/auth/login', { email: 'guest@staybook.test', password: 'guest-pass-1' });
  setAccessToken(data.accessToken);
}

describe('compare slice', () => {
  it('toggles ids and stops at the maximum', () => {
    const store = makeStore();
    [5, 6, 7, 8].forEach((id) => store.dispatch(toggleCompare(id)));
    expect(selectCompareIds(store.getState())).toEqual([5, 6, 7]);
    expect(MAX_COMPARE).toBe(3);
    store.dispatch(toggleCompare(6));
    expect(selectCompareIds(store.getState())).toEqual([5, 7]);
    store.dispatch(clearCompare());
    expect(selectCompareIds(store.getState())).toEqual([]);
  });
});

describe('trips slice with thunks', () => {
  it('fetches, books (sorted by date), cancels, and computes selectors', async () => {
    await signIn();
    const store = makeStore();
    await store.dispatch(fetchTrips());
    expect(store.getState().trips.status).toBe('succeeded');
    expect(selectAllTrips(store.getState())).toEqual([]);

    await store.dispatch(bookTrip({ stayId: 3, checkIn: '2099-08-10', checkOut: '2099-08-12', guests: 1 }));
    await store.dispatch(bookTrip({ stayId: 4, checkIn: '2099-07-01', checkOut: '2099-07-04', guests: 1 }));
    expect(selectAllTrips(store.getState()).map((t) => t.checkIn)).toEqual(['2099-07-01', '2099-08-10']);
    expect(selectNightsBooked(store.getState())).toBe(5);
    expect(selectUpcomingTrips(store.getState(), '2099-07-05').map((t) => t.stayId)).toEqual([3]);

    const firstId = selectAllTrips(store.getState())[0].id;
    await store.dispatch(cancelTrip(firstId));
    expect(selectAllTrips(store.getState())).toHaveLength(1);
  });

  it('puts the server message in the rejected action', async () => {
    await signIn();
    const store = makeStore();
    const action = await store.dispatch(bookTrip({ stayId: 3, checkIn: '2099-08-10', checkOut: '2099-08-09', guests: 1 }));
    expect(action.type).toBe('trips/book/rejected');
    expect(action.payload).toBe('Check-out must be after check-in');
  });

  it('memoised selectors return the same array when nothing changed', async () => {
    const store = makeStore();
    const a = selectUpcomingTrips(store.getState(), '2099-01-01');
    const b = selectUpcomingTrips(store.getState(), '2099-01-01');
    expect(a).toBe(b);
  });
});
```

Install the **Redux DevTools** browser extension and open its panel while using the app: every action is listed with its payload and the state after it, and you can step back through time.

## 12. Common Mistakes

| Mistake | What happens | Fix |
|---|---|---|
| Putting everything in Redux | Boilerplate for form fields and toggles | Local state for local things |
| Copying server data into a slice by hand | Stale data, no cache rules | RTK Query (or TanStack Query) |
| Selector returning a new array or object | Component re-renders after every action | `createSelector` |
| Mutating *and* returning in a reducer | Immer error | Do one or the other |
| Side effects in a reducer | Unpredictable state, broken time-travel | Thunks |
| Forgetting `unwrap()` and expecting a throw | The `await` resolves even on failure | `await dispatch(thunk()).unwrap()` |
| Not resetting state on sign-out | The next user sees the last user's trips | Dispatch a reset action; `resetApiState()` for RTK Query |
| Non-serialisable values in state (Date, Map, class instances) | Warnings; DevTools and persistence break | Store ISO strings, plain objects and arrays |
| Using the old `createStore` / `connect` patterns from old tutorials | Much more code | `configureStore`, `createSlice`, hooks |

## 13. Terms Explained

| Term | Meaning |
|---|---|
| Store | The single object holding app-wide state |
| Action | A plain object `{ type, payload }` describing something that happened |
| Action creator | A function that returns an action |
| Dispatch | Sending an action (or thunk) to the store |
| Reducer | Pure function `(state, action) => newState` |
| Slice | One feature's state + reducers + action creators (`createSlice`) |
| Immer | Library that turns "mutations" on a draft into an immutable update |
| Selector | Function `(state) => value` that reads from the store |
| Memoised selector | Selector that caches its result until its inputs change (`createSelector`) |
| Middleware | Code between dispatch and the reducers: thunks, logging, RTK Query |
| Thunk | A function dispatched instead of an action, for async logic |
| Normalised state | Items stored once by id: `{ ids, entities }` |
| Entity adapter | Helper that manages normalised collections |
| RTK Query | Redux Toolkit's data-fetching and caching layer |
| Tag | A label that links cached queries to the mutations that invalidate them |

## 14. Weekly Build - Trips and Compare

1. Create the store with the `compare` and `trips` slices, and wire up `Provider`.
2. Add "Compare" checkboxes to the stay list and a compare page with up to three stays side by side.
3. Build the trips page with `fetchTrips`, sorted by date, showing the total nights booked with a memoised selector.
4. Add `cancelTrip` with a "Cancelling..." state on the button being cancelled.
5. Add an `updateTrip` thunk (change the number of guests) and use `adapter.updateOne`.
6. Move the stays list to RTK Query with `searchStays`, and add a `getStay` query with a tag.
7. Open the Redux DevTools, book a trip, and find the three actions it caused.

**Checklist:**
- [ ] Components never read `state.something` directly: only exported selectors
- [ ] No selector returns a new object for the same state (test it with `toBe`)
- [ ] Signing out empties the trips and the RTK Query cache
- [ ] The slice tests use a real store, not mocked dispatches

## 15. Interview Questions

1. **What are Redux's three principles?** One store as the source of truth, state is read-only and changed only by dispatching actions, and changes are made by pure reducers.
2. **Why Redux Toolkit instead of plain Redux?** Less boilerplate, Immer for safe updates, good defaults (thunks, DevTools, checks), and RTK Query.
3. **How can RTK reducers "mutate" state?** Immer gives them a draft and produces an immutable result from the changes.
4. **Why does `useSelector` beat context for large state?** Each component subscribes to the slice of state it selects and re-renders only when that result changes.
5. **What is `createSelector` for?** Caching derived data so selectors return the same reference until their inputs change, avoiding re-renders and recomputation.
6. **How do you handle async work in Redux?** Thunks, usually via `createAsyncThunk`, which dispatches pending/fulfilled/rejected actions.
7. **What does `unwrap()` do?** Turns the dispatched thunk's result into a promise that resolves with the payload or throws the error.
8. **What is normalised state, and why use it?** Storing items once, keyed by id. Lookups and updates are fast and data isn't duplicated.
9. **RTK Query vs TanStack Query?** Same ideas. RTK Query lives in the Redux store and fits Redux apps; TanStack Query is independent and richer.
10. **What should not go in Redux?** Local UI state, form inputs, and non-serialisable values. Server data belongs in a query cache.

## 16. Cheat Sheet

```text
INSTALL     npm i @reduxjs/toolkit react-redux
STORE       configureStore({ reducer: { trips, compare, [api.reducerPath]: api.reducer },
              middleware: d => d().concat(api.middleware) })      <Provider store={store}>
SLICE       createSlice({ name, initialState, reducers: { add(state, action) { state.x.push(action.payload) } },
              extraReducers: b => b.addCase(thunk.fulfilled, (s, a) => {...}) })
            export const { add } = slice.actions; export default slice.reducer
READ        const x = useSelector(selectX)   const dispatch = useDispatch()
MEMO        createSelector([selA, (s, arg) => arg], (a, arg) => derived)
THUNK       createAsyncThunk('trips/book', async (arg, { dispatch, getState, rejectWithValue }) => ...)
            await dispatch(bookTrip(x)).unwrap()
ADAPTER     createEntityAdapter({ sortComparer })  adapter.getInitialState()  addOne setAll removeOne updateOne
            adapter.getSelectors(s => s.trips)  -> selectAll selectById
RTK QUERY   createApi({ reducerPath, baseQuery, tagTypes, endpoints: b => ({ x: b.query({ query, providesTags }) }) })
            const { data, isLoading, error } = useXQuery(arg)    api.util.invalidateTags([...])  resetApiState()
```
