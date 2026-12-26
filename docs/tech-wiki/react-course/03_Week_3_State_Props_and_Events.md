---
mdx:
  format: md
---

# Week 3 - State, Props and Events

> **Goal of this week:** make the page interactive. Learn `useState`, how React re-renders, event handling, state with objects and arrays, controlled inputs, lifting state up, and what should *not* be state.
>
> **Prerequisites:** [Week 2](02_Week_2_Your_First_React_App.md): components, props, lists.
>
> Previous: [Week 2 - Your First React App](02_Week_2_Your_First_React_App.md) · Next: [Week 4 - Forms and Validation](04_Week_4_Forms_and_Validation.md)

## Table of Contents
1. [What State Is](#1-what-state-is)
2. [useState](#2-usestate)
3. [How a Re-render Happens](#3-how-a-re-render-happens)
4. [State Is a Snapshot](#4-state-is-a-snapshot)
5. [Updater Functions and Batching](#5-updater-functions-and-batching)
6. [Objects and Arrays in State](#6-objects-and-arrays-in-state)
7. [Handling Events](#7-handling-events)
8. [Controlled Inputs](#8-controlled-inputs)
9. [Lifting State Up](#9-lifting-state-up)
10. [Derived Values: What Not to Store](#10-derived-values-what-not-to-store)
11. [The Search Page, Week 3 Version](#11-the-search-page-week-3-version)
12. [Common Mistakes](#12-common-mistakes)
13. [Terms Explained](#13-terms-explained)
14. [Weekly Build - Filters and Favourites](#14-weekly-build---filters-and-favourites)
15. [Interview Questions](#15-interview-questions)
16. [Cheat Sheet](#16-cheat-sheet)

---

## 1. What State Is

**What is it?** **State** is data that a component remembers between renders and that can change over time: the text in a search box, whether a menu is open, which stays are saved.

**Why is it needed?** A normal variable inside a component is created fresh on every render, so it forgets its value. Changing it also doesn't tell React to redraw anything.

```jsx
function Broken() {
  let count = 0;                 // reset to 0 on every render
  return <button onClick={() => count++}>{count}</button>; // React never re-renders
}
```

State solves both problems: React keeps the value for you, and setting it schedules a re-render.

| | Props | State |
|---|---|---|
| Who owns it | The parent | The component itself |
| Can the component change it? | No | Yes, with its setter |
| Changing it re-renders | The parent re-renders with new props | Yes |

## 2. useState

```jsx
import { useState } from 'react';

function Counter() {
  const [count, setCount] = useState(0);   // [current value, setter], initial value 0
  return <button onClick={() => setCount(count + 1)}>Clicked {count} times</button>;
}
```

**How does it work?**
- `useState(initial)` returns a pair, which you destructure. Name them `[thing, setThing]`.
- The initial value is used only on the **first** render.
- If the initial value is expensive to compute, pass a function: `useState(() => readSavedFilters())`. React calls it once. This is called **lazy initial state**.
- Each component instance has its **own** state. Two `<Counter />`s count separately.

**Rules of hooks** (functions starting with `use`):
1. Call them only at the **top level** of a component or custom hook: not inside `if`, loops or nested functions.
2. Call them only from React components or other hooks.

React identifies each hook by the order of calls, so the order must be the same on every render.

## 3. How a Re-render Happens

Every screen update goes through three steps:

```mermaid
flowchart LR
    T["1. Trigger<br/>a setter is called"] --> R["2. Render<br/>React calls your component<br/>and gets new JSX"]
    R --> C["3. Commit<br/>React updates only the DOM<br/>nodes that changed"]
```

- **Trigger:** the first render, or a state setter being called.
- **Render:** React calls your component function again. All its children render too, unless they are memoised (week 5).
- **Commit:** React applies the differences to the DOM. If nothing changed, the DOM isn't touched.

"Re-render" means "call the function again", not "rebuild the page". It's cheap, and normal.

If you set state to the **same** value (`Object.is` equal), React skips the re-render.

## 4. State Is a Snapshot

**What is it?** During one render, state is a fixed value. Calling the setter doesn't change the variable you already have; it asks React for a *next* render with a new value.

```jsx
function handleClick() {
  setCount(count + 1);
  console.log(count);   // still the old value: this render's snapshot
}
```

This is week 1's closure idea: the handler was created during a render and captured that render's `count`.

## 5. Updater Functions and Batching

```jsx
function addThree() {
  setCount(count + 1);  // count is 0 in this snapshot -> asks for 1
  setCount(count + 1);  // still 0 -> asks for 1
  setCount(count + 1);  // still 0 -> asks for 1
}                       // result: 1, not 3
```

Pass an **updater function** when the new value depends on the old one. React queues them and passes each the latest value:

```jsx
function addThree() {
  setCount((c) => c + 1);  // 0 -> 1
  setCount((c) => c + 1);  // 1 -> 2
  setCount((c) => c + 1);  // 2 -> 3
}
```

**Batching:** React groups all state updates from one event (and from timers and promises too) into a **single** re-render. Three setters in one click cause one render, not three.

## 6. Objects and Arrays in State

Treat state as **read-only**. Always give the setter a **new** object or array, using week 1's immutable update patterns:

```jsx
const [filters, setFilters] = useState({ city: '', maxPrice: undefined });

setFilters({ ...filters, city: 'Goa' });              // change one field
setFilters((f) => ({ ...f, city: 'Goa' }));           // same, with an updater

const [ids, setIds] = useState([]);
setIds((ids) => [...ids, 4]);                         // add
setIds((ids) => ids.filter((x) => x !== 4));          // remove
setIds((ids) => (ids.includes(4) ? ids.filter((x) => x !== 4) : [...ids, 4]));  // toggle
```

Why? React compares the old and new state by reference. `filters.city = 'Goa'; setFilters(filters)` passes the *same* object, so React sees no change and may skip the render.

Keep state **flat** and **minimal**: if two state variables always change together, merge them; if one can be computed from the others, don't store it (section 10).

## 7. Handling Events

```jsx
<button onClick={handleSave}>Save</button>              // pass the function
<button onClick={() => onToggleFavorite(stay.id)}>      // wrap it to pass arguments
<input onChange={(e) => setCity(e.target.value)} />     // the event object
<form onSubmit={(e) => { e.preventDefault(); search(); }}>
```

**How does it work?**
- Event props are camelCase: `onClick`, `onChange`, `onSubmit`, `onKeyDown`, `onBlur`.
- React passes a **synthetic event**: a wrapper with the same interface in every browser (`e.target`, `e.preventDefault()`, `e.stopPropagation()`).
- `e.preventDefault()` stops the browser's default action, such as a form reloading the page on submit.
- `e.stopPropagation()` stops the event bubbling up to parent handlers.
- Event handlers are the right place for side effects: setting state, sending requests, navigating.

**Passing handlers down:** a parent often owns the state and gives children a function to call. By convention the prop is named `onSomething` and the parent's function `handleSomething`:

```jsx
<StayCard stay={stay} isFavorite={isFavorite(stay.id)} onToggleFavorite={toggle} />
```

StayCard (week 2) calls `onToggleFavorite(stay.id)` when its button is clicked. It doesn't know or care how favourites are stored.

## 8. Controlled Inputs

**What is it?** An input whose value comes from React state, and whose every change goes through a handler that updates that state.

```jsx
const [city, setCity] = useState('');
<input value={city} onChange={(e) => setCity(e.target.value)} />
```

**Why is it needed?** The state is the single source of truth: you can validate, transform (`toUpperCase`), reset, or use the value anywhere.

**How does it work?** Typing fires `onChange`, the handler sets state, React re-renders with the new `value`. If you set `value` without `onChange`, the input is read-only and React warns you.

For numbers: `e.target.value` is always a **string**. Convert it yourself (`Number(raw)`), and treat `''` as "no value".

Here is the project's filter form. It's a **controlled component** at a higher level too: it owns no state, receives `filters` and reports changes through `onChange`:

```jsx
// A controlled component: it owns no state. The parent passes values in and gets changes out.
export default function SearchFilters({ filters, onChange, ref }) {
  const update = (field) => (event) => {
    const raw = event.target.value;
    onChange({ ...filters, [field]: field === 'city' ? raw : raw === '' ? undefined : Number(raw) });
  };

  return (
    <form role="search" className="flex flex-wrap items-end gap-3" onSubmit={(e) => e.preventDefault()}>
      <label className="flex flex-col text-sm">
        City or name
        {/* React 19: `ref` is a normal prop, so the parent can focus this input without forwardRef. */}
        <input ref={ref} value={filters.city} onChange={update('city')} className="rounded border px-2 py-1" />
      </label>
      <label className="flex flex-col text-sm">
        Max price per night
        <select value={filters.maxPrice ?? ''} onChange={update('maxPrice')} className="rounded border px-2 py-1">
          <option value="">Any</option>
          <option value="2000">Up to 2,000</option>
          <option value="3500">Up to 3,500</option>
          <option value="5000">Up to 5,000</option>
        </select>
      </label>
      <label className="flex flex-col text-sm">
        Guests
        <input
          type="number"
          min="1"
          max="10"
          value={filters.guests ?? ''}
          onChange={update('guests')}
          className="w-20 rounded border px-2 py-1"
        />
      </label>
    </form>
  );
}
```

`update(field)` returns a handler for that field: one function instead of three nearly identical ones. Ignore the `ref` prop until week 5.

## 9. Lifting State Up

**What is it?** When two components need the same state, move it to their closest common parent and pass it down as props.

**Why is it needed?** The filter form and the results grid both need `filters`. If the form kept them, the grid couldn't see them.

```mermaid
flowchart TD
    H["HomePage<br/>owns: filters, sort"] -->|"filters, onChange"| F["SearchFilters"]
    H -->|"stays (filtered + sorted)"| G["Grid of StayCards"]
    F -. "onChange(newFilters)" .-> H
```

Data flows **down** as props; changes flow **up** through callbacks. This one-way flow makes it easy to find where any value comes from.

When the common parent is far away and many layers just pass props through ("**prop drilling**"), use **context**: week 5 does that for favourites, and week 6 for the signed-in user.

## 10. Derived Values: What Not to Store

**What is it?** Anything you can compute from props or other state during render should be computed, not stored.

```jsx
// Wrong: a second copy that can get out of sync
const [stays, setStays] = useState(all);
const [count, setCount] = useState(all.length);

// Right: compute it
const visible = all.filter(matches(filters));
const count = visible.length;
```

Ask three questions before adding state:
1. Does it stay the same over time? Then it isn't state.
2. Is it passed in from a parent? Then it's a prop.
3. Can you compute it from existing state or props? Then it isn't state.

Filtering 10 or 1,000 items on every render is fast. If a calculation is genuinely slow, `useMemo` (week 5) caches it.

## 11. The Search Page, Week 3 Version

With only `useState`, the search page filters the local data:

```jsx
import { useState } from 'react';
import { stays as allStays, searchStays } from '../../server/data.js';
import SearchFilters from '../components/SearchFilters.jsx';
import StayCard from '../components/StayCard.jsx';

export default function HomePage() {
  const [filters, setFilters] = useState({ city: '', maxPrice: undefined, guests: undefined });
  const [sort, setSort] = useState('rating');
  const [favoriteIds, setFavoriteIds] = useState([]);

  // Derived, not stored: recomputed on each render.
  const stays = searchStays(filters).toSorted((a, b) =>
    sort === 'price' ? a.pricePerNight - b.pricePerNight : b.rating - a.rating,
  );

  const toggleFavorite = (id) =>
    setFavoriteIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  return (
    <section className="flex flex-col gap-4">
      <SearchFilters filters={filters} onChange={setFilters} />
      <div className="flex items-center gap-3 text-sm">
        <span>{stays.length} of {allStays.length} stays</span>
        <label className="ml-auto">
          Sort by{' '}
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="rating">Best rated</option>
            <option value="price">Lowest price</option>
          </select>
        </label>
      </div>
      {stays.length === 0 && <p>No stays match these filters.</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stays.map((stay) => (
          <StayCard
            key={stay.id}
            stay={stay}
            isFavorite={favoriteIds.includes(stay.id)}
            onToggleFavorite={toggleFavorite}
          />
        ))}
      </div>
    </section>
  );
}
```

The final project's `HomePage` (week 7) keeps the same shape. Data comes from the server instead, and the filters also live in the URL.

## 12. Common Mistakes

| Mistake | What happens | Fix |
|---|---|---|
| `obj.x = 1; setObj(obj)` | Same reference: no re-render, or stale UI | `setObj({ ...obj, x: 1 })` |
| `setCount(count + 1)` three times | Adds 1, not 3 | `setCount(c => c + 1)` |
| Reading state right after setting it | Old value (snapshot) | Use the value you computed, or an effect |
| Calling a hook inside `if` or a loop | "Rendered fewer hooks than expected" errors | Hooks at the top level only |
| Storing derived data (`filteredList`, `count`) | Copies drift out of sync | Compute during render |
| `value` without `onChange` | Read-only input, React warning | Add `onChange`, or use `defaultValue` |
| Forgetting `e.preventDefault()` on submit | Page reloads, state lost | Call it first in `onSubmit` |
| `Number('')` for an empty number input | Gives `0`, not "no value" | Check for `''` first |
| Setting state during render | Infinite render loop | Set state in handlers or effects |

## 13. Terms Explained

| Term | Meaning |
|---|---|
| State | Data a component remembers between renders; changing it re-renders |
| Hook | A function starting with `use` that lets components use React features |
| Setter | The second item from `useState`; schedules a re-render with a new value |
| Lazy initial state | `useState(() => compute())`: computed once, on the first render |
| Updater function | `setX(prev => next)`: computes the next state from the latest one |
| Batching | Grouping several state updates into one re-render |
| Snapshot | The fixed state values for one render |
| Trigger / render / commit | The three steps of every UI update |
| Synthetic event | React's cross-browser wrapper around a DOM event |
| Controlled input | An input whose value is driven by React state |
| Uncontrolled input | An input that keeps its own value in the DOM (read it with a ref or `FormData`) |
| Lifting state up | Moving state to the closest common parent of the components that need it |
| Prop drilling | Passing props through many layers that don't use them |
| Derived value | Something computed from state/props instead of stored |

## 14. Weekly Build - Filters and Favourites

Start from your week 2 page:

1. Add `SearchFilters` with city, max price and guests, all controlled.
2. Filter and sort the list as in section 11 (`searchStays` is in `server/data.js`).
3. Add a Save/Saved toggle on every card. Show "Favourites (n)" in the header, which means lifting the favourites state above both the header and the grid.
4. Add a "Clear filters" button that resets everything in one `setFilters` call.
5. Add a "Show favourites only" checkbox. Is that new state or derived data? (Its *checked* value is state; the resulting list is derived.)

**Checklist:**
- [ ] No state value can be computed from another
- [ ] Every update makes a new object or array
- [ ] The toggle uses an updater function
- [ ] Two quick clicks on Save end up in the right state
- [ ] React DevTools (browser extension) shows the state on `HomePage`, and it changes as you type

## 15. Interview Questions

1. **What is state, and how is it different from props?** State is owned and changed by the component; props come from the parent and are read-only.
2. **What happens when you call a state setter?** React schedules a re-render. On that render `useState` returns the new value; then React commits any DOM changes.
3. **Why doesn't `console.log(count)` show the new value after `setCount`?** State is a snapshot for the current render; the new value arrives on the next render.
4. **When should you use an updater function?** When the next state depends on the previous one, especially with several updates in a row.
5. **What is batching?** React combines updates made in the same event (or task) into one render.
6. **Why must state be updated immutably?** React detects changes by reference; mutating keeps the reference, so changes can be missed, and earlier snapshots get corrupted.
7. **Controlled vs uncontrolled inputs?** Controlled: React state holds the value. Uncontrolled: the DOM holds it, and you read it when needed.
8. **What does "lifting state up" mean?** Moving shared state to the closest common ancestor and passing it down with callbacks to change it.
9. **What are the rules of hooks?** Call hooks only at the top level and only from components or custom hooks, so their order is the same on every render.
10. **What is derived state, and why avoid storing it?** Values computable from existing state/props. Storing them creates duplicate sources of truth that can disagree.

## 16. Cheat Sheet

```text
STATE       const [x, setX] = useState(initial)      useState(() => expensive())
UPDATE      setX(v)   setX(prev => next)            same value (Object.is) -> no render
OBJECTS     setF(f => ({ ...f, city }))             never f.city = ...
ARRAYS      add [...a, x]  remove a.filter(...)  change a.map(...)  toggle includes ? filter : spread
EVENTS      onClick={fn}  onClick={() => fn(id)}  onChange={e => set(e.target.value)}
            e.preventDefault()  e.stopPropagation()     handler props: onX, functions: handleX
CONTROLLED  <input value={v} onChange={e => setV(e.target.value)} />   numbers: '' -> undefined
FLOW        data down as props, changes up through callbacks; shared state in the common parent
DERIVE      don't store what you can compute: const visible = list.filter(match)
RULES       hooks at top level, only in components/hooks
```
