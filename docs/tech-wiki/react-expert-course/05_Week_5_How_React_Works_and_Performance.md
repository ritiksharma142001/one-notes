---
mdx:
  format: md
---

# Week 5 - How React Works and Performance

> **Goal of this week:** understand what happens inside React (reconciliation, keys, Fiber, the render and commit phases), measure before optimising, and then use the main tools: memoisation and the React Compiler, debounce and throttle, virtualised lists, code splitting and bundle splitting.
>
> **Prerequisites:** [Week 4](04_Week_4_React_19_Actions_and_Concurrent_APIs.md), and the fundamentals course's week 5 (`memo`, `useMemo`, `useCallback`).
>
> Previous: [Week 4 - React 19 Actions](04_Week_4_React_19_Actions_and_Concurrent_APIs.md) · Next: [Week 6 - React Design Patterns](06_Week_6_React_Design_Patterns.md)

## Table of Contents
1. [Render and Commit](#1-render-and-commit)
2. [Reconciliation: How React Compares Trees](#2-reconciliation-how-react-compares-trees)
3. [Keys, Identity and Resetting State](#3-keys-identity-and-resetting-state)
4. [Fiber](#4-fiber)
5. [Measure First](#5-measure-first)
6. [Memoisation, Revisited](#6-memoisation-revisited)
7. [The React Compiler](#7-the-react-compiler)
8. [Debounce and Throttle](#8-debounce-and-throttle)
9. [Virtualising Long Lists](#9-virtualising-long-lists)
10. [Code Splitting With lazy and Suspense](#10-code-splitting-with-lazy-and-suspense)
11. [Splitting the Bundle](#11-splitting-the-bundle)
12. [A Performance Checklist](#12-a-performance-checklist)
13. [Common Mistakes](#13-common-mistakes)
14. [Terms Explained](#14-terms-explained)
15. [Weekly Build - A Fast List of 2,000 Stays](#15-weekly-build---a-fast-list-of-2000-stays)
16. [Interview Questions](#16-interview-questions)
17. [Cheat Sheet](#17-cheat-sheet)

---

## 1. Render and Commit

Every update goes through two phases:

| Phase | What happens | Can be interrupted? | Your code that runs |
|---|---|---|---|
| **Render** | React calls components, gets new elements, compares them with the previous ones and works out the changes | Yes (concurrent rendering) | Component bodies, `useMemo`, `useState` initialisers, reducers |
| **Commit** | React applies the changes to the DOM, then runs effects | No: it's done in one go | `useLayoutEffect` (before paint), then `useEffect` (after paint), ref callbacks |

Because the render phase can run several times, or be thrown away, it must be pure. Only the commit phase touches the real DOM.

## 2. Reconciliation: How React Compares Trees

Comparing two arbitrary trees perfectly is very slow (roughly n³ steps). React uses two simple rules that make it linear:

1. **Different element types make different trees.** If a `<div>` becomes a `<section>`, or `<StayCard>` becomes `<StayRow>`, React destroys the old subtree (DOM and state) and builds a new one.
2. **Keys identify children in a list.** Among siblings, React matches old and new children by `key`, so reordered items are moved, not rebuilt.

Same type, same position: React keeps the DOM node and the component's state, and updates only the changed props or attributes.

```mermaid
flowchart TD
    A["Compare old and new element"] --> B{"Same type?"}
    B -- no --> C["Unmount old subtree<br/>(state lost), mount new"]
    B -- yes --> D["Keep DOM node and state<br/>update changed props"]
    D --> E["Compare children:<br/>match by key, else by position"]
```

## 3. Keys, Identity and Resetting State

Keys aren't only for lists. A component's **identity** is its type plus its position (plus its key). Change the key, and React treats it as a different component, with fresh state.

StayBook uses this on purpose:
- `<LikeButton key={id} ...>` makes sure no optimistic state from one stay can show on another.
- The profile input uses `key={state.name}`, so after a save the uncontrolled input starts again from the saved value.

This is the clean answer to "how do I reset a component's state when a prop changes?": give it `key={thatProp}`, instead of an effect that copies props into state.

## 4. Fiber

**What is it?** Fiber is React's internal engine (since React 16). Each component instance has a **fiber**: an object holding its type, props, state, hooks list, and links to its parent, child and sibling.

**Why does it matter?** Fibers turn rendering into small **units of work** that React can pause and resume:
- React walks the fiber tree one fiber at a time and can stop between fibers to let the browser handle input, then continue.
- Each update gets a **priority** (React calls them lanes): a click is urgent, a transition isn't. Urgent work can interrupt non-urgent work, which is how week 4's transitions and deferred values work.
- React builds the new tree as a "work in progress" copy and swaps it in at commit time, so the screen never shows a half-finished update.

Your hooks live in a list on the fiber, in call order. That's why the rules of hooks require the same order every render.

## 5. Measure First

Never optimise by guessing. The tools:

| Tool | Shows |
|---|---|
| React DevTools > **Profiler** | Each commit, which components rendered, how long each took, and *why* (enable "Record why each component rendered") |
| React DevTools > "Highlight updates when components render" | Flashes components as they render |
| Browser DevTools > **Performance** | Main-thread work, long tasks (over 50 ms), layout and paint |
| CPU throttling (Performance panel, 4x or 6x) | How it feels on a cheap phone |
| **Lighthouse** and Core Web Vitals (LCP, INP, CLS) | Page load and responsiveness scores |
| `npm run build` output | The size of each JavaScript file |

Most slow React apps have one of four causes: **too much rendered at once** (long lists), **too much JavaScript shipped** (no code splitting), **expensive work on every keystroke** (no deferral or debouncing), or **needless re-renders of expensive subtrees** (unstable props).

## 6. Memoisation, Revisited

From the fundamentals course: `memo` skips re-rendering a component whose props are unchanged; `useMemo` and `useCallback` keep values and functions stable, so `memo` can work.

The list row is a good case for `memo`. With 2,000 stays, each search could re-render every visible row; with `memo`, rows whose stay didn't change skip:

```jsx
import { memo } from 'react';
import { Link } from 'react-router';
import Price from './Price.jsx';

// One row of the long search list. memo matters here: with 2,000 rows, skipping
// unchanged rows is the difference between a smooth and a janky list.
function StayRow({ stay, isCompared, onToggleCompare, style }) {
  return (
    <div style={style} className="flex items-center gap-3 border-b px-3" data-testid="stay-row">
      <Link to={`/stays/${stay.id}`} className="min-w-0 flex-1 truncate font-medium hover:underline">
        {stay.title}
      </Link>
      <span className="w-24 text-sm text-slate-600">{stay.city}</span>
      <span className="w-24 text-right text-sm">
        <Price amount={stay.pricePerNight} />
      </span>
      <span className="w-12 text-right text-sm">{stay.rating}</span>
      <label className="flex w-24 items-center gap-1 text-sm">
        <input type="checkbox" checked={isCompared} onChange={() => onToggleCompare(stay.id)} />
        Compare
      </label>
    </div>
  );
}

export default memo(StayRow);
```

For `memo` to help, the props must be stable. The search page passes `onToggleCompare` wrapped in `useCallback`, and `isCompared` is a boolean (which compares by value).

## 7. The React Compiler

**What is it?** A build-time tool that analyses your components and hooks and **adds memoisation automatically**: it caches JSX, computed values and callbacks, and recomputes them only when their inputs change. In most code you no longer need to write `useMemo`, `useCallback` or `memo` yourself.

**How to enable it with Vite 8** (`@vitejs/plugin-react` 6):

```bash
npm install -D @rolldown/plugin-babel @babel/core babel-plugin-react-compiler
```

```js
import babel from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    react(),
    // React Compiler: adds memoisation automatically at build time (week 5).
    // Set REACT_COMPILER=off to build without it and compare.
    ...(process.env.REACT_COMPILER === 'off' ? [] : [babel({ presets: [reactCompilerPreset()] })]),
    tailwindcss(),
  ],
  build: {
    rolldownOptions: {
      output: {
        // Put libraries in their own files. They change less often than your code,
        // so browsers keep them cached across your deploys.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|react-router)[\\/]/ },
            { name: 'vendor', test: /node_modules[\\/]/ },
          ],
        },
      },
    },
  },
  server: { proxy: { '/api': 'http://localhost:4000' } },
  test: { environment: 'jsdom', setupFiles: './src/test/setup.js', testTimeout: 15000 },
});
```

**How to check it's working:** compiled components use a cache from `react/compiler-runtime`, with a marker named `react.memo_cache_sentinel`. Building StayBook with and without the compiler:

| File | Without compiler | With compiler |
|---|---|---|
| `StayPage` chunk | 6.83 kB | 9.74 kB |
| `TripsPage` chunk | 1.24 kB | 2.09 kB |
| Files containing the cache marker | only React's own runtime | every page chunk |

The chunks grow a little, because the cache code is added, in exchange for skipped work at runtime. The compiler only works on code that follows the rules of React (pure render, hooks at the top level, no mutation of props or state); it skips components it can't prove safe. The `eslint-plugin-react-hooks` package (version 6+) reports code the compiler can't optimise.

Its plugin can also run as an experimental Rust version (`react({ compiler: true })` with `oxc-transform-react`); this course uses the stable Babel version.

## 8. Debounce and Throttle

| | Debounce | Throttle |
|---|---|---|
| Runs | Once, after the calls **stop** for N ms | At most once every N ms, **while** calls continue |
| Use for | Search-as-you-type, autosave, resize-end | Scroll position, mouse move, infinite-scroll checks, analytics |

The fundamentals course built `useDebouncedValue`. Here is a throttle that keeps a steady pace and still runs the last call:

```js
import { useEffect, useRef } from 'react';

// Runs `fn` at most once every `ms`, however often the returned function is called.
// Good for scroll and resize handlers (debounce waits for silence; throttle keeps a steady pace).
export function useThrottledCallback(fn, ms) {
  const last = useRef(0);
  const timer = useRef(null);
  const latestFn = useRef(fn);
  useEffect(() => {
    latestFn.current = fn; // always call the newest fn without restarting the throttle
  });
  useEffect(() => () => clearTimeout(timer.current), []);

  const throttled = useRef((...args) => {
    const now = Date.now();
    const wait = ms - (now - last.current);
    if (wait <= 0) {
      last.current = now;
      latestFn.current(...args);
    } else {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        last.current = Date.now();
        latestFn.current(...args);
      }, wait); // make sure the last call still runs
    }
  });
  return throttled.current;
}
```

Its test calls it 10 times over 250 ms with fake timers:

```jsx
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useThrottledCallback } from './useThrottledCallback.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('runs at most once per interval, and still runs the last call', () => {
  const fn = vi.fn();
  const { result } = renderHook(() => useThrottledCallback(fn, 100));
  for (let i = 0; i < 10; i++) {
    result.current(i);
    vi.advanceTimersByTime(25); // 10 calls over 250 ms
  }
  vi.advanceTimersByTime(100);
  // Ran at 0 ms (call 0), 100 ms (latest: call 3), 200 ms (call 7) and 300 ms (the final call, 9).
  expect(fn.mock.calls.map((c) => c[0])).toEqual([0, 3, 7, 9]);
});
```

It ran at 0 ms (call 0), 100 ms (call 3, the latest at that time), 200 ms (call 7) and 300 ms (the final call, 9). The first version of the test expected calls 4 and 8, which was the test's mistake: a trailing call uses the **latest** arguments, not the next ones.

## 9. Virtualising Long Lists

**What is it?** **Virtualisation** (or windowing) renders only the rows that are visible, plus a few spare ones. A tall empty spacer gives the scrollbar the full height, and each visible row is positioned where it belongs.

**Why is it needed?** 2,000 rows of real DOM take time to create, use memory, and make every re-render and every layout slower. A virtual list keeps about 20 rows in the DOM, however long the list.

```bash
npm install @tanstack/react-virtual
```

```jsx
import { useVirtualizer } from '@tanstack/react-virtual';
import { useRef } from 'react';
import StayRow from './StayRow.jsx';

const ROW_HEIGHT = 44;

// Virtualisation ("windowing"): only the rows in view, plus a few extra, exist in the DOM.
// 2,000 stays become about 20 DOM rows, however far you scroll.
export default function VirtualStayList({ stays, compareIds, onToggleCompare, height = 480 }) {
  const scrollRef = useRef(null);
  const virtualizer = useVirtualizer({
    count: stays.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 6,
    initialRect: { width: 800, height }, // a starting size before the element is measured
  });

  return (
    <div ref={scrollRef} style={{ height, overflowY: 'auto' }} className="rounded border bg-white" data-testid="stay-list">
      {/* A tall empty box gives the scrollbar the full list's height. */}
      <div style={{ height: virtualizer.getTotalSize(), position: 'relative' }}>
        {virtualizer.getVirtualItems().map((item) => {
          const stay = stays[item.index];
          return (
            <StayRow
              key={stay.id}
              stay={stay}
              isCompared={compareIds.includes(stay.id)}
              onToggleCompare={onToggleCompare}
              style={{ position: 'absolute', top: 0, left: 0, right: 0, height: ROW_HEIGHT, transform: `translateY(${item.start}px)` }}
            />
          );
        })}
      </div>
    </div>
  );
}
```

| Option | Meaning |
|---|---|
| `count` | Number of items |
| `getScrollElement` | The element that scrolls |
| `estimateSize` | Row height (or an estimate, for variable heights with `measureElement`) |
| `overscan` | Extra rows above and below the visible ones, so fast scrolling doesn't show blanks |
| `getVirtualItems()` | The rows to render now, each with `index` and `start` |
| `getTotalSize()` | The height of the spacer |

The test checks that 2,000 stays produce between 6 and 29 rows in the DOM. (The test environment, jsdom, has no layout, so the setup file gives the list container a height; in a browser it's measured.)

Trade-offs: the browser's find-in-page (`Ctrl+F`) only finds rendered rows, and rows need a known or measurable height.

## 10. Code Splitting With lazy and Suspense

**What is it?** `lazy(() => import('./pages/StayPage.jsx'))` makes the page its own JavaScript file, downloaded the first time it's rendered. While it downloads, the nearest `<Suspense>` shows its fallback.

StayBook splits every page except search and login (the first screens a visitor sees):

```jsx
const StayPage = lazy(() => import('./pages/StayPage.jsx'));
const TripsPage = lazy(() => import('./pages/TripsPage.jsx'));
```

and wraps the outlet in `Layout.jsx`:

```jsx
<Suspense fallback={<p>Loading page...</p>}>
  <Outlet />
</Suspense>
```

Each page became its own file in the build: `StayPage` 9.9 kB, `ComparePage` 2.7 kB, `TripsPage` 2.2 kB, `ProfilePage` 1.8 kB, `HostPage` 1.3 kB. Someone who only searches never downloads them.

Split by **route** first: it's the biggest win for the least effort. Then split big components that aren't needed at first (a rich text editor, a chart library, a map).

## 11. Splitting the Bundle

Even with lazy pages, the first file held React, React Router, Redux, Axios and the virtual list together: **535 kB**, and Vite warned about it. Putting libraries in their own files (the `codeSplitting.groups` in `vite.config.js` above) gave:

| File | Size | gzip |
|---|---|---|
| `react` (React, React DOM, React Router) | 313 kB | 98.8 kB |
| `vendor` (Redux Toolkit, Axios, Zustand, TanStack Virtual) | 203 kB | 66.5 kB |
| `index` (the app's own code) | 18 kB | 7.3 kB |

The total is about the same, but now a deploy that changes only your code changes only the 18 kB file. Browsers keep the library files cached, because their names (content hashes) don't change.

## 12. A Performance Checklist

1. Measure with the Profiler and CPU throttling. Find the slowest interaction.
2. Lists over a few hundred items: virtualise.
3. Expensive work on input: `useDeferredValue` or a transition; debounce network calls.
4. Big first download: lazy routes, then split heavy components, then split vendor code.
5. Unneeded re-renders of expensive parts: turn on the React Compiler, or `memo` with stable props.
6. Server data: cache it (RTK Query / TanStack Query) so pages don't refetch.
7. Images: right size, modern formats, `loading="lazy"`, fixed dimensions to avoid layout shift.
8. Measure again, and keep the numbers.

## 13. Common Mistakes

| Mistake | What happens | Fix |
|---|---|---|
| Optimising without measuring | Complex code, no gain | Profiler first |
| `memo` with inline object/function props | It never skips | Stable props, or the compiler |
| `useMemo` around cheap calculations | More code, more memory, no gain | Only for measured costs |
| Rendering thousands of rows | Slow first render and scrolling | Virtualise |
| Changing an element's type conditionally (`isMobile ? <A/> : <B/>` with state) | State lost on every switch | Same type, or lift state up |
| Index as key in a changing list | State and DOM stick to the wrong rows | Stable ids |
| One huge bundle | Slow first load on mobile | Lazy routes, vendor chunks |
| Lazy-loading the very first screen | An extra round trip before anything shows | Keep the landing route in the main bundle |
| Throttle where debounce is needed (or the reverse) | Too many or too few calls | Debounce for "after"; throttle for "during" |

## 14. Terms Explained

| Term | Meaning |
|---|---|
| Render phase | React calls components and works out changes; can be interrupted |
| Commit phase | React applies changes to the DOM and runs effects; can't be interrupted |
| Reconciliation | Comparing the new element tree with the old one |
| Fiber | React's internal per-component object and its unit of work |
| Lane / priority | How urgent an update is |
| Identity | Component type + position + key; same identity keeps state |
| Profiler | React DevTools tab that records renders and their cost |
| Long task | Main-thread work over 50 ms; blocks input |
| React Compiler | Build-time tool that adds memoisation automatically |
| Debounce / throttle | Run after calls stop / at most once per interval |
| Virtualisation | Rendering only the visible part of a long list |
| Overscan | Extra rows rendered outside the visible area |
| Code splitting | Breaking the bundle into files loaded on demand |
| `lazy` | Defines a component loaded with a dynamic `import()` |
| Vendor chunk | A bundle file with third-party libraries, cached separately |
| Content hash | Filename part derived from the file's contents |

## 15. Weekly Build - A Fast List of 2,000 Stays

1. Load all 2,000 stays and render them as a plain list first. Record the Profiler and the Performance panel with 4x CPU throttling while typing in the search box.
2. Virtualise the list with `@tanstack/react-virtual`. Record again and compare.
3. Add `useDeferredValue` to the search. Record again.
4. Add a "Back to top" button that appears after scrolling 1,000 px, using `useThrottledCallback` on the scroll event.
5. Make every page except search lazy, and add vendor chunk groups. Compare `npm run build` before and after.
6. Build with `REACT_COMPILER=off` and with the compiler, and compare the Profiler's render counts for typing in the search box.

**Checklist:**
- [ ] You have before/after numbers for each change
- [ ] Fewer than 30 rows exist in the DOM at any time
- [ ] Typing stays smooth with 6x CPU throttling
- [ ] No single JS file is over 500 kB

## 16. Interview Questions

1. **What are the render and commit phases?** Render computes what changed and can be interrupted; commit applies DOM changes and runs effects, all at once.
2. **What is reconciliation?** React's comparison of new and old element trees, using element type and keys to decide what to keep, update or rebuild.
3. **What happens when an element's type changes?** The old subtree is unmounted (state lost) and a new one mounted.
4. **How do you reset a component's state when a prop changes?** Give it a `key` based on that prop.
5. **What is Fiber?** React's engine that represents each component as a unit of work, allowing rendering to be paused, prioritised and resumed.
6. **What does the React Compiler do?** Automatically memoises components and hooks at build time, replacing most manual `useMemo`/`useCallback`/`memo`.
7. **Debounce vs throttle?** Debounce runs after activity stops; throttle runs at a steady maximum rate during activity.
8. **What is list virtualisation?** Rendering only visible rows plus a few extra, so large lists stay fast.
9. **How does code splitting work in React?** `lazy(() => import(...))` creates a separate chunk loaded on first render, with `Suspense` showing a fallback.
10. **How do you find a performance problem?** Reproduce it with CPU throttling, record with the React Profiler and the Performance panel, fix the biggest cost, measure again.

## 17. Cheat Sheet

```text
PHASES      render (pure, interruptible) -> commit (DOM, layout effects, effects)
DIFF        different type -> remount | same type -> update props | lists -> match by key
RESET       <Comp key={id} />   new key = new instance = fresh state
MEASURE     React Profiler ("why did this render")  Performance panel + CPU 4x  Lighthouse  build sizes
MEMO        memo(Row) + useCallback(handler) + primitive props    or the React Compiler
COMPILER    babel({ presets: [reactCompilerPreset()] })   look for react.memo_cache_sentinel in the build
DEBOUNCE    after calls stop (search)      THROTTLE  at most every N ms (scroll)
VIRTUAL     useVirtualizer({ count, getScrollElement, estimateSize, overscan })
            spacer height getTotalSize(); rows at translateY(item.start)
LAZY        const Page = lazy(() => import('./Page.jsx'))   <Suspense fallback>
CHUNKS      build.rolldownOptions.output.codeSplitting.groups: [{ name, test: /node_modules.../ }]
```
