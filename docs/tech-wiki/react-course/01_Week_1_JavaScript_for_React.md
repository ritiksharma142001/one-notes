---
mdx:
  format: md
---

# Week 1 - JavaScript for React

> **Goal of this week:** learn exactly the JavaScript that React code uses every day: values and equality, functions and closures, array methods, destructuring and spread, immutable updates, modules, and promises with `async`/`await`.
>
> **Prerequisites:** none. If you have never programmed, do a short "JavaScript basics" tutorial first (variables, `if`, loops), then come back.
>
> Previous: [Course index](00_React_Course_Index.md) · Next: [Week 2 - Your First React App](02_Week_2_Your_First_React_App.md)

## Table of Contents
1. [Why This Week Matters](#1-why-this-week-matters)
2. [Running JavaScript Outside the Browser](#2-running-javascript-outside-the-browser)
3. [Values, Types and Equality](#3-values-types-and-equality)
4. [Truthy, Falsy, `??` and `?.`](#4-truthy-falsy--and-)
5. [Functions and Closures](#5-functions-and-closures)
6. [Array Methods: map, filter, reduce and Friends](#6-array-methods-map-filter-reduce-and-friends)
7. [Objects: Destructuring, Spread and Immutable Updates](#7-objects-destructuring-spread-and-immutable-updates)
8. [Modules: import and export](#8-modules-import-and-export)
9. [Promises, async and await](#9-promises-async-and-await)
10. [The Event Loop](#10-the-event-loop)
11. [Testing Your Code With node --test](#11-testing-your-code-with-node---test)
12. [Common Mistakes](#12-common-mistakes)
13. [Terms Explained](#13-terms-explained)
14. [Weekly Build - JavaScript Toolkit](#14-weekly-build---javascript-toolkit)
15. [Interview Questions](#15-interview-questions)
16. [Cheat Sheet](#16-cheat-sheet)

---

## 1. Why This Week Matters

**What is it?** React is a JavaScript library. A React component is just a JavaScript function that returns a description of the screen.

**Why is it needed?** Most "React problems" beginners hit are JavaScript problems in disguise:

| What you see in React | The JavaScript behind it |
|---|---|
| A list renders with `items.map(...)` | Array `map` |
| "State didn't update!" | You changed an object in place instead of making a new one |
| A click handler shows an old value | A closure captured an old variable |
| `0` appears on screen instead of nothing | `count && <List />` with `count = 0` (falsy values) |
| Data loads in `useEffect` | Promises and `async`/`await` |

**How does it work?** This week you write small, pure functions in plain JavaScript files and test them with Node's built-in test runner. No React yet: just the language.

## 2. Running JavaScript Outside the Browser

**What is it?** **Node.js** runs JavaScript on your computer, outside a browser. React's tools (Vite, the test runner, the build) all run on Node.

**How does it work?** Install Node 22 or newer (from nodejs.org, or with a version manager such as `nvm` or `fnm`), then:

```bash
node --version          # v22 or newer
mkdir js-basics && cd js-basics
npm init -y             # creates package.json
```

Add `"type": "module"` to `package.json` so `import`/`export` work in `.js` files. The project for this week:

```json
{
  "name": "js-basics",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "node --test",
    "demo": "node src/demo.js"
  }
}
```

```text
js-basics/
├── package.json
├── src/        values.js  functions.js  arrays.js  objects.js  async.js  demo.js
└── test/       one *.test.js file per src file
```

## 3. Values, Types and Equality

**What is it?** JavaScript has seven **primitive** types (`string`, `number`, `bigint`, `boolean`, `undefined`, `null`, `symbol`) and **objects** (which include arrays and functions).

**Why is it needed?** React compares values to decide whether to re-render, and you will write many `if`s and ternaries in JSX.

**How does it work?**

- `let` declares a variable you can reassign; `const` one you can't. Use `const` by default. (`const` stops reassignment, not changes inside an object: `const user = {}; user.name = 'A'` is allowed.)
- `typeof` tells you the type, with one old bug: `typeof null` is `"object"`.
- `===` (strict equality) compares without converting types. `==` converts first, which gives surprises like `0 == ''` being `true`. **Always use `===` and `!==`.**
- Objects and arrays are compared **by reference**: `{} === {}` is `false`, because they are two different objects. This is the single most important fact for React, which checks "is this the same object as last time?".

```js
// Values, equality and the "is this empty?" questions React code asks all the time.

export function describe(value) {
  if (value === null) return 'null'; // typeof null is "object", a famous old bug
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

// Strict equality (===) never converts types. Loose equality (==) does, so avoid it.
export const looseVsStrict = [
  ['0 == ""', 0 == '', '0 === ""', 0 === ''],
  ['null == undefined', null == undefined, 'null === undefined', null === undefined],
];

// The 8 falsy values. Everything else, including [] and {}, is truthy.
export const falsy = [false, 0, -0, 0n, '', null, undefined, NaN];

// ?? only falls back on null/undefined; || falls back on any falsy value.
export function pageSize(settings) {
  return settings?.pageSize ?? 20;
}
export function pageSizeWithOr(settings) {
  return settings?.pageSize || 20; // bug: a deliberate 0 becomes 20
}

// Template literals and ternaries are how JSX builds text.
export function label(count) {
  return `${count} ${count === 1 ? 'stay' : 'stays'}`;
}
```

## 4. Truthy, Falsy, `??` and `?.`

**What is it?** In a condition, every value counts as either true or false. There are exactly eight **falsy** values: `false`, `0`, `-0`, `0n`, `''`, `null`, `undefined` and `NaN`. Everything else is **truthy**, including `[]`, `{}` and `'0'`.

**Why is it needed?** JSX uses `&&` and ternaries for conditional rendering, and API data is often missing.

**How does it work?**

| Operator | Meaning | Example |
|---|---|---|
| `a && b` | If `a` is falsy, give `a`; otherwise give `b` | `isAdmin && <AdminMenu />` |
| `a \|\| b` | If `a` is truthy, give `a`; otherwise give `b` | `name \|\| 'Guest'` |
| `a ?? b` | If `a` is `null` or `undefined`, give `b`; otherwise give `a` | `settings.pageSize ?? 20` |
| `a?.b` | Read `b` only if `a` is not `null`/`undefined`; otherwise give `undefined` | `user?.address?.city` |

The difference between `||` and `??` matters when `0` or `''` is a real value: `pageSizeWithOr({ pageSize: 0 })` returns `20`, which is a bug. `pageSize({ pageSize: 0 })` correctly returns `0`.

## 5. Functions and Closures

**What is it?** A function is a value. You can store it in a variable, pass it to another function, and return it. **Arrow functions** (`(a, b) => a + b`) are the short form used everywhere in React.

A **closure** is a function together with the variables it could see when it was created. The function keeps those variables alive even after the outer function has returned.

**Why is it needed?** Every event handler in React is a closure. Hooks like `useState` and `useEffect` only make sense once closures do. The famous "stale state" bug is a closure that captured an old value.

**How does it work?**

```js
// Functions are values: you can store them, pass them and return them.

export const add = (a, b = 0) => a + b; // arrow function with a default parameter

// A closure: the inner function keeps access to `count` after makeCounter returns.
// React hooks work the same way: each render's handlers "close over" that render's state.
export function makeCounter(start = 0) {
  let count = start;
  return {
    increment: () => ++count,
    current: () => count,
  };
}

export function once(fn) {
  let called = false;
  let result;
  return (...args) => {
    if (!called) {
      called = true;
      result = fn(...args);
    }
    return result;
  };
}

// Debounce: wait until calls stop for `ms` before running. Used for search boxes.
export function debounce(fn, ms) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

// The "stale closure" trap, in plain JS. Each handler captured the value from when it was made.
export function staleClosureDemo() {
  const handlers = [];
  for (let i = 0; i < 3; i++) {
    handlers.push(() => i); // `let` gives each loop pass its own `i`
  }
  return handlers.map((h) => h());
}
```

- `makeCounter` returns two functions that share a private `count`. Nobody else can touch it.
- `once` and `debounce` are **higher-order functions**: they take a function and return a new one. React's `memo` and your own custom hooks use the same idea.
- `staleClosureDemo` returns `[0, 1, 2]` because `let` creates a fresh `i` for each loop pass. With the old `var` it would return `[3, 3, 3]`. In React, each render is like a loop pass: handlers see the state of the render that created them.

## 6. Array Methods: map, filter, reduce and Friends

**What is it?** Methods that take a function and apply it to every item, returning a **new** value without changing the original array.

**Why is it needed?** React renders lists with `map`, filters them with `filter`, and computes totals with `reduce`. Because these don't change the input, they fit React's rule of never mutating state.

**How does it work?**

```js
// The array methods React code uses every day. None of them change the original array.

export const stays = [
  { id: 1, city: 'Goa', price: 1800, rating: 4.2 },
  { id: 2, city: 'Jaipur', price: 2100, rating: 4.5 },
  { id: 3, city: 'Goa', price: 7500, rating: 4.7 },
  { id: 4, city: 'Manali', price: 1500, rating: 4.4 },
];

export const titles = (list) => list.map((s) => `${s.city} #${s.id}`); // map: same length, new values
export const cheap = (list, max) => list.filter((s) => s.price <= max); // filter: fewer items
export const total = (list) => list.reduce((sum, s) => sum + s.price, 0); // reduce: one value
export const findById = (list, id) => list.find((s) => s.id === id); // first match or undefined
export const anyAbove = (list, rating) => list.some((s) => s.rating > rating);
export const allBelow = (list, price) => list.every((s) => s.price < price);

// sort() changes the array in place; toSorted() returns a sorted copy. In React, use the copy.
export const byPrice = (list) => list.toSorted((a, b) => a.price - b.price);

export function groupByCity(list) {
  return Object.groupBy(list, (s) => s.city);
}

export function averageRatingByCity(list) {
  return Object.fromEntries(
    Object.entries(groupByCity(list)).map(([city, items]) => [
      city,
      Math.round((items.reduce((sum, s) => sum + s.rating, 0) / items.length) * 100) / 100,
    ]),
  );
}
```

| Method | Returns | Use it for |
|---|---|---|
| `map(fn)` | New array, same length | Turning data into JSX: `stays.map(s => <Card key={s.id} stay={s} />)` |
| `filter(fn)` | New array, maybe shorter | Search results, removing an item from state |
| `reduce(fn, start)` | One value | Totals, counts, building an object |
| `find(fn)` | First match or `undefined` | Look up one item by id |
| `some(fn)` / `every(fn)` | `true`/`false` | "Is anything selected?" / "Are all fields valid?" |
| `toSorted(fn)` | Sorted **copy** | Sorting state (plain `sort` changes the array in place) |
| `Object.groupBy(list, fn)` | Object of arrays | Grouping by category |

`sort`, `reverse`, `splice` and `push` **change** the array. In React state use `toSorted`, `toReversed`, `toSpliced` and `[...list, item]` instead.

## 7. Objects: Destructuring, Spread and Immutable Updates

**What is it?**
- **Destructuring** pulls values out of objects and arrays into variables: `const { title, city } = stay`, `const [first, second] = list`.
- **Spread** (`...`) copies the properties of one object (or items of one array) into a new one: `{ ...user, name: 'Ravi' }`.
- **Rest** collects "everything else": `const { id, ...others } = stay`.

**Why is it needed?** React components receive their inputs as one object (props), which you destructure. React state must be **replaced, not changed**: you make a new object with the change, and React sees a new reference and re-renders.

**How does it work?**

```js
// Destructuring, spread and immutable updates: the grammar of React state.

export function summary({ title, city = 'Unknown', ...rest }) {
  // Destructure what you need; `rest` collects the remaining properties.
  return { heading: `${title}, ${city}`, extraFields: Object.keys(rest) };
}

// Never change state objects in place. Build a new object with the change.
export function rename(user, name) {
  return { ...user, name };
}

export function addTag(stay, tag) {
  return { ...stay, tags: [...stay.tags, tag] };
}

export function removeTag(stay, tag) {
  return { ...stay, tags: stay.tags.filter((t) => t !== tag) };
}

// Nested update: copy every level you pass through.
export function setCityName(state, id, name) {
  return {
    ...state,
    cities: state.cities.map((c) => (c.id === id ? { ...c, name } : c)),
  };
}

// Spread copies are shallow. structuredClone makes a deep copy.
export function shallowVsDeep(original) {
  const shallow = { ...original };
  const deep = structuredClone(original);
  return { shallow, deep };
}
```

Rules for immutable updates:
- Change a field: `{ ...obj, field: value }`
- Add to an array: `[...list, item]`
- Remove from an array: `list.filter(x => x.id !== id)`
- Change one item: `list.map(x => x.id === id ? { ...x, done: true } : x)`
- Nested data: copy every level on the path to the change, and nothing else. In `setCityName`, the untouched city is still the same object, so React can skip it.

Spread is **shallow**: nested objects are shared, not copied. `structuredClone` makes a full deep copy when you really need one.

## 8. Modules: import and export

**What is it?** Each file is a **module** with its own scope. You choose what to share with `export` and what to use with `import`.

```js
// named exports: any number per file, imported by name in braces
export const add = (a, b) => a + b;
import { add } from './functions.js';

// default export: one per file, imported with any name
export default function App() {}
import App from './App.jsx';

// rename on import
import { add as sum } from './functions.js';
```

**Why is it needed?** A React app is hundreds of small modules: one component per file is the usual style.

In Node you must write the `.js` extension in imports. Vite lets you leave it out, but writing it is never wrong.

## 9. Promises, async and await

**What is it?** A **promise** is a value that isn't ready yet: the result of a network request, a timer or a file read. It ends up either **fulfilled** (with a value) or **rejected** (with an error).

`async` functions always return a promise. Inside them, `await` pauses that function until a promise settles, without freezing the rest of the program.

**Why is it needed?** Every call from React to a server is asynchronous. Week 7 builds data fetching on exactly these tools.

**How does it work?**

```js
// Promises and async/await: how React apps talk to servers.

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function fakeFetch(value, { ms = 10, fail = false } = {}) {
  await sleep(ms);
  if (fail) throw new Error(`failed: ${value}`);
  return value;
}

// Run requests at the same time and wait for all of them. One failure rejects the whole thing.
export function loadAll(values) {
  return Promise.all(values.map((v) => fakeFetch(v)));
}

// allSettled never rejects: you get a status for each request.
export async function loadSome(requests) {
  const results = await Promise.allSettled(requests);
  return results.map((r) => (r.status === 'fulfilled' ? r.value : `error: ${r.reason.message}`));
}

// Give up if a promise takes too long.
export function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// Try again a few times, waiting longer each time.
export async function retry(fn, { attempts = 3, delayMs = 5 } = {}) {
  let lastError;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn(i + 1);
    } catch (error) {
      lastError = error;
      await sleep(delayMs * 2 ** i);
    }
  }
  throw lastError;
}

// The event loop decides the order: sync code, then microtasks (promises), then timers.
export async function eventLoopOrder() {
  const order = [];
  setTimeout(() => order.push('timeout'), 0);
  Promise.resolve().then(() => order.push('promise'));
  order.push('sync');
  await sleep(5);
  return order;
}
```

| Tool | Use it when |
|---|---|
| `await p` inside `try`/`catch` | One request; handle its error |
| `Promise.all([...])` | Several independent requests at once; fail if any fails |
| `Promise.allSettled([...])` | Several requests; show what worked and what didn't |
| `Promise.race([...])` | First one wins: timeouts |
| A loop with `await` and growing delays | Retrying a flaky request |

A common bug is `await`ing in a loop when the requests don't depend on each other. Three 10 ms requests one after another take 30 ms; with `Promise.all` they take about 10 ms. The test in section 11 checks exactly that.

## 10. The Event Loop

**What is it?** JavaScript runs one piece of code at a time on a single thread. The **event loop** decides what runs next:

1. All the ordinary (synchronous) code currently running.
2. Then all **microtasks**: promise callbacks (`.then`, code after `await`).
3. Then the next **task**: a timer, a click, a network response.

**Why is it needed?** It explains why `setTimeout(fn, 0)` doesn't run "now", why long loops freeze the page, and why React batches several state updates into one render.

`eventLoopOrder()` above returns `['sync', 'promise', 'timeout']`, even though the timer was created first.

```mermaid
flowchart LR
    A["Run synchronous code"] --> B{"Microtasks waiting?"}
    B -- yes --> C["Run all promise callbacks"] --> B
    B -- no --> D["Browser may repaint"] --> E["Take next task:<br/>timer, click, network"] --> A
```

## 11. Testing Your Code With node --test

**What is it?** Node has a built-in test runner (`node --test`) and assertion library (`node:assert`). It finds files ending in `.test.js` and runs them.

**Why is it needed?** Tests prove that your functions do what you think. From week 8 you test React components the same way, with Vitest.

**How does it work?**

```js
import assert from 'node:assert/strict';
import { test, mock } from 'node:test';
import { add, debounce, makeCounter, once, staleClosureDemo } from '../src/functions.js';

test('default parameters', () => {
  assert.equal(add(2), 2);
  assert.equal(add(2, 3), 5);
});

test('closures keep their own private state', () => {
  const a = makeCounter();
  const b = makeCounter(10);
  a.increment();
  a.increment();
  b.increment();
  assert.equal(a.current(), 2);
  assert.equal(b.current(), 11);
});

test('once runs the function a single time', () => {
  let runs = 0;
  const init = once(() => ++runs);
  init();
  init();
  assert.equal(runs, 1);
});

test('debounce only runs after calls stop', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const seen = [];
  const search = debounce((q) => seen.push(q), 300);
  search('g');
  search('go');
  search('goa');
  mock.timers.tick(299);
  assert.deepEqual(seen, []);
  mock.timers.tick(1);
  assert.deepEqual(seen, ['goa']);
  mock.timers.reset();
});

test('each loop pass captures its own value with let', () => {
  assert.deepEqual(staleClosureDemo(), [0, 1, 2]);
});
```

`mock.timers` fakes time, so the debounce test runs instantly instead of waiting 300 ms.

The other test files:

```js
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addTag, removeTag, rename, setCityName, shallowVsDeep, summary } from '../src/objects.js';

test('destructuring with defaults and rest', () => {
  assert.deepEqual(summary({ title: 'Loft', price: 10, rating: 4 }), { heading: 'Loft, Unknown', extraFields: ['price', 'rating'] });
});

test('updates return new objects and leave the old ones unchanged', () => {
  const user = { id: 1, name: 'Asha' };
  const renamed = rename(user, 'Ravi');
  assert.notEqual(renamed, user);
  assert.equal(user.name, 'Asha');

  const stay = { id: 1, tags: ['wifi'] };
  const tagged = addTag(stay, 'pool');
  assert.deepEqual(tagged.tags, ['wifi', 'pool']);
  assert.deepEqual(stay.tags, ['wifi']);
  assert.deepEqual(removeTag(tagged, 'wifi').tags, ['pool']);
});

test('nested updates copy only the path that changed', () => {
  const state = { cities: [{ id: 1, name: 'Goa' }, { id: 2, name: 'Pune' }] };
  const next = setCityName(state, 2, 'Mumbai');
  assert.equal(next.cities[1].name, 'Mumbai');
  assert.equal(next.cities[0], state.cities[0]); // untouched item is the same object
  assert.notEqual(next.cities, state.cities);
});

test('spread is shallow, structuredClone is deep', () => {
  const original = { address: { city: 'Goa' } };
  const { shallow, deep } = shallowVsDeep(original);
  original.address.city = 'Pune';
  assert.equal(shallow.address.city, 'Pune');
  assert.equal(deep.address.city, 'Goa');
});
```

```js
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eventLoopOrder, fakeFetch, loadAll, loadSome, retry, sleep, withTimeout } from '../src/async.js';

test('Promise.all runs requests together', async () => {
  const started = Date.now();
  assert.deepEqual(await loadAll(['a', 'b', 'c']), ['a', 'b', 'c']);
  assert.ok(Date.now() - started < 25, 'three 10 ms requests should take about 10 ms, not 30');
});

test('Promise.allSettled reports each result', async () => {
  assert.deepEqual(await loadSome([fakeFetch('ok'), fakeFetch('x', { fail: true })]), ['ok', 'error: failed: x']);
});

test('withTimeout rejects slow promises', async () => {
  assert.equal(await withTimeout(fakeFetch('fast', { ms: 5 }), 50), 'fast');
  await assert.rejects(withTimeout(sleep(100), 20), /timed out after 20 ms/);
});

test('retry succeeds on a later attempt, or rethrows the last error', async () => {
  assert.equal(await retry(async (n) => (n < 3 ? Promise.reject(new Error(`try ${n}`)) : 'third time')), 'third time');
  await assert.rejects(retry(async (n) => Promise.reject(new Error(`try ${n}`)), { attempts: 2 }), /try 2/);
});

test('sync code, then promises, then timers', async () => {
  assert.deepEqual(await eventLoopOrder(), ['sync', 'promise', 'timeout']);
});
```

Run them:

```bash
npm test
```

```text
# tests 23
# pass 23
# fail 0
```

And the demo script (`npm run demo`):

```text
Loose vs strict: [
  [ '0 == ""', true, '0 === ""', false ],
  [ 'null == undefined', true, 'null === undefined', false ]
]
pageSize({ pageSize: 0 }) with ??: 0 with ||: 20
Cheapest first: [ 1500, 1800, 2100, 7500 ]
Average rating by city: { Goa: 4.45, Jaipur: 4.5, Manali: 4.4 }
Event loop order: [ 'sync', 'promise', 'timeout' ]
```

## 12. Common Mistakes

| Mistake | What happens | Fix |
|---|---|---|
| Using `==` | `0 == ''` is `true`, `null == undefined` is `true` | Always `===` |
| `count && <X />` with `count = 0` | `0` is shown on screen | `count > 0 && <X />` |
| `list.sort()` on state | Original array changed; React may not re-render | `list.toSorted()` or `[...list].sort()` |
| `user.name = 'Ravi'` then "save" it | Same object reference: React sees no change | `{ ...user, name: 'Ravi' }` |
| Thinking spread is a deep copy | Nested objects are still shared | Copy each level, or `structuredClone` |
| Forgetting `await` | You get a `Promise` object instead of data | `const data = await load()` |
| `await` in a loop for independent requests | Slow: one after another | `await Promise.all(items.map(load))` |
| `async` function with no `try`/`catch` | Unhandled rejection, silent failure | Catch where you can show the error |
| Using `var` | Function-scoped, shared across loop passes | `const`, or `let` when it must change |

## 13. Terms Explained

| Term | Meaning |
|---|---|
| Primitive | A simple value: string, number, bigint, boolean, undefined, null, symbol |
| Reference | What a variable holds for an object: where the object lives, not a copy of it |
| Truthy / falsy | How a value behaves in a condition |
| Nullish | `null` or `undefined` |
| Arrow function | `(args) => result`: short function syntax |
| Higher-order function | A function that takes or returns a function |
| Closure | A function plus the variables it captured when created |
| Pure function | Same inputs always give the same output, and nothing outside changes |
| Immutable update | Making a new object/array with the change instead of editing the old one |
| Destructuring | `const { a, b } = obj` / `const [x, y] = arr` |
| Spread / rest | `...` to copy into, or collect the remaining items |
| Module | A file with its own scope that exports and imports values |
| Promise | A placeholder for a value that arrives later, or an error |
| `async` / `await` | Syntax for writing promise code that reads top to bottom |
| Microtask | A promise callback; runs before the next timer or event |
| Event loop | The cycle that picks the next piece of code to run |

## 14. Weekly Build - JavaScript Toolkit

Create the `js-basics` project yourself, then add these functions with tests:

1. `uniqueCities(stays)`: sorted list of cities with no duplicates (hint: `new Set`).
2. `toggleId(ids, id)`: removes `id` if present, adds it if not, never changes the input (you'll reuse this for favourites in week 5).
3. `paginate(list, page, size)`: returns `{ items, totalPages }`.
4. `throttle(fn, ms)`: runs at most once every `ms`, unlike debounce, which waits for calls to stop.
5. `fetchJson(url)` using the real `fetch`: throws an `Error` with the status code when `res.ok` is false. Test it against `https://jsonplaceholder.typicode.com/todos/1`.

**Checklist:**
- [ ] No function changes its arguments (test it: compare the input before and after)
- [ ] Every function has at least two tests, one for an edge case (empty list, zero, missing value)
- [ ] `npm test` is green
- [ ] You can explain why `staleClosureDemo` returns `[0, 1, 2]`, and what `var` would change

## 15. Interview Questions

1. **`==` vs `===`?** `===` compares value and type with no conversion. `==` converts types first. Use `===`.
2. **What are the falsy values?** `false`, `0`, `-0`, `0n`, `''`, `null`, `undefined`, `NaN`.
3. **`??` vs `||`?** `??` falls back only on `null`/`undefined`; `||` on any falsy value, including `0` and `''`.
4. **What is a closure?** A function that remembers the variables of the scope where it was created, even after that scope has finished.
5. **`let` vs `const` vs `var`?** `const` can't be reassigned, `let` can; both are block-scoped. `var` is function-scoped and hoisted; avoid it.
6. **`map` vs `forEach`?** `map` returns a new array of results; `forEach` returns nothing and is used only for side effects.
7. **Why does React care about immutability?** It decides what changed by comparing references. A mutated object keeps the same reference, so the change can be missed.
8. **Is spread a deep copy?** No, it's shallow. Nested objects are shared.
9. **What does `async` return?** Always a promise. A `return x` fulfils it with `x`; a `throw` rejects it.
10. **In what order do a `setTimeout(0)` and a resolved promise's `.then` run?** The promise callback first (microtask), then the timer (task).

## 16. Cheat Sheet

```text
VARIABLES   const by default, let if reassigned, never var
EQUALITY    === !==     objects compare by reference: {} !== {}
FALSY       false 0 -0 0n '' null undefined NaN        ([] and {} are truthy)
OPERATORS   a && b   a || b   a ?? b   a?.b   a?.[k]   fn?.()
FUNCTIONS   const f = (a, b = 1) => a + b      (...args) => {}      closures capture variables
ARRAYS      map filter reduce find some every includes   toSorted toReversed   [...a, x]
OBJECTS     const { a, b = 2, ...rest } = obj    { ...obj, a: 1 }    structuredClone(obj)
UPDATES     add [...l, x]   remove l.filter(i => i.id !== id)   change l.map(i => i.id === id ? {...i, v} : i)
MODULES     export const x / export default X     import X, { x } from './file.js'
ASYNC       async/await + try/catch   Promise.all  allSettled  race   fetch -> check res.ok
ORDER       sync code -> microtasks (promises) -> tasks (timers, events)
TEST        node --test     import assert from 'node:assert/strict'     mock.timers
```
