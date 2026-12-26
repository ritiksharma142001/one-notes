---
mdx:
  format: md
---

# Week 8 - Testing and Capstone

> **Goal of this week:** prove the app works with automated tests: unit tests for logic, component tests with React Testing Library, and full-page tests against a fake API with MSW. Then build for production, ship it, and finish the capstone.
>
> **Prerequisites:** weeks 1-7. The whole Stays Finder app.
>
> Previous: [Week 7 - Talking to APIs](07_Week_7_Talking_to_APIs.md) · Next: [Course index](00_React_Course_Index.md) (then the [expert course](../react-expert-course/00_React_Expert_Course_Index.md))

## Table of Contents
1. [What to Test](#1-what-to-test)
2. [Vitest](#2-vitest)
3. [React Testing Library](#3-react-testing-library)
4. [Finding Elements the Way Users Do](#4-finding-elements-the-way-users-do)
5. [user-event: Typing and Clicking](#5-user-event-typing-and-clicking)
6. [Async UI: findBy and waitFor](#6-async-ui-findby-and-waitfor)
7. [Faking the API With MSW](#7-faking-the-api-with-msw)
8. [Full-Page Tests](#8-full-page-tests)
9. [Do the Tests Catch Bugs?](#9-do-the-tests-catch-bugs)
10. [Building for Production](#10-building-for-production)
11. [Deploying to Netlify](#11-deploying-to-netlify)
12. [The Capstone](#12-the-capstone)
13. [Download the Finished Project](#13-download-the-finished-project)
14. [Common Mistakes](#14-common-mistakes)
15. [Terms Explained](#15-terms-explained)
16. [Interview Questions](#16-interview-questions)
17. [Cheat Sheet](#17-cheat-sheet)
18. [What to Learn Next](#18-what-to-learn-next)

---

## 1. What to Test

| Kind | Tests | Tools | In this project |
|---|---|---|---|
| **Unit** | One function or hook, alone | Vitest | `price.test.js`, `bookingSchema.test.js`, `useDebouncedValue.test.jsx` |
| **Component** | One component, rendered in a fake DOM | Vitest + Testing Library | `StayCard.test.jsx` |
| **Integration** | A whole page: routing, context, data fetching, forms | Testing Library + MSW | `HomePage.test.jsx`, `StayPage.test.jsx`, `routes.test.jsx` |
| **End-to-end** | The real app in a real browser | Playwright, Cypress | Next step after this course |

The guiding idea: **test what the user sees and does, not how the code is written.** A test that clicks "Save" and checks that "Favourites (1)" appears survives any refactor. A test that checks a component's internal state breaks whenever you rename a variable.

## 2. Vitest

**What is it?** A test runner built on Vite. It reads your `vite.config.js`, so JSX, imports and aliases work in tests exactly as in the app. Its API (`describe`, `it`, `expect`, `vi`) is the same as Jest's.

```bash
npm install -D vitest jsdom @testing-library/react @testing-library/user-event @testing-library/jest-dom msw
```

The `test` part of `vite.config.js`:

```js
test: {
  environment: 'jsdom',            // a fake browser DOM in Node
  setupFiles: './src/test/setup.js',
},
```

The scripts in `package.json`: `npm test` runs once (for CI), and `npm run test:watch` re-runs on every save.

A unit test is just function calls and expectations:

```js
import { describe, expect, it } from 'vitest';
import { bookingTotal, formatInr, nightsBetween } from './price.js';

describe('price helpers', () => {
  it('counts nights between two dates', () => {
    expect(nightsBetween('2027-01-10', '2027-01-13')).toBe(3);
  });

  it('returns 0 for missing or reversed dates', () => {
    expect(nightsBetween('', '2027-01-13')).toBe(0);
    expect(nightsBetween('2027-01-13', '2027-01-10')).toBe(0);
  });

  it('adds a 10% service fee', () => {
    expect(bookingTotal(3200, 3)).toEqual({ base: 9600, serviceFee: 960, total: 10560 });
  });

  it('formats rupees the Indian way', () => {
    expect(formatInr(123456)).toBe('₹1,23,456');
  });
});
```

| Matcher | Checks |
|---|---|
| `toBe(x)` | `Object.is` equality (primitives, same reference) |
| `toEqual(x)` | Deep equality of objects and arrays |
| `toHaveBeenCalledWith(...)` | A `vi.fn()` mock was called with these arguments |
| `toBeInTheDocument()`, `toHaveTextContent()`, `toHaveAttribute()`, `toHaveFocus()` | DOM matchers from jest-dom |

## 3. React Testing Library

**What is it?** Functions to render components into the fake DOM and query it like a user would. `render(<StayCard ... />)` mounts the component; `screen` searches the whole document.

```jsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import StayCard from './StayCard.jsx';

const stay = { id: 7, title: 'River Camp', city: 'Rishikesh', pricePerNight: 1200, rating: 4.1, maxGuests: 2, amenities: ['parking'] };

it('shows the stay and reports Save clicks to the parent', async () => {
  const onToggle = vi.fn();
  render(
    <MemoryRouter>
      <StayCard stay={stay} isFavorite={false} onToggleFavorite={onToggle} />
    </MemoryRouter>,
  );
  expect(screen.getByRole('link', { name: 'River Camp' })).toHaveAttribute('href', '/stays/7');
  expect(screen.getByText('₹1,200')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Save River Camp to favourites' }));
  expect(onToggle).toHaveBeenCalledWith(7);
});
```

- `MemoryRouter` is there because `StayCard` contains a `Link`, which needs a router.
- `vi.fn()` makes a **mock function** that records its calls, to check that the card reports clicks to its parent.

The setup file runs before every test file:

```js
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { handlers } from './handlers.js';

export const server = setupServer(...handlers);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  cleanup();
  localStorage.clear();
});
afterAll(() => server.close());
```

- `@testing-library/jest-dom/vitest` adds the DOM matchers.
- `cleanup()` unmounts what each test rendered, and `localStorage.clear()` stops favourites leaking between tests.
- The MSW server (section 7) starts once, and its handlers are reset after each test.

## 4. Finding Elements the Way Users Do

Use queries in this order of preference:

| Query | Finds by | Example |
|---|---|---|
| `getByRole` | Accessible role and name | `getByRole('button', { name: 'Book now' })` |
| `getByLabelText` | The label of a form field | `getByLabelText('Email')` |
| `getByText` | Visible text | `getByText('No stays match these filters.')` |
| `getByTestId` | `data-testid` | Last resort, when nothing visible identifies it |

| Prefix | When nothing matches | When it matches | Use for |
|---|---|---|---|
| `getBy...` | Throws | Returns the element | Things that should be there now |
| `queryBy...` | Returns `null` | Returns the element | Checking something is **absent** |
| `findBy...` | Rejects after a timeout | Resolves | Things that **will** appear (async) |
| `...AllBy...` | | Returns an array | Several matches |

Because the queries use roles and labels, a test failing to find an element often means the app is also hard to use with a screen reader. The project's accessible names (`aria-label="Save Beach Hut to favourites"`, labels around every input) make the tests read like instructions.

## 5. user-event: Typing and Clicking

`@testing-library/user-event` simulates real interactions: a click fires pointer, mouse, focus and click events in order, and typing fires a key event for each character.

```js
await userEvent.type(screen.getByLabelText('City or name'), 'goa');
await userEvent.click(screen.getByRole('button', { name: 'Book now' }));
await userEvent.selectOptions(screen.getByLabelText(/Sort by/), 'price');
await userEvent.clear(input);
await userEvent.keyboard('/');
```

Every call returns a promise: always `await` it.

## 6. Async UI: findBy and waitFor

Data arrives later than the first render. Wait for what the user would wait for:

```js
expect(screen.getByText('Loading stays...')).toBeInTheDocument();   // right away
expect(await screen.findByText('10 stays found')).toBeInTheDocument(); // after the fetch
await waitFor(() => expect(input).toHaveFocus());                    // retry an assertion until it passes
```

`findBy` is `waitFor` + `getBy`. Never use fixed sleeps (`setTimeout(1000)`): they're slow and still flaky.

For code with timers (debounce), use **fake timers** (`vi.useFakeTimers()` and `vi.advanceTimersByTime(300)`), as in week 5's hook test.

## 7. Faking the API With MSW

**What is it?** **Mock Service Worker** intercepts network requests and answers them from handlers you write. In tests it runs in Node (`setupServer`); the same handlers can run in the browser too.

**Why is it needed?** Your components keep using the real `fetch` and Axios code. Nothing in the app is mocked, so the tests also check the URLs, the query strings and the error handling.

```js
import { http, HttpResponse } from 'msw';
import { stays, searchStays, checkBooking } from '../../server/data.js';

// MSW answers fetch/axios calls inside the tests, using the same logic as the mock API.
export const handlers = [
  http.get('*/api/stays', ({ request }) => {
    const p = new URL(request.url).searchParams;
    const num = (k) => (p.has(k) ? Number(p.get(k)) : undefined);
    return HttpResponse.json(searchStays({ city: p.get('city') ?? '', maxPrice: num('maxPrice'), guests: num('guests') }));
  }),
  http.get('*/api/stays/:id', ({ params }) => {
    const stay = stays.find((s) => s.id === Number(params.id));
    return stay ? HttpResponse.json(stay) : HttpResponse.json({ message: 'Stay not found' }, { status: 404 });
  }),
  http.post('*/api/bookings', async ({ request }) => {
    const body = await request.json();
    const problems = checkBooking(body);
    if (problems.length) return HttpResponse.json({ message: problems.join('; ') }, { status: 400 });
    return HttpResponse.json({ id: 42, ...body }, { status: 201 });
  }),
];
```

The handlers reuse `searchStays` and `checkBooking` from `server/data.js`, so the tests and the mock API behave the same.

To test one special case, override a handler inside a test with `server.use(...)`. It's reset after the test:

```js
server.use(http.post('*/api/bookings', () => HttpResponse.json({ message: 'Those dates are taken' }, { status: 409 })));
```

`onUnhandledRequest: 'error'` in the setup makes a test fail if the app calls a URL no handler knows: a typo in a URL can't pass silently.

## 8. Full-Page Tests

These render the real route tree with `renderApp` (week 6): real router, real contexts, real TanStack Query, with only the network faked.

The search page: loading, filtering (with debounce and the URL), sorting, the empty state, favourites that survive a "reload", and the keyboard shortcut:

```jsx
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderApp } from '../test/renderApp.jsx';

const titles = () => screen.getAllByRole('article').map((a) => within(a).getByRole('heading').textContent);

describe('search page', () => {
  it('loads all stays, best rated first', async () => {
    renderApp('/');
    expect(screen.getByText('Loading stays...')).toBeInTheDocument();
    expect(await screen.findByText('10 stays found')).toBeInTheDocument();
    expect(titles()[0]).toBe('Tea Garden Cottage');
  });

  it('filters by city after the user stops typing, and puts the filter in the URL', async () => {
    const { router } = renderApp('/');
    await screen.findByText('10 stays found');
    await userEvent.type(screen.getByLabelText('City or name'), 'goa');
    expect(await screen.findByText('2 stays found')).toBeInTheDocument();
    expect(titles()).toEqual(['Sea Breeze Villa', 'Beach Hut']);
    expect(router.state.location.search).toBe('?city=goa');
  });

  it('reads filters from the URL and sorts by price', async () => {
    renderApp('/?maxPrice=2000');
    expect(await screen.findByText('3 stays found')).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText(/Sort by/), 'price');
    expect(titles()).toEqual(['River Camp', 'Pine Ridge Homestay', 'Beach Hut']);
  });

  it('shows an empty state', async () => {
    renderApp('/?guests=9');
    expect(await screen.findByText('No stays match these filters.')).toBeInTheDocument();
  });

  it('saves favourites and keeps them after a reload', async () => {
    const first = renderApp('/');
    await screen.findByText('10 stays found');
    await userEvent.click(screen.getByRole('button', { name: 'Save Beach Hut to favourites' }));
    expect(screen.getByRole('link', { name: 'Favourites (1)' })).toBeInTheDocument();
    first.unmount();

    renderApp('/favorites'); // a new app instance reads localStorage again
    expect(await screen.findByRole('link', { name: 'Beach Hut' })).toBeInTheDocument();
  });

  it('focuses the search box when "/" is pressed', async () => {
    renderApp('/');
    await screen.findByText('10 stays found');
    await userEvent.keyboard('/');
    await waitFor(() => expect(screen.getByLabelText('City or name')).toHaveFocus());
  });
});
```

The stay page and booking form: live price, every validation message with nothing sent, the guest limit, a successful booking, a server rejection, and an unknown stay:

```jsx
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '../test/setup.js';
import { renderApp } from '../test/renderApp.jsx';

async function fillBooking({ guests = '2' } = {}) {
  await userEvent.type(screen.getByLabelText('Full name'), 'Asha Rao');
  await userEvent.type(screen.getByLabelText('Email'), 'asha@example.com');
  await userEvent.type(screen.getByLabelText('Check-in'), '2099-03-10');
  await userEvent.type(screen.getByLabelText('Check-out'), '2099-03-13');
  const g = screen.getByLabelText('Guests');
  await userEvent.clear(g);
  await userEvent.type(g, guests);
}

describe('stay page and booking form', () => {
  it('shows the stay and a live price', async () => {
    renderApp('/stays/1');
    expect(await screen.findByRole('heading', { name: 'Lakeview Cabin' })).toBeInTheDocument();
    expect(document.title).toBe('Lakeview Cabin');
    await fillBooking();
    expect(screen.getByTestId('price')).toHaveTextContent('3 nights: ₹9,600 + fee ₹960 = ₹10,560');
  });

  it('shows every validation message and sends nothing', async () => {
    let calls = 0;
    server.use(http.post('*/api/bookings', () => (calls++, HttpResponse.json({}))));
    renderApp('/stays/1');
    await userEvent.click(await screen.findByRole('button', { name: 'Book now' }));
    for (const msg of ['Enter your full name', 'Enter a valid email address', 'Pick a check-in date', 'Pick a check-out date']) {
      expect(await screen.findByText(msg)).toBeInTheDocument();
    }
    expect(calls).toBe(0);
  });

  it('enforces the stay guest limit', async () => {
    renderApp('/stays/2'); // Old Town Loft takes 2 guests
    await screen.findByRole('heading', { name: 'Old Town Loft' });
    await fillBooking({ guests: '3' });
    await userEvent.click(screen.getByRole('button', { name: 'Book now' }));
    expect(await screen.findByText('This stay takes at most 2 guests')).toBeInTheDocument();
  });

  it('books and shows the reference', async () => {
    renderApp('/stays/1');
    await screen.findByRole('heading', { name: 'Lakeview Cabin' });
    await fillBooking();
    await userEvent.click(screen.getByRole('button', { name: 'Book now' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Booked! Reference #42');
  });

  it('shows the server message when the API rejects the booking', async () => {
    server.use(http.post('*/api/bookings', () => HttpResponse.json({ message: 'Those dates are taken' }, { status: 409 })));
    renderApp('/stays/1');
    await screen.findByRole('heading', { name: 'Lakeview Cabin' });
    await fillBooking();
    await userEvent.click(screen.getByRole('button', { name: 'Book now' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Those dates are taken');
  });

  it('shows a not-found message for an unknown stay', async () => {
    renderApp('/stays/999');
    expect(await screen.findByRole('alert')).toHaveTextContent('Stay not found');
  });
});
```

Run everything:

```bash
npm test
```

```text
 Test Files  7 passed (7)
      Tests  26 passed (26)
```

## 9. Do the Tests Catch Bugs?

A test suite that passes no matter what is worthless. A quick check: break the code on purpose and see that tests fail. Changing the service fee from 10% to 20% in `src/lib/price.js` gave:

```text
 FAIL  src/lib/price.test.js > price helpers > adds a 10% service fee
 FAIL  src/pages/StayPage.test.jsx > stay page and booking form > shows the stay and a live price
      Tests  2 failed | 24 passed (26)
```

Both the unit test and the page test caught it. Do this with your own tests now and then: delete a line, flip a condition, and check that something goes red.

## 10. Building for Production

```bash
npm run build
```

```text
dist/index.html
dist/assets/index-DDnIXvKC.css    11.5 kB
dist/assets/index-yu37Xwj6.js    552.7 kB  (174 kB gzipped)
✓ built in 594ms
```

- `dist/` holds plain static files: one HTML page, one CSS file and one JS file. The hash in each filename changes whenever its content changes, so browsers can cache them forever.
- Vite warns that the JS is over 500 kB. That's React, React Router, TanStack Query, React Hook Form, Zod and Axios together. The expert course (week 5) splits it so each page loads only what it needs.
- `npm run preview` serves `dist/` locally. Always look at the production build before deploying.

The build has no mock API. In production, `/api` must point at a real backend, through a rewrite on the host or a base URL from an environment variable (`import.meta.env.VITE_API_URL`).

## 11. Deploying to Netlify

Netlify hosts static sites for free:

1. Push the project to GitHub.
2. On netlify.com: "Add new site" > "Import an existing project", and pick the repository.
3. Build command `npm run build`, publish directory `dist`.
4. Add a file `public/_redirects` so that reloading `/stays/3` still works (week 6):

   ```text
   /*    /index.html   200
   ```

Every push to the main branch then deploys automatically, and every pull request gets its own preview URL. (These Netlify steps were not run while writing this course. The expert course's week 8 covers CI pipelines and AWS S3 + CloudFront in depth.)

## 12. The Capstone

Extend Stays Finder into a portfolio piece, on your own:

1. **Reviews:** list and add reviews on the stay page (week 7's weekly build), with a Zod-validated form.
2. **Host dashboard:** a protected `/host` area (role `host`) to create and edit stays, with mutations that invalidate the search results.
3. **Date availability:** the mock API keeps bookings and rejects overlapping dates with `409`; the form shows the message.
4. **Pagination:** `?page=2` in the URL, with `placeholderData` for smooth page changes.
5. **Tests:** at least one integration test per feature, written before or alongside the feature.
6. **Deploy** it, and write a README with a screenshot, the features, and how to run it.

**Checklist:**
- [ ] `npm test` and `npm run build` both pass with no warnings you can't explain
- [ ] Every page handles loading, error and empty states
- [ ] Every form validates in the browser and again in the mock API
- [ ] Keyboard-only use works: Tab through the page, Enter to submit, `/` to search
- [ ] Reloading any URL works in the deployed site

## 13. Download the Finished Project

- [react-fundamentals-stays-finder.zip](https://ritiksharma142001.github.io/one-notes/downloads/react-fundamentals-stays-finder.zip): the Stays Finder app from weeks 2-8.
- [react-fundamentals-js-basics.zip](https://ritiksharma142001.github.io/one-notes/downloads/react-fundamentals-js-basics.zip): week 1's JavaScript exercises.

```bash
unzip react-fundamentals-stays-finder.zip && cd stays-finder
npm install
npm test                       # 26 tests
npm run api                    # terminal 1: mock API on :4000
npm run dev                    # terminal 2: the app
```

## 14. Common Mistakes

| Mistake | What happens | Fix |
|---|---|---|
| Testing implementation (state, class names, internal functions) | Tests break on every refactor | Test what users see and do |
| `getBy` for something that loads later | "Unable to find element" | `await findBy...` |
| Forgetting `await` on user-event | Assertions run before the interaction | `await userEvent.click(...)` |
| Fixed sleeps in tests | Slow and flaky | `findBy`, `waitFor`, fake timers |
| One shared `QueryClient` across tests | Cached data leaks between tests | A new client per test (`renderApp`) |
| Mocking `fetch` or your own API module | The real request code goes untested | MSW at the network level |
| Leaving `retry` on in tests | Error tests wait for retries | `retry: false` in the test client |
| Never seeing a test fail | It may not test anything | Break the code on purpose once |
| Deploying without `npm run preview` | Production-only bugs found by users | Preview the build first |

## 15. Terms Explained

| Term | Meaning |
|---|---|
| Unit / component / integration / end-to-end test | Increasing scope: a function, a component, a page with its parts, the whole running app |
| Vitest | A Vite-based test runner with a Jest-compatible API |
| jsdom | A browser DOM implemented in JavaScript, for tests in Node |
| React Testing Library | Utilities to render components and query them like a user |
| Accessible name | The text assistive technology announces for an element |
| user-event | Simulates real user interactions in tests |
| Mock function | `vi.fn()`: a fake function that records its calls |
| Fake timers | Test-controlled time for `setTimeout` and friends |
| MSW | Mock Service Worker: intercepts network requests and returns fake responses |
| Handler | An MSW rule matching a request and producing a response |
| Flaky test | A test that sometimes fails without any code change |
| Build | Turning source into optimised static files in `dist/` |
| Content hash | Part of a filename derived from its content; allows long caching |
| Preview deploy | A temporary deployment of a branch or pull request |

## 16. Interview Questions

1. **What does React Testing Library encourage?** Testing behaviour through the DOM the way users interact with it, not implementation details.
2. **`getBy` vs `queryBy` vs `findBy`?** `getBy` throws if missing; `queryBy` returns `null` (to assert absence); `findBy` waits and returns a promise.
3. **Why prefer `getByRole`?** It matches how assistive technology sees the page, so it tests accessibility too and doesn't depend on markup details.
4. **Why use MSW instead of mocking fetch?** The app's real request code runs, including URLs, headers and error handling, and the same handlers work in tests and the browser.
5. **How do you test a debounced input?** With fake timers: type, advance time past the delay, then assert.
6. **Why create a new QueryClient per test?** So cached data and retries from one test don't affect another.
7. **What is a flaky test, and a common cause in React?** A test that randomly fails, often from not awaiting async UI or using fixed sleeps.
8. **How can you tell whether a test suite is any good?** Introduce bugs deliberately (mutation testing) and see whether tests fail.
9. **What does `vite build` produce?** Minified static HTML, JS and CSS with content-hashed names in `dist/`.
10. **What must you configure when hosting an SPA?** A fallback that serves `index.html` for client-side routes.

## 17. Cheat Sheet

```text
INSTALL     npm i -D vitest jsdom @testing-library/react @testing-library/user-event @testing-library/jest-dom msw
CONFIG      test: { environment: 'jsdom', setupFiles: './src/test/setup.js' }
RUN         vitest run (CI)   vitest (watch)
RENDER      render(<C />)  screen.getByRole('button', { name: 'Save' })  getByLabelText  getByText
PREFIX      getBy (now) | queryBy (absent -> null) | findBy (await, appears later) | getAllBy
USER        await userEvent.type(el, 'goa') | click | clear | selectOptions(el, 'price') | keyboard('/')
ASYNC       await screen.findByText(...)   await waitFor(() => expect(...))   vi.useFakeTimers()
MATCHERS    toBe toEqual toHaveBeenCalledWith toBeInTheDocument toHaveTextContent toHaveAttribute toHaveFocus
MSW         http.get('*/api/x', () => HttpResponse.json(data, { status }))   setupServer(...handlers)
            server.use(override)  listen({ onUnhandledRequest: 'error' })  resetHandlers()  close()
ROUTER      createMemoryRouter(routes, { initialEntries: ['/x'] })   new QueryClient per test, retry: false
BUILD       npm run build -> dist/   npm run preview   SPA fallback /* /index.html 200
```

## 18. What to Learn Next

You can now build, test and ship a real React app. The [React 1 to 100 expert course](../react-expert-course/00_React_Expert_Course_Index.md) continues from here: Redux Toolkit and Zustand, real JWT and Google sign-in, React 19's actions and `useOptimistic`, how React works inside (reconciliation and Fiber), performance, design patterns, Next.js with Server Components, and CI/CD to AWS.
