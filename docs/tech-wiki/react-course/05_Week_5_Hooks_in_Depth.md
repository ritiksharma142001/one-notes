---
mdx:
  format: md
---

# Week 5 - Hooks in Depth

> **Goal of this week:** master the hooks you'll use every day: `useEffect` (and when *not* to use it), `useRef`, `useMemo`, `useCallback`, `memo`, `useContext` and `useReducer`. Then write your own custom hooks.
>
> **Prerequisites:** [Week 3](03_Week_3_State_Props_and_Events.md) (state) and week 1's closures.
>
> Previous: [Week 4 - Forms and Validation](04_Week_4_Forms_and_Validation.md) · Next: [Week 6 - React Router](06_Week_6_React_Router.md)

## Table of Contents
1. [The Hooks Map](#1-the-hooks-map)
2. [useEffect: Syncing With the Outside World](#2-useeffect-syncing-with-the-outside-world)
3. [Dependencies and Cleanup](#3-dependencies-and-cleanup)
4. [You Might Not Need an Effect](#4-you-might-not-need-an-effect)
5. [useRef: DOM Access and Values That Don't Re-render](#5-useref-dom-access-and-values-that-dont-re-render)
6. [ref Is a Prop in React 19](#6-ref-is-a-prop-in-react-19)
7. [useMemo, useCallback and memo](#7-usememo-usecallback-and-memo)
8. [useContext: Sharing Without Prop Drilling](#8-usecontext-sharing-without-prop-drilling)
9. [useReducer: When State Has Rules](#9-usereducer-when-state-has-rules)
10. [Custom Hooks](#10-custom-hooks)
11. [Testing a Hook](#11-testing-a-hook)
12. [Common Mistakes](#12-common-mistakes)
13. [Terms Explained](#13-terms-explained)
14. [Weekly Build - Saved Favourites and Keyboard Search](#14-weekly-build---saved-favourites-and-keyboard-search)
15. [Interview Questions](#15-interview-questions)
16. [Cheat Sheet](#16-cheat-sheet)

---

## 1. The Hooks Map

| Hook | Use it to | Week |
|---|---|---|
| `useState` | Remember a value that changes the UI | 3 |
| `useEffect` | Sync with something outside React: timers, subscriptions, the document title, browser APIs | 5 |
| `useRef` | Reach a DOM node, or keep a value that shouldn't trigger renders | 5 |
| `useMemo` | Cache the result of a slow calculation | 5 |
| `useCallback` | Keep the same function between renders | 5 |
| `useContext` | Read a value provided higher up the tree | 5 |
| `useReducer` | Manage state with several actions and rules | 5 |
| `useId` | Generate unique ids for labels and ARIA | 5 |
| `useTransition`, `useOptimistic`, `useActionState`, `use` | Concurrent and React 19 features | Expert course |

## 2. useEffect: Syncing With the Outside World

**What is it?** `useEffect(setup, dependencies)` runs `setup` **after** React has updated the screen. Use it to keep something *outside* React in step with your component.

**Why is it needed?** Rendering must be pure: no timers, no subscriptions, no DOM changes. Effects are the controlled place for those side effects.

The project's simplest effect sets the browser tab title:

```js
import { useEffect } from 'react';

export function useDocumentTitle(title) {
  useEffect(() => {
    const previous = document.title;
    document.title = title;
    return () => {
      document.title = previous;
    };
  }, [title]);
}
```

**How does it work?**

```mermaid
sequenceDiagram
    participant R as React
    participant C as Component
    participant E as Effect
    R->>C: render (title = "Goa")
    R->>R: commit DOM changes
    R->>E: run setup (document.title = "Goa")
    Note over C: title changes to "Jaipur"
    R->>C: render
    R->>R: commit
    R->>E: run cleanup from the previous run
    R->>E: run setup again with "Jaipur"
    Note over C: component removed
    R->>E: run cleanup one last time
```

In development, `StrictMode` runs every effect's setup, cleanup and setup again when a component first mounts. If that breaks your app, your cleanup is missing or wrong. This double run doesn't happen in production.

## 3. Dependencies and Cleanup

| Dependency array | When the effect runs |
|---|---|
| `useEffect(fn)` (no array) | After every render (rarely what you want) |
| `useEffect(fn, [])` | Once after the first render, and cleanup on unmount |
| `useEffect(fn, [a, b])` | After the first render, then whenever `a` or `b` changes (`Object.is`) |

**List every value from the component that the effect uses.** The `react-hooks/exhaustive-deps` lint rule checks this for you; trust it. Leaving a dependency out doesn't make the effect "run less": it makes it use **stale** values (week 1's stale closures).

**Cleanup** is the function the setup returns. React calls it before running the effect again and when the component unmounts. Anything you start, you stop:

| Setup | Cleanup |
|---|---|
| `setTimeout` / `setInterval` | `clearTimeout` / `clearInterval` |
| `addEventListener` | `removeEventListener` with the **same** function |
| `subscribe()` | `unsubscribe()` |
| `fetch` | `AbortController.abort()` (or use a data library, week 7) |

The search page registers a keyboard shortcut: press `/` to jump to the search box. This is the effect from `src/pages/HomePage.jsx`:

```jsx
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
```

The empty dependency array is honest here: the handler reads only the ref, which never changes.

## 4. You Might Not Need an Effect

Effects are for syncing with **external** systems. Many beginners use them for things that aren't external, which adds an extra render and bugs:

| Instead of an effect that... | Do this |
|---|---|
| Computes a value from props/state and stores it in state | Compute it during render (week 3, derived values) |
| Caches a slow calculation | `useMemo` |
| Resets state when a prop changes | Give the component a `key` that changes: `<Profile key={userId} />` |
| Runs code because the user clicked | Put it in the event handler |
| Sends a POST after a state change | Send it in the submit handler |
| Fetches data | A data library such as TanStack Query (week 7) handles caching, races and retries |

Rule of thumb: if the code runs **because the component appeared on screen**, an effect may be right. If it runs **because the user did something**, it belongs in a handler.

## 5. useRef: DOM Access and Values That Don't Re-render

**What is it?** `useRef(initial)` returns an object `{ current: initial }` that stays the same for the component's whole life. Changing `.current` does **not** trigger a render.

**Two uses:**

1. **Pointing at a DOM node**: focus, scroll, measure, or hand it to a non-React library.

   ```jsx
   const searchInput = useRef(null);
   <input ref={searchInput} />
   searchInput.current.focus();          // in a handler or an effect, never during render
   ```

2. **Remembering a value without rendering**: a timer id, the previous value, a "has this run" flag.

   ```jsx
   const timer = useRef(null);
   function start() { timer.current = setInterval(tick, 1000); }
   function stop() { clearInterval(timer.current); }
   ```

| | `useState` | `useRef` |
|---|---|---|
| Changing it re-renders | Yes | No |
| Read during render | Yes | Avoid (the value can be out of date) |
| Typical content | What the screen shows | DOM nodes, ids, mutable bookkeeping |

## 6. ref Is a Prop in React 19

To let a parent focus an input inside a child component, the child must pass the ref on to the real `<input>`.

**React 19:** `ref` is an ordinary prop for function components. `SearchFilters` (week 3) just takes it and puts it on the input:

```jsx
export default function SearchFilters({ filters, onChange, ref }) {
  ...
  <input ref={ref} value={filters.city} onChange={update('city')} />
```

and the page passes it like any other prop: `<SearchFilters ref={searchInput} ... />`.

**Before React 19** you had to wrap the child in `forwardRef`:

```jsx
const SearchFilters = forwardRef(function SearchFilters(props, ref) { ... });
```

`forwardRef` still works, but new code doesn't need it.

## 7. useMemo, useCallback and memo

**What are they?**
- `useMemo(() => compute(a, b), [a, b])` caches a **value** and recomputes only when `a` or `b` changes.
- `useCallback(fn, [deps])` caches a **function**, so it keeps the same identity between renders. It's the same as `useMemo(() => fn, deps)`.
- `memo(Component)` makes a component skip re-rendering when its props are the same (by `Object.is`) as last time.

**Why are they needed?** A parent re-render re-renders all its children. Usually that's fine. When a child is expensive, `memo` lets it skip work, but only if its props really are the same. Objects and functions created during render are **new every time**, which defeats `memo`. `useMemo` and `useCallback` keep them stable.

The project uses them together. `StayCard` is wrapped in `memo` (week 2). The favourite toggle comes from context and is wrapped in `useCallback`, so it's the same function on every render, and cards whose `isFavorite` didn't change can skip rendering:

```jsx
import { createContext, useCallback, useContext, useMemo } from 'react';
import { useLocalStorage } from './useLocalStorage.js';

const FavoritesContext = createContext(null);

export function FavoritesProvider({ children }) {
  const [ids, setIds] = useLocalStorage('favorites', []);

  // useCallback keeps the same function between renders, so memoised children don't re-render.
  const toggle = useCallback(
    (id) => setIds((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id])),
    [setIds],
  );

  const value = useMemo(() => ({ ids, toggle, isFavorite: (id) => ids.includes(id) }), [ids, toggle]);
  return <FavoritesContext value={value}>{children}</FavoritesContext>;
}

export function useFavorites() {
  const ctx = useContext(FavoritesContext);
  if (!ctx) throw new Error('useFavorites must be used inside <FavoritesProvider>');
  return ctx;
}
```

And the search page sorts with `useMemo`, so typing in an unrelated field doesn't re-sort:

```jsx
const sorted = useMemo(
  () => [...stays].sort((a, b) => (sort === 'price' ? a.pricePerNight - b.pricePerNight : b.rating - a.rating)),
  [stays, sort],
);
```

**When to use them:** when you've measured a slow render (React DevTools Profiler), or when a value is a dependency of an effect or a prop of a memoised child. Don't wrap everything: each one costs memory and makes code harder to read. The **React Compiler** (expert course, week 5) can add this memoisation for you automatically.

## 8. useContext: Sharing Without Prop Drilling

**What is it?** **Context** lets a component provide a value that any descendant can read, however deep, without passing props through every layer.

**How does it work?** Three steps, all visible in `useFavorites.jsx` above:

1. **Create** a context: `const FavoritesContext = createContext(null);`
2. **Provide** a value around part of the tree. In React 19 the context itself is the provider: `<FavoritesContext value={value}>`. (Older code writes `<FavoritesContext.Provider value={value}>`, which still works.)
3. **Read** it in any descendant: `useContext(FavoritesContext)`.

Wrapping `useContext` in a custom hook (`useFavorites`) gives a clear error when someone forgets the provider, and hides the context object from the rest of the app.

The app provides it once, around everything (`App.jsx`, week 6), so the header's "Favourites (n)", every card and the favourites page all share one list.

**Cautions:**
- Every component that reads a context re-renders when its value changes. Memoise the value (`useMemo`) so it only changes when the data does.
- Context is for values many components need: the user, theme, language, favourites. It isn't a replacement for every prop, and big, fast-changing app state is better in a store such as Redux or Zustand (expert course).

## 9. useReducer: When State Has Rules

**What is it?** An alternative to `useState` where all updates go through one function, the **reducer**: `(state, action) => newState`.

```jsx
function guestsReducer(state, action) {
  switch (action.type) {
    case 'add':
      return { ...state, [action.kind]: Math.min(state[action.kind] + 1, 8) };
    case 'remove':
      return { ...state, [action.kind]: Math.max(state[action.kind] - 1, action.kind === 'adults' ? 1 : 0) };
    case 'reset':
      return { adults: 1, children: 0 };
    default:
      throw new Error(`Unknown action ${action.type}`);
  }
}

function GuestPicker() {
  const [guests, dispatch] = useReducer(guestsReducer, { adults: 1, children: 0 });
  return (
    <div>
      Adults {guests.adults}
      <button onClick={() => dispatch({ type: 'remove', kind: 'adults' })}>-</button>
      <button onClick={() => dispatch({ type: 'add', kind: 'adults' })}>+</button>
      Children {guests.children}
      <button onClick={() => dispatch({ type: 'remove', kind: 'children' })}>-</button>
      <button onClick={() => dispatch({ type: 'add', kind: 'children' })}>+</button>
    </div>
  );
}
```

**Why use it?** The rules (at least one adult, at most 8) live in one pure function you can test without React. Handlers just say *what happened*. Redux (expert course) is this same idea, applied to the whole app.

## 10. Custom Hooks

**What is it?** A function whose name starts with `use` and which calls other hooks. It lets you reuse **stateful logic** (not state itself: each component that calls the hook gets its own copy).

**Why is it needed?** Components stay short and readable, and the logic can be tested alone.

`useLocalStorage` is `useState` that survives a page reload. Lazy initial state reads storage once; an effect writes every change:

```js
import { useEffect, useState } from 'react';

// Like useState, but the value survives a page reload.
export function useLocalStorage(key, initialValue) {
  const [value, setValue] = useState(() => {
    // Lazy initial state: this function runs only on the first render.
    try {
      const saved = localStorage.getItem(key);
      return saved === null ? initialValue : JSON.parse(saved);
    } catch {
      return initialValue;
    }
  });

  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(value));
  }, [key, value]);

  return [value, setValue];
}
```

`useDebouncedValue` gives back a value only after it has stopped changing. Typing "goa" then sends one request, not three:

```js
import { useEffect, useState } from 'react';

// Returns `value`, but only after it has stopped changing for `delayMs`.
export function useDebouncedValue(value, delayMs = 300) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer); // cleanup: cancel the timer if value changes first
  }, [value, delayMs]);

  return debounced;
}
```

Compare it with week 1's `debounce`: same idea, but expressed as state plus an effect with cleanup.

## 11. Testing a Hook

`renderHook` from Testing Library runs a hook inside a tiny test component. Fake timers make the debounce test instant:

```jsx
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useDebouncedValue } from './useDebouncedValue.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('only updates after the value stops changing', () => {
  const { result, rerender } = renderHook(({ value }) => useDebouncedValue(value, 300), { initialProps: { value: 'g' } });
  rerender({ value: 'go' });
  rerender({ value: 'goa' });
  act(() => vi.advanceTimersByTime(299));
  expect(result.current).toBe('g');
  act(() => vi.advanceTimersByTime(1));
  expect(result.current).toBe('goa');
});
```

## 12. Common Mistakes

| Mistake | What happens | Fix |
|---|---|---|
| Missing a dependency | The effect uses stale values | List everything it reads; follow the lint rule |
| Object or function created in render used as a dependency | The effect runs on every render | Move it inside the effect, or `useMemo`/`useCallback` it |
| Setting state in an effect from props/state | Extra render, values out of sync | Compute during render |
| No cleanup for a listener or timer | Leaks; handlers fire twice in StrictMode | Return a cleanup function |
| `async` function passed directly to `useEffect` | It returns a promise, not a cleanup | Define an async function inside and call it |
| Reading `ref.current` during render | Shows old values; breaks purity | Read refs in handlers and effects |
| `memo` on a child with inline object or function props | Re-renders anyway | Stabilise the props, or skip `memo` |
| Context value object created every render | Every consumer re-renders every time | `useMemo` the value |
| Custom hook not starting with `use` | Lint can't check the rules of hooks | Name it `useSomething` |

## 13. Terms Explained

| Term | Meaning |
|---|---|
| Side effect | Anything beyond computing JSX: timers, network, DOM, storage |
| Effect | Code React runs after committing, to sync with an external system |
| Dependency array | The values whose change makes an effect (or memo) run again |
| Cleanup | The function an effect returns; undoes what the setup did |
| Mount / unmount | A component appearing on / disappearing from the screen |
| Ref | A mutable `{ current }` box that persists across renders without causing them |
| Memoisation | Caching a result so it isn't recomputed when inputs are unchanged |
| `memo` | Skips re-rendering a component whose props are unchanged |
| Referential equality | Two values are the very same object (`Object.is`) |
| Context | A value provided by an ancestor and readable by any descendant |
| Provider | The component that supplies a context value |
| Reducer | `(state, action) => newState`: a pure function describing every state change |
| Dispatch | Sending an action to a reducer |
| Custom hook | A `use...` function that reuses stateful logic |

## 14. Weekly Build - Saved Favourites and Keyboard Search

1. Move favourites into a `FavoritesProvider` with `useFavorites()`, stored with `useLocalStorage`. Reload the page: they must survive.
2. Add the `/` shortcut to focus the search box, using a ref passed as a prop.
3. Debounce the city filter with `useDebouncedValue`. Log each filter run and check that typing "manali" logs once.
4. Write `useOnlineStatus()`, which returns `navigator.onLine` and updates on the `online`/`offline` events. Show "You are offline" when needed (DevTools > Network > Offline).
5. Replace the guest number input with the `GuestPicker` reducer from section 9, and test the reducer with plain function calls.
6. Open React DevTools Profiler, type in the search box, and see which components re-render. Then remove `memo` from `StayCard` and compare.

**Checklist:**
- [ ] No lint warnings from `react-hooks/exhaustive-deps`
- [ ] Every listener and timer has a cleanup
- [ ] StrictMode is on and nothing happens twice that shouldn't
- [ ] No effect just copies props into state

## 15. Interview Questions

1. **What is `useEffect` for?** Synchronising a component with an external system after render: subscriptions, timers, DOM APIs, the document title.
2. **What does the dependency array do?** It tells React to re-run the effect only when one of those values changes. Empty means only after mount.
3. **When does cleanup run?** Before the effect runs again, and when the component unmounts.
4. **Why does my effect run twice in development?** StrictMode mounts, unmounts and remounts components to check that effects clean up correctly. It doesn't happen in production.
5. **`useRef` vs `useState`?** Both persist across renders, but changing a ref doesn't re-render. Use refs for DOM nodes and bookkeeping, state for what the UI shows.
6. **What changed about `ref` in React 19?** Function components receive `ref` as a normal prop, so `forwardRef` is no longer needed.
7. **`useMemo` vs `useCallback`?** `useMemo` caches a computed value; `useCallback` caches a function. `useCallback(fn, d)` equals `useMemo(() => fn, d)`.
8. **When does `memo` not help?** When a prop is a new object or function on every render, or when the component is cheap anyway.
9. **What problem does context solve, and what's its cost?** Prop drilling. Every consumer re-renders when the value changes, so keep values stable and focused.
10. **What is a custom hook?** A `use`-prefixed function that composes hooks to reuse stateful logic. Each caller gets independent state.

## 16. Cheat Sheet

```text
EFFECT      useEffect(() => { start(); return () => stop(); }, [deps])
            []: once after mount    [a, b]: when they change    none: every render
            list every value it reads; cleanup what you start; StrictMode runs it twice in dev
NO EFFECT   derived value -> compute | reset on prop -> key | user action -> handler | data -> TanStack Query
REF         const r = useRef(null)  <input ref={r} />  r.current.focus()   no re-render on change
REF PROP    function Input({ ref, ...p }) { return <input ref={ref} {...p} /> }   (forwardRef no longer needed)
MEMO        useMemo(() => calc(a), [a])   useCallback(fn, [deps])   export default memo(Card)
CONTEXT     const Ctx = createContext(null)   <Ctx value={v}>   useContext(Ctx)   wrap in useX() hook
REDUCER     const [s, dispatch] = useReducer(reducer, init)   dispatch({ type: 'add' })
CUSTOM      function useThing() { const [x, setX] = useState(); useEffect(...); return x; }
TEST        renderHook(() => useThing())   act(() => vi.advanceTimersByTime(300))
```
