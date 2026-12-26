---
mdx:
  format: md
---

# Week 2 - Your First React App

> **Goal of this week:** understand what React is and why it exists, create a project with Vite, learn JSX, split a page into components, pass data with props, and style it with Tailwind CSS.
>
> **Prerequisites:** [Week 1](01_Week_1_JavaScript_for_React.md): arrow functions, `map`, destructuring, modules.
>
> Previous: [Week 1 - JavaScript for React](01_Week_1_JavaScript_for_React.md) · Next: [Week 3 - State, Props and Events](03_Week_3_State_Props_and_Events.md)

## Table of Contents
1. [What React Is](#1-what-react-is)
2. [React From a Script Tag](#2-react-from-a-script-tag)
3. [Why Bundlers and Vite](#3-why-bundlers-and-vite)
4. [Creating the Project](#4-creating-the-project)
5. [How the App Starts](#5-how-the-app-starts)
6. [JSX](#6-jsx)
7. [Components](#7-components)
8. [Props](#8-props)
9. [Rendering Lists and Conditions](#9-rendering-lists-and-conditions)
10. [Styling: CSS, CSS Modules and Tailwind](#10-styling-css-css-modules-and-tailwind)
11. [The First Real Component: StayCard](#11-the-first-real-component-staycard)
12. [Common Mistakes](#12-common-mistakes)
13. [Terms Explained](#13-terms-explained)
14. [Weekly Build - Static Stays Page](#14-weekly-build---static-stays-page)
15. [Interview Questions](#15-interview-questions)
16. [Cheat Sheet](#16-cheat-sheet)

---

## 1. What React Is

**What is it?** React is a JavaScript library for building user interfaces out of **components**: small, reusable functions that each describe one piece of the screen.

**Why is it needed?** Without React, you update the page by hand: find an element, change its text, add a class, remove a child. With many pieces of data that change, keeping the screen in sync becomes the hardest part of the app.

React flips this around. You describe **what the screen should look like for the current data**, and React works out what to change in the real page.

```text
Without React (imperative):  "find #count, set its text to 3, show #badge, add class 'active'"
With React (declarative):    "the screen is <Badge count={3} active />"; React does the DOM work
```

**How does it work?**
1. Your components return **React elements**: plain objects that describe the UI.
2. React keeps that description (the "virtual DOM") and turns it into real DOM nodes.
3. When data changes, your components run again and return a new description.
4. React compares old and new (this is called **reconciliation**) and changes only the DOM nodes that differ.

```mermaid
flowchart LR
    D["Data<br/>(props, state)"] --> C["Component<br/>function"]
    C --> E["React elements<br/>(a description)"]
    E --> R["React compares with<br/>the last description"]
    R --> DOM["Updates only the<br/>changed DOM nodes"]
```

React only draws the UI. Routing, data fetching and forms come from other libraries you add in later weeks. Frameworks such as **Next.js** (expert course) bundle those choices for you.

## 2. React From a Script Tag

**What is it?** The smallest possible React page: no installs, React loaded from a CDN.

```html
<!doctype html>
<html>
  <body>
    <div id="root"></div>
    <script type="module">
      import { createElement as h } from 'https://esm.sh/react@19';
      import { createRoot } from 'https://esm.sh/react-dom@19/client';

      function Hello({ name }) {
        return h('h1', null, `Hello, ${name}`);
      }
      createRoot(document.getElementById('root')).render(h(Hello, { name: 'React' }));
    </script>
  </body>
</html>
```

**Why look at it?** It shows there is no magic: a component is a function, and `createElement(type, props, ...children)` builds the description. JSX, which you will use from now on, is only nicer syntax for `createElement`.

**Why not build apps this way?** No JSX (browsers can't read it), no TypeScript, no npm packages without a CDN, every file a separate request, and nothing is minified. A bundler fixes all of that.

## 3. Why Bundlers and Vite

**What is it?** A **bundler** takes your many source files and npm packages, converts what browsers can't read (JSX, TypeScript), and outputs a few optimised files for production.

**Why is it needed?**
- Browsers don't understand JSX or TypeScript.
- Real apps have hundreds of files and packages; loading each one separately is slow.
- Production code should be minified, and split into chunks so each page loads only what it needs.

**How does it work?** **Vite** is the standard tool for React apps that don't need a server framework:

| Mode | What Vite does |
|---|---|
| `npm run dev` | Starts a dev server. Serves your files as native ES modules, converting JSX on the fly. Edits show up instantly without a full reload (**Hot Module Replacement**). |
| `npm run build` | Bundles, minifies and splits the app into `dist/`. These are plain static files you can host anywhere. |
| `npm run preview` | Serves `dist/` locally to check the production build. |

You may see Create React App (`create-react-app`) in older tutorials. It is deprecated; use Vite (or a framework such as Next.js).

## 4. Creating the Project

```bash
npm create vite@latest stays-finder -- --template react
cd stays-finder
npm install
npm run dev
```

Open the URL it prints (usually `http://localhost:5173`). Edit `src/App.jsx`, save, and watch the page update.

Add Tailwind CSS, a utility-first CSS framework (section 10):

```bash
npm install -D tailwindcss @tailwindcss/vite
```

This course's project ends up with this `package.json`; you add the other packages week by week:

```json
{
  "name": "stays-finder",
  "private": true,
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "api": "node server/mock-api.js",
    "build": "vite build",
    "preview": "vite preview",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "dependencies": {
    "@hookform/resolvers": "^7.0.29",
    "@tanstack/react-query": "^5.108.10",
    "axios": "^1.23.0",
    "react": "^19.3.1",
    "react-dom": "^19.3.1",
    "react-hook-form": "^7.94.0",
    "react-router": "^8.5.5",
    "zod": "^4.6.7"
  },
  "devDependencies": {
    "@tailwindcss/vite": "^4.3.5",
    "@testing-library/jest-dom": "^8.0.0",
    "@testing-library/react": "^16.3.3",
    "@testing-library/user-event": "^14.6.15",
    "@vitejs/plugin-react": "^6.4.0",
    "jsdom": "^31.3.0",
    "msw": "^3.0.13",
    "tailwindcss": "^4.3.5",
    "vite": "^8.4.6",
    "vitest": "^5.1.2"
  }
}
```

And `vite.config.js`. The `proxy` part is for week 7 and the `test` part for week 8:

```js
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // During `npm run dev`, requests to /api go to the mock API on port 4000.
    proxy: { '/api': 'http://localhost:4000' },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.js',
  },
});
```

The layout of the finished project:

```text
stays-finder/
├── index.html            the one HTML page
├── vite.config.js
├── server/               a small mock API (week 7)
└── src/
    ├── main.jsx          entry point: mounts React
    ├── App.jsx           providers and the router
    ├── routes.jsx        which URL shows which page (week 6)
    ├── index.css         imports Tailwind
    ├── components/       reusable pieces: StayCard, SearchFilters, ErrorBoundary
    ├── pages/            one component per screen
    ├── forms/            booking form and its validation rules (week 4)
    ├── hooks/            custom hooks (week 5)
    ├── api/              talking to the server (week 7)
    ├── auth/             pretend sign-in for protected pages (week 6)
    ├── lib/              plain functions: prices, formatting
    └── test/             test setup (week 8)
```

## 5. How the App Starts

**`index.html`** is the only HTML page. It has an empty `<div id="root">` and loads `main.jsx`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Stays Finder</title>
  </head>
  <body class="bg-slate-50 text-slate-900">
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>
```

**`main.jsx`** finds that div and tells React to render `<App />` into it:

```jsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './index.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
```

- `createRoot(element)` makes a React root that owns everything inside the element.
- `.render(<App />)` draws the app.
- `<StrictMode>` is a development-only helper. It runs components and effects twice to expose bugs that would otherwise hide. It does nothing in production.
- `import './index.css'` lets Vite include the CSS. With Tailwind v4 the whole file is one line:

```css
@import "tailwindcss";
```

## 6. JSX

**What is it?** JSX is HTML-like syntax inside JavaScript. The build turns `<h1 className="title">Hi</h1>` into `jsx('h1', { className: 'title', children: 'Hi' })`.

**Why is it needed?** UI code is easier to read when it looks like the UI it produces.

**How does it work?** The rules:

| Rule | Example |
|---|---|
| One root element per return (use a fragment `<>...</>` to avoid an extra div) | `return <><Header /><Main /></>` |
| Close every tag | `<img />`, `<input />`, `<br />` |
| `className`, not `class`; `htmlFor`, not `for` | `<label htmlFor="city" className="text-sm">` |
| Attributes in camelCase | `onClick`, `tabIndex`, `aria-label` and `data-*` stay as in HTML |
| `{ }` holds any JavaScript **expression** | `<p>{stay.price * nights}</p>` |
| No `if`/`for` statements inside `{}`: use ternaries, `&&` and `map` | `{isOpen ? <Menu /> : null}` |
| `style` takes an object | `<div style={{ marginTop: 8 }}>` |
| Comments go in braces | `{/* note */}` |

JSX escapes text by default: `<p>{userInput}</p>` can't inject HTML, which protects you from XSS (cross-site scripting). Only `dangerouslySetInnerHTML` skips that.

## 7. Components

**What is it?** A component is a function whose name starts with a **capital letter** and which returns JSX.

```jsx
function Greeting() {
  return <h1>Find your next stay</h1>;
}

export default function App() {
  return (
    <main>
      <Greeting />
      <Greeting />
    </main>
  );
}
```

**Why is it needed?** Components let you build a page from small parts, reuse them, and reason about one part at a time.

**How does it work?**
- The capital letter matters: `<greeting />` would be treated as an HTML tag.
- A component must be **pure** during rendering: same inputs, same JSX, and no side effects such as changing variables outside it, fetching data or touching the DOM. Side effects belong in event handlers (week 3) and effects (week 5).
- Never define a component inside another component. It gets a new identity on every render, so React throws away its DOM and state every time.
- One component per file, named after the component, is the usual convention.

## 8. Props

**What is it?** **Props** (properties) are the inputs of a component, written like HTML attributes. React passes them to your function as one object, which you usually destructure.

```jsx
function Price({ amount, currency = 'INR' }) {
  return <span>{amount} {currency}</span>;
}

<Price amount={3200} />            // numbers and other values go in {}
<Price amount={3200} currency="USD" />
```

**Why is it needed?** Props make components reusable: the same `StayCard` shows any stay.

**How does it work?**
- Props flow **one way**: from parent to child. A child never changes its props.
- Anything can be a prop: strings, numbers, objects, arrays, functions and JSX.
- `children` is a special prop: whatever you put between the opening and closing tags.

```jsx
function Card({ title, children }) {
  return (
    <section className="rounded border p-4">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

<Card title="Amenities">
  <p>wifi, kitchen</p>
</Card>
```

## 9. Rendering Lists and Conditions

**Lists:** use `map` to turn an array of data into an array of elements. Give each element a **`key`**: a stable, unique id among its siblings.

```jsx
<ul>
  {stay.amenities.map((a) => (
    <li key={a}>{a}</li>
  ))}
</ul>
```

**Why keys?** When the list changes, React matches old and new items by key. A stable key keeps each item's DOM and state with the right item. Using the array index as the key breaks this when items are added, removed or reordered: state moves to the wrong item.

**Conditions:**

```jsx
{isFavorite ? 'Saved' : 'Save'}                 // either/or
{stay.amenities.length > 0 && <ul>...</ul>}     // show or nothing (compare, so 0 isn't rendered)
if (!stay) return <p>Loading...</p>;            // early return before the main JSX
```

## 10. Styling: CSS, CSS Modules and Tailwind

| Approach | How | Good for |
|---|---|---|
| Plain CSS file | `import './App.css'`, `className="card"` | Small apps; global styles |
| CSS Modules | `Card.module.css`, `import s from './Card.module.css'`, `className={s.card}` | Class names scoped to one component automatically |
| Inline `style` | `style={{ width: pct + '%' }}` | Values computed at runtime |
| **Tailwind CSS** | Utility classes: `className="rounded border p-4 shadow-sm"` | Fast styling without naming things; used in this course |

**How Tailwind works:** each class does one small thing (`p-4` is padding 1rem, `text-slate-600` a grey text colour, `sm:grid-cols-2` two columns from the small breakpoint up). Tailwind v4 scans your files and generates CSS only for the classes you actually use. Setup is the Vite plugin plus `@import "tailwindcss";`, with no config file needed.

Conditional classes are just string building:

```jsx
className={`rounded px-2 py-1 ${isFavorite ? 'bg-rose-600 text-white' : 'bg-slate-100'}`}
```

## 11. The First Real Component: StayCard

This is the card the app uses for every stay. Some parts come later (the `Link` in week 6 and `memo` in week 5), but you can already read it:

```jsx
import { memo } from 'react';
import { Link } from 'react-router';
import { formatInr } from '../lib/price.js';

// memo: skip re-rendering when the props are the same as last time.
function StayCard({ stay, isFavorite, onToggleFavorite }) {
  return (
    <article className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-lg font-semibold">
          <Link to={`/stays/${stay.id}`} className="hover:underline">
            {stay.title}
          </Link>
        </h3>
        <button
          type="button"
          aria-pressed={isFavorite}
          aria-label={isFavorite ? `Remove ${stay.title} from favourites` : `Save ${stay.title} to favourites`}
          onClick={() => onToggleFavorite(stay.id)}
          className={`rounded px-2 py-1 text-sm ${isFavorite ? 'bg-rose-600 text-white' : 'bg-slate-100'}`}
        >
          {isFavorite ? 'Saved' : 'Save'}
        </button>
      </div>
      <p className="text-slate-600">{stay.city}</p>
      <p>
        <span className="font-semibold">{formatInr(stay.pricePerNight)}</span> / night
        <span className="ml-3 text-slate-600">Rating {stay.rating}</span>
      </p>
      {stay.amenities.length > 0 && (
        <ul className="flex flex-wrap gap-1">
          {stay.amenities.map((a) => (
            <li key={a} className="rounded bg-slate-100 px-2 text-xs">
              {a}
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

export default memo(StayCard);
```

And the helper that formats prices, a plain function that is easy to test:

```js
// Pure functions: no React here, so they are easy to test.
const DAY_MS = 24 * 60 * 60 * 1000;

export function nightsBetween(checkIn, checkOut) {
  if (!checkIn || !checkOut) return 0;
  const diff = (new Date(checkOut) - new Date(checkIn)) / DAY_MS;
  return Number.isFinite(diff) && diff > 0 ? Math.round(diff) : 0;
}

export function bookingTotal(pricePerNight, nights) {
  const base = pricePerNight * nights;
  const serviceFee = Math.round(base * 0.1);
  return { base, serviceFee, total: base + serviceFee };
}

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
export const formatInr = (amount) => inr.format(amount);
```

The sample data lives in `server/data.js`. In week 2 you can import it directly; in week 7 it moves behind an API:

```js
// Sample data shared by the mock API (server/mock-api.js) and the tests (src/test/handlers.js).
export const stays = [
  { id: 1, title: 'Lakeview Cabin', city: 'Udaipur', pricePerNight: 3200, rating: 4.8, maxGuests: 4, amenities: ['wifi', 'kitchen', 'parking'] },
  { id: 2, title: 'Old Town Loft', city: 'Jaipur', pricePerNight: 2100, rating: 4.5, maxGuests: 2, amenities: ['wifi', 'ac'] },
  { id: 3, title: 'Tea Garden Cottage', city: 'Munnar', pricePerNight: 2800, rating: 4.9, maxGuests: 5, amenities: ['kitchen', 'parking', 'garden'] },
  { id: 4, title: 'Beach Hut', city: 'Goa', pricePerNight: 1800, rating: 4.2, maxGuests: 3, amenities: ['wifi', 'beach access'] },
  { id: 5, title: 'Sea Breeze Villa', city: 'Goa', pricePerNight: 7500, rating: 4.7, maxGuests: 8, amenities: ['wifi', 'pool', 'kitchen', 'ac'] },
  { id: 6, title: 'Pine Ridge Homestay', city: 'Manali', pricePerNight: 1500, rating: 4.4, maxGuests: 4, amenities: ['kitchen', 'heater'] },
  { id: 7, title: 'River Camp', city: 'Rishikesh', pricePerNight: 1200, rating: 4.1, maxGuests: 2, amenities: ['parking'] },
  { id: 8, title: 'Heritage Haveli Room', city: 'Jaipur', pricePerNight: 4100, rating: 4.6, maxGuests: 3, amenities: ['wifi', 'ac', 'breakfast'] },
  { id: 9, title: 'Snow View Studio', city: 'Manali', pricePerNight: 2300, rating: 4.3, maxGuests: 2, amenities: ['wifi', 'heater'] },
  { id: 10, title: 'Backwater Houseboat', city: 'Alleppey', pricePerNight: 6200, rating: 4.8, maxGuests: 4, amenities: ['breakfast', 'ac'] },
];

export function searchStays({ city = '', maxPrice, guests } = {}) {
  const q = city.trim().toLowerCase();
  return stays.filter(
    (s) =>
      (!q || s.city.toLowerCase().includes(q) || s.title.toLowerCase().includes(q)) &&
      (maxPrice == null || s.pricePerNight <= maxPrice) &&
      (guests == null || s.maxGuests >= guests),
  );
}

// Returns a list of problems; an empty list means the booking is valid.
export function checkBooking(body) {
  const problems = [];
  const stay = stays.find((s) => s.id === Number(body?.stayId));
  if (!stay) problems.push('Unknown stay');
  if (!body?.name || body.name.trim().length < 2) problems.push('Name is required');
  if (!/^\S+@\S+\.\S+$/.test(body?.email ?? '')) problems.push('A valid email is required');
  if (!(body?.checkIn < body?.checkOut)) problems.push('Check-out must be after check-in');
  if (stay && !(Number(body?.guests) >= 1 && Number(body?.guests) <= stay.maxGuests)) {
    problems.push(`This stay takes 1 to ${stay.maxGuests} guests`);
  }
  return problems;
}
```

A week-2 version of the page, with no state yet, is just a `map`:

```jsx
import { stays } from '../server/data.js';
import StayCard from './components/StayCard.jsx';

export default function App() {
  return (
    <main className="mx-auto grid max-w-5xl gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
      {stays.map((stay) => (
        <StayCard key={stay.id} stay={stay} isFavorite={false} onToggleFavorite={() => {}} />
      ))}
    </main>
  );
}
```

(Until week 6 adds the router, replace the `<Link>` in StayCard with plain text, or `<Link>` will complain that there's no router.)

## 12. Common Mistakes

| Mistake | What happens | Fix |
|---|---|---|
| `class="..."` | Warning, no class applied | `className` |
| Lower-case component name | Treated as an unknown HTML tag | `function StayCard` |
| Returning two siblings | Syntax error | Wrap them in `<>...</>` |
| Missing `key` in a list | Console warning; items can lose state on reorder | `key={item.id}` |
| `key={index}` on a list that changes | State sticks to the wrong row | Use a real id |
| `{count && <List />}` with `count` 0 | Shows "0" | `{count > 0 && <List />}` |
| Defining a component inside another | Its state resets on every render | Move it to the top level of the file |
| Changing props inside a child | Bugs; React may not re-render | Props are read-only; use state (week 3) |
| `onClick={handle()}` | Runs while rendering, not on click | `onClick={handle}` or `onClick={() => handle(id)}` |

## 13. Terms Explained

| Term | Meaning |
|---|---|
| Component | A capitalised function that returns JSX |
| Element | The plain object a component returns, describing what to show |
| JSX | HTML-like syntax that compiles to `jsx()` / `createElement()` calls |
| Props | A component's inputs, passed by its parent, read-only |
| `children` | The prop holding whatever is nested inside a component's tags |
| Fragment | `<>...</>`: groups elements without adding a DOM node |
| Key | A stable id that tells React which list item is which |
| Root | The DOM element React owns (`#root`) |
| Rendering | React calling your component to get its elements |
| Reconciliation | React comparing old and new elements to find what changed |
| Declarative | Describing the result you want, not the steps to get there |
| Bundler | A tool that turns source files and packages into optimised browser files |
| Vite | A fast dev server and bundler |
| HMR | Hot Module Replacement: edits appear without a full page reload |
| Tailwind CSS | A CSS framework of small, single-purpose utility classes |
| StrictMode | A development-only wrapper that double-runs code to expose bugs |

## 14. Weekly Build - Static Stays Page

1. Create the Vite project and add Tailwind.
2. Copy `server/data.js` into your project.
3. Build `Header`, `StayCard` and `StayGrid` components. `StayGrid` takes `stays` as a prop and maps them to cards.
4. Show each stay's title, city, formatted price, rating and amenities.
5. Show "Top rated" on stays rated 4.7 or more, and nothing otherwise.
6. Add a `Footer` with the number of stays (`10 stays`), using the `label` helper from week 1.
7. Run `npm run build` and `npm run preview`, and look at the files in `dist/`.

**Checklist:**
- [ ] No warnings in the browser console (keys!)
- [ ] Each component is in its own file with a default export
- [ ] `StayCard` gets everything through props: no imports of the data inside it
- [ ] The page works at phone width and desktop width (`sm:` and `lg:` classes)

## 15. Interview Questions

1. **What is React?** A library for building UIs from components. You describe the UI for the current data; React updates the DOM to match.
2. **What is the virtual DOM?** The tree of plain objects (elements) your components return. React compares new and old trees and applies the minimum DOM changes.
3. **What is JSX, and does the browser run it?** Syntax that compiles to `jsx()` function calls. Browsers can't run it; the build tool converts it.
4. **Props vs state?** Props are inputs passed in by the parent and are read-only. State is data a component owns and can change (week 3).
5. **Why do lists need keys?** So React can match items between renders and keep each item's DOM and state with the right data.
6. **Why not use the index as a key?** If items are inserted, removed or reordered, indexes move to other items and state follows the wrong one.
7. **Why must components be pure?** React may call them any number of times, in any order (StrictMode calls them twice). Side effects during render cause bugs.
8. **What does Vite do?** Serves source files quickly in development with HMR, and bundles, minifies and splits the code for production.
9. **What is a fragment?** A wrapper that groups children without adding a DOM element.
10. **What is `StrictMode`?** A development-only checker that double-invokes components and effects to surface impure code and missing cleanups.

## 16. Cheat Sheet

```text
CREATE      npm create vite@latest app -- --template react   npm i   npm run dev | build | preview
MOUNT       createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>)
COMPONENT   export default function StayCard({ stay, onSave }) { return <article>...</article> }
JSX         className htmlFor onClick   {expr}   <>...</>   style={{ top: 4 }}   {/* comment */}
LISTS       {items.map(i => <Item key={i.id} item={i} />)}
CONDITIONS  {ok ? <A /> : <B />}   {n > 0 && <A />}   if (!data) return <Spinner />
CHILDREN    function Card({ children }) { return <div>{children}</div> }
TAILWIND    npm i -D tailwindcss @tailwindcss/vite   plugins: [tailwindcss()]   @import "tailwindcss";
            p-4 m-2 flex grid gap-4 rounded border shadow text-sm font-bold sm:grid-cols-2 hover:underline
```
