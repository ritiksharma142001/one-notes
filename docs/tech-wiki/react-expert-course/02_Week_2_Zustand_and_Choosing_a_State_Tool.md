---
mdx:
  format: md
---

# Week 2 - Zustand and Choosing a State Tool

> **Goal of this week:** learn Zustand, a tiny store with no provider and no boilerplate, then build a clear rule for deciding where each piece of state belongs: local state, context, the URL, a query cache, Redux or Zustand.
>
> **Prerequisites:** [Week 1](01_Week_1_State_Management_with_Redux_Toolkit.md).
>
> Previous: [Week 1 - Redux Toolkit](01_Week_1_State_Management_with_Redux_Toolkit.md) · Next: [Week 3 - Authentication](03_Week_3_Authentication_JWT_and_Google_Sign_In.md)

## Table of Contents
1. [What Zustand Is](#1-what-zustand-is)
2. [Creating a Store](#2-creating-a-store)
3. [Selecting State](#3-selecting-state)
4. [Selecting Several Values: useShallow](#4-selecting-several-values-useshallow)
5. [Middleware: persist and devtools](#5-middleware-persist-and-devtools)
6. [Using the Store Outside React](#6-using-the-store-outside-react)
7. [Testing a Zustand Store](#7-testing-a-zustand-store)
8. [The Kinds of State](#8-the-kinds-of-state)
9. [Context vs Redux vs Zustand](#9-context-vs-redux-vs-zustand)
10. [A Decision Guide](#10-a-decision-guide)
11. [Common Mistakes](#11-common-mistakes)
12. [Terms Explained](#12-terms-explained)
13. [Weekly Build - Preferences and Recently Viewed](#13-weekly-build---preferences-and-recently-viewed)
14. [Interview Questions](#14-interview-questions)
15. [Cheat Sheet](#15-cheat-sheet)

---

## 1. What Zustand Is

**What is it?** Zustand ("state" in German) is a small state library: you create a store with a function, and it gives you a hook. No provider, no actions, no reducers, unless you want them.

**Why is it needed?** For global *client* state that's too shared for context but too simple to justify Redux: user preferences, a sidebar, a shopping basket, a multi-step wizard.

```bash
npm install zustand
```

**How does it work?** The store lives outside React. Components subscribe with a **selector**, and re-render only when the selected value changes, just like `useSelector` in Redux.

## 2. Creating a Store

StayBook keeps UI preferences in Zustand: the display currency, and the last five stays the user opened:

```js
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// Zustand: a tiny global store. No provider; components subscribe to the slices they select.
// `persist` saves it to localStorage, so preferences survive a reload.
export const useUiStore = create(
  persist(
    (set) => ({
      currency: 'INR',
      recentlyViewed: [], // [{ id, title }], newest first, at most 5
      setCurrency: (currency) => set({ currency }),
      addRecentlyViewed: (stay) =>
        set((state) => ({
          recentlyViewed: [{ id: stay.id, title: stay.title }, ...state.recentlyViewed.filter((s) => s.id !== stay.id)].slice(0, 5),
        })),
      clearRecentlyViewed: () => set({ recentlyViewed: [] }),
    }),
    { name: 'staybook-ui' },
  ),
);
```

**How does it work?**
- `create(fn)` calls `fn(set, get)` once and keeps the returned object as the state. Functions in it (the **actions**) live right next to the data.
- `set(partial)` **merges** the partial into the state (one level deep), so `set({ currency })` leaves `recentlyViewed` alone.
- `set((state) => partial)` computes the update from the current state, like an updater function in `useState`.
- `get()` reads the current state inside an action, when you need it without setting anything.
- State must still be updated **immutably**: `recentlyViewed` is rebuilt with spread, `filter` and `slice`, never pushed into.

## 3. Selecting State

```jsx
import { useUiStore } from '../ui/useUiStore.js';
import { formatMoney } from '../lib/money.js';

export default function Price({ amount }) {
  // Select only what you need: this component re-renders only when `currency` changes.
  const currency = useUiStore((s) => s.currency);
  return <span>{formatMoney(amount, currency)}</span>;
}
```

- `useUiStore((s) => s.currency)` subscribes to **one** value. Changing `recentlyViewed` doesn't re-render prices.
- Actions are values too: `const setCurrency = useUiStore((s) => s.setCurrency)`. They never change, so selecting them causes no re-renders.
- `useUiStore()` with no selector subscribes to *everything*: the component re-renders on every change. Avoid it.

The header switches the currency for the whole app (from `src/pages/Layout.jsx`):

```jsx
const currency = useUiStore((s) => s.currency);
const setCurrency = useUiStore((s) => s.setCurrency);
...
<select value={currency} onChange={(e) => setCurrency(e.target.value)}>
```

The search page test switches to USD and checks that the prices in the list change: no prop passing, no provider.

## 4. Selecting Several Values: useShallow

A selector that returns a **new object** breaks the "re-render only on change" rule, because `{...}` is new every time:

```jsx
// Re-renders on every store change, and in Zustand 5 can loop forever:
const { currency, recentlyViewed } = useUiStore((s) => ({ currency: s.currency, recentlyViewed: s.recentlyViewed }));
```

Either select each value separately (as the project does), or wrap the selector in `useShallow`, which compares the object's fields one by one:

```jsx
import { useShallow } from 'zustand/react/shallow';

const { currency, recentlyViewed } = useUiStore(
  useShallow((s) => ({ currency: s.currency, recentlyViewed: s.recentlyViewed })),
);
```

## 5. Middleware: persist and devtools

**`persist`** saves the store to `localStorage` (or any storage you give it) and loads it back on start. StayBook's preferences survive a reload. Options you'll use:

| Option | Use |
|---|---|
| `name` | The storage key (`'staybook-ui'`) |
| `partialize: (s) => ({ currency: s.currency })` | Save only some fields |
| `version` + `migrate` | Change the saved shape later without breaking old saved data |
| `storage: createJSONStorage(() => sessionStorage)` | Use another storage |

Never persist secrets such as access tokens: any script on the page can read `localStorage` (week 3).

**`devtools`** connects a store to the Redux DevTools extension, so you can watch Zustand changes too:

```js
import { devtools, persist } from 'zustand/middleware';
create(devtools(persist((set) => ({ ... }), { name: 'staybook-ui' })));
```

## 6. Using the Store Outside React

The hook is also an object with methods, which work anywhere: in event handlers, in Axios interceptors, in tests.

```js
useUiStore.getState().currency;                 // read without subscribing
useUiStore.getState().setCurrency('USD');       // call an action
useUiStore.setState({ recentlyViewed: [] });    // set directly (handy in tests)
const unsubscribe = useUiStore.subscribe((state, previous) => console.log(state.currency));
```

## 7. Testing a Zustand Store

Call actions through `getState()` and check the result. Because the store is a module-level singleton, the test setup resets it after each test (`useUiStore.setState({ currency: 'INR', recentlyViewed: [] })` in `src/test/setup.js`):

```js
import { expect, it } from 'vitest';
import { useUiStore } from './useUiStore.js';

it('keeps the 5 most recently viewed stays, newest first, without duplicates, and persists them', () => {
  const { addRecentlyViewed, setCurrency } = useUiStore.getState();
  for (let id = 1; id <= 7; id++) addRecentlyViewed({ id, title: `Stay ${id}` });
  addRecentlyViewed({ id: 4, title: 'Stay 4' });
  setCurrency('USD');
  expect(useUiStore.getState().recentlyViewed.map((s) => s.id)).toEqual([4, 7, 6, 5, 3]);
  const saved = JSON.parse(localStorage.getItem('staybook-ui'));
  expect(saved.state.currency).toBe('USD');
  expect(saved.state.recentlyViewed).toHaveLength(5);
});
```

The test also reads `localStorage` to prove `persist` saved the new values.

## 8. The Kinds of State

Most state confusion goes away once you sort state by **where it really comes from**:

| Kind | Examples | Best home |
|---|---|---|
| **Local UI state** | Input text, open/closed, hover, which tab | `useState` / `useReducer` in the component |
| **Form state** | Field values, errors, touched | A form library or a form action (week 4) |
| **URL state** | Search filters, page number, selected id | The URL: `useSearchParams`, route params |
| **Server state** | Stays, trips, the user profile | A query cache: TanStack Query or RTK Query |
| **Shared client state** | Theme, currency, basket, compare list | Context (if it rarely changes), Zustand or Redux |
| **Session state** | Who is signed in | Context (week 3) |

## 9. Context vs Redux vs Zustand

| | Context | Redux Toolkit | Zustand |
|---|---|---|---|
| Install | Built in | `@reduxjs/toolkit react-redux` | `zustand` |
| Provider needed | Yes | Yes (`<Provider>`) | No |
| Re-renders | Every consumer when the value changes | Only components whose selected value changed | Same as Redux |
| Structure | Whatever you write | Slices, actions, reducers: enforced | Free-form |
| Async | Your own code | Thunks, RTK Query | Plain `async` actions |
| DevTools / time travel | No | Yes, built in | Via middleware |
| Best for | Rarely-changing values: session, theme, dependency injection | Large apps, many developers, complex rules, a full audit trail of changes | Small to medium shared state with minimal code |

StayBook uses all three on purpose, so you can compare them: the session in context, trips and the compare list in Redux, and preferences in Zustand. A real app would usually pick Redux *or* Zustand for shared client state, not both.

## 10. A Decision Guide

```mermaid
flowchart TD
    A["New piece of state"] --> B{"Does it come<br/>from the server?"}
    B -- yes --> Q["Query cache<br/>(TanStack Query / RTK Query)"]
    B -- no --> C{"Should it survive a reload<br/>or be shareable as a link?"}
    C -- yes, as a link --> U["URL<br/>(search params, route params)"]
    C -- no --> D{"Used by more than<br/>one part of the tree?"}
    D -- no --> L["Local state<br/>(useState / useReducer)"]
    D -- yes --> E{"Changes often, or<br/>has complex rules?"}
    E -- no --> X["Context"]
    E -- yes --> Z["Zustand, or Redux Toolkit<br/>for big teams and strict structure"]
```

## 11. Common Mistakes

| Mistake | What happens | Fix |
|---|---|---|
| `useStore()` with no selector | Re-renders on every change | Select only what you need |
| Selector returning a new object | Extra renders, or an infinite loop in Zustand 5 | Select values separately, or `useShallow` |
| Mutating state in an action (`state.list.push`) | Subscribers aren't notified | Return a new array/object in `set` |
| Persisting tokens or personal data | Readable by any injected script | Persist only harmless preferences (`partialize`) |
| Forgetting to reset a store between tests | Tests pass or fail depending on order | `setState(initial)` in `afterEach` |
| Server data in Zustand | No caching, deduplication or refetching | A query cache |
| Changing the persisted shape without `version` | Old saved data breaks the app | `version` + `migrate` |

## 12. Terms Explained

| Term | Meaning |
|---|---|
| Zustand | A minimal hook-based store library |
| `create` | Makes a store and returns its hook |
| `set` / `get` | Update (merge) / read the store inside actions |
| Selector | Function picking part of the state; decides when a component re-renders |
| `useShallow` | Compares a selected object's fields instead of its identity |
| Middleware | A wrapper that adds behaviour to a store (`persist`, `devtools`) |
| `persist` | Saves and restores the store using storage |
| `partialize` | Chooses which fields `persist` saves |
| URL state | State stored in the address bar |
| Server state | Data owned by the server and cached by the client |

## 13. Weekly Build - Preferences and Recently Viewed

1. Create `useUiStore` with `currency` and `recentlyViewed`, persisted.
2. Show prices in the chosen currency everywhere with a `Price` component.
3. Record each stay page visit, newest first, at most five, no duplicates. Show them on the search page.
4. Add a "density" preference (comfortable or compact) that changes the list's row height.
5. Add `version: 2` with a `migrate` function that adds `density: 'comfortable'` to data saved by version 1. Test it by putting old data in `localStorage` before the store loads.
6. Write down where each piece of state in StayBook lives, and why, using section 8's table.

**Checklist:**
- [ ] No component calls the hook without a selector
- [ ] Reloading keeps the currency and recently viewed
- [ ] Tests reset the store and `localStorage`
- [ ] Nothing secret is persisted

## 14. Interview Questions

1. **What is Zustand?** A tiny store library: `create` returns a hook, components subscribe with selectors, and no provider is needed.
2. **How does Zustand avoid unnecessary re-renders?** Each component re-renders only when the value its selector returns changes (`Object.is`).
3. **Why can a selector returning an object cause problems?** It's a new object each time, so it always looks changed. Use separate selectors or `useShallow`.
4. **How do you persist a Zustand store?** The `persist` middleware, with a storage key and optionally `partialize`, `version` and `migrate`.
5. **How do you use a store outside components?** `useStore.getState()`, `useStore.setState()` and `useStore.subscribe()`.
6. **Context vs Zustand?** Context re-renders all consumers on any change and needs a provider; Zustand subscribes per selector without a provider.
7. **When would you choose Redux Toolkit over Zustand?** Large teams that benefit from enforced structure, complex event-driven logic, strong DevTools, or RTK Query integration.
8. **Where should server data live?** In a query cache (TanStack Query or RTK Query), not in a client store.
9. **What state belongs in the URL?** Anything that should be shareable, bookmarkable or survive a reload: filters, sort, page, the selected item.
10. **Why not keep access tokens in persisted storage?** Any script running on the page (for example through XSS) can read `localStorage`.

## 15. Cheat Sheet

```text
INSTALL     npm i zustand
CREATE      export const useStore = create((set, get) => ({ n: 0, inc: () => set(s => ({ n: s.n + 1 })) }))
READ        const n = useStore(s => s.n)      const inc = useStore(s => s.inc)     never useStore()
MANY        useStore(useShallow(s => ({ a: s.a, b: s.b })))     import { useShallow } from 'zustand/react/shallow'
PERSIST     create(persist((set) => ({...}), { name: 'key', partialize, version, migrate }))
DEVTOOLS    create(devtools(persist(...)))
OUTSIDE     useStore.getState()  useStore.setState({...})  useStore.subscribe(fn)
TEST        afterEach(() => useStore.setState(initial))
WHERE       local -> useState | link -> URL | server -> query cache | shared -> context / Zustand / Redux
```
