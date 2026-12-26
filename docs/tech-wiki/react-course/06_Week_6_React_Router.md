---
mdx:
  format: md
---

# Week 6 - React Router

> **Goal of this week:** turn one page into an app with many screens and real URLs. Routes, layouts with `Outlet`, links, URL parameters, query strings, navigation in code, 404 pages and protected routes.
>
> **Prerequisites:** [Week 5](05_Week_5_Hooks_in_Depth.md): context and custom hooks.
>
> Previous: [Week 5 - Hooks in Depth](05_Week_5_Hooks_in_Depth.md) · Next: [Week 7 - Talking to APIs](07_Week_7_Talking_to_APIs.md)

## Table of Contents
1. [What Client-Side Routing Is](#1-what-client-side-routing-is)
2. [Installing React Router](#2-installing-react-router)
3. [Defining Routes](#3-defining-routes)
4. [Layouts and Outlet](#4-layouts-and-outlet)
5. [Link and NavLink](#5-link-and-navlink)
6. [URL Parameters: useParams](#6-url-parameters-useparams)
7. [Query Strings: useSearchParams](#7-query-strings-usesearchparams)
8. [Navigating in Code: useNavigate and Navigate](#8-navigating-in-code-usenavigate-and-navigate)
9. [Protected Routes](#9-protected-routes)
10. [Role-Based Access](#10-role-based-access)
11. [404 Pages and Hosting](#11-404-pages-and-hosting)
12. [Testing Routes](#12-testing-routes)
13. [Common Mistakes](#13-common-mistakes)
14. [Terms Explained](#14-terms-explained)
15. [Weekly Build - Multi-Page Stays Finder](#15-weekly-build---multi-page-stays-finder)
16. [Interview Questions](#16-interview-questions)
17. [Cheat Sheet](#17-cheat-sheet)

---

## 1. What Client-Side Routing Is

**What is it?** In a traditional site, every link asks the server for a new HTML page. In a **single-page application (SPA)**, the browser loads one HTML page and JavaScript swaps the content when the URL changes, without a full reload.

**Why is it needed?** Users expect real URLs: they bookmark `/stays/3`, share `/?city=goa`, and use the back button. A router keeps the URL and the screen in sync.

**How does it work?**
1. A click on a router link calls `history.pushState` to change the URL **without** reloading.
2. The router matches the new URL against your route list.
3. React renders the components for the matching routes.
4. Back/forward fire a `popstate` event, and the router renders the matching screen again.

```mermaid
flowchart LR
    Click["Click &lt;Link to='/stays/3'&gt;"] --> Push["history.pushState('/stays/3')"]
    Push --> Match["Router matches routes:<br/>/ (Layout) > stays/:stayId (StayPage)"]
    Match --> Render["React renders Layout + StayPage<br/>no page reload"]
```

## 2. Installing React Router

```bash
npm install react-router
```

Everything comes from the single `react-router` package. Older tutorials install `react-router-dom`; since version 7 that's just a re-export of `react-router`.

This project uses **React Router 8**. For the features in this week, version 8 works the same as version 7: the changes in 8 are mostly about its framework mode and server rendering, which this course doesn't use. Version 8 needs Node 22.22+ and React 19.2.7+.

React Router can be used in three **modes**:

| Mode | You get | This course |
|---|---|---|
| Declarative (`<BrowserRouter>` + `<Routes>`) | URL matching and navigation | Recognise it in older code |
| **Data** (`createBrowserRouter` + `<RouterProvider>`) | The above, plus loaders, actions and pending states | **Used here** |
| Framework (Vite plugin, file routes, server rendering) | A full framework, similar to Next.js | See the expert course's Next.js week instead |

## 3. Defining Routes

The whole route tree lives in one file, as plain objects:

```jsx
import Layout from './pages/Layout.jsx';
import HomePage from './pages/HomePage.jsx';
import StayPage from './pages/StayPage.jsx';
import FavoritesPage from './pages/FavoritesPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import AccountPage from './pages/AccountPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import RequireAuth from './auth/RequireAuth.jsx';

// One route tree, used by the browser router (App.jsx) and by a memory router in tests.
export const routes = [
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'stays/:stayId', element: <StayPage /> },
      { path: 'favorites', element: <FavoritesPage /> },
      { path: 'login', element: <LoginPage /> },
      {
        element: <RequireAuth />, // a layout route with no path: it guards its children
        children: [{ path: 'account', element: <AccountPage /> }],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
```

| Route field | Meaning |
|---|---|
| `path: 'stays/:stayId'` | Matches `/stays/anything`; `:stayId` is a **dynamic segment** |
| `element` | What to render when it matches |
| `children` | Nested routes, rendered inside the parent's `<Outlet />` |
| `index: true` | The default child: renders at the parent's exact path (`/`) |
| `path: '*'` | A **splat**: matches anything not matched before, for 404s |
| A route with no `path` | A **layout route**: wraps its children without adding to the URL (used for `RequireAuth`) |

Child paths are **relative**: `'favorites'` under `'/'` means `/favorites`.

`App.jsx` creates the router once, outside the component, and provides it together with the app's contexts:

```jsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createBrowserRouter } from 'react-router';
import { AuthProvider } from './auth/AuthContext.jsx';
import { FavoritesProvider } from './hooks/useFavorites.jsx';
import { routes } from './routes.jsx';

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
});
const router = createBrowserRouter(routes);

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <FavoritesProvider>
          <RouterProvider router={router} />
        </FavoritesProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
```

(`QueryClientProvider` is for week 7.)

## 4. Layouts and Outlet

**What is it?** A parent route's element is a **layout**: the parts every child screen shares (header, navigation). `<Outlet />` marks where the matching child renders.

```jsx
import { NavLink, Outlet } from 'react-router';
import { useAuth } from '../auth/AuthContext.jsx';
import { useFavorites } from '../hooks/useFavorites.jsx';
import ErrorBoundary from '../components/ErrorBoundary.jsx';

const linkClass = ({ isActive }) => (isActive ? 'font-semibold underline' : 'hover:underline');

export default function Layout() {
  const { user, signOut } = useAuth();
  const { ids } = useFavorites();

  return (
    <div className="mx-auto max-w-5xl p-4">
      <header className="mb-6 flex flex-wrap items-center gap-4 border-b pb-3">
        <NavLink to="/" className="text-xl font-bold">
          Stays Finder
        </NavLink>
        <nav className="flex gap-4">
          <NavLink to="/" end className={linkClass}>
            Search
          </NavLink>
          <NavLink to="/favorites" className={linkClass}>
            Favourites ({ids.length})
          </NavLink>
          <NavLink to="/account" className={linkClass}>
            Account
          </NavLink>
        </nav>
        <div className="ml-auto text-sm">
          {user ? (
            <>
              Signed in as {user.name}{' '}
              <button className="underline" onClick={signOut}>
                Sign out
              </button>
            </>
          ) : (
            <NavLink to="/login" className={linkClass}>
              Sign in
            </NavLink>
          )}
        </div>
      </header>
      <main>
        {/* One broken page shows an error box instead of blanking the whole app. */}
        <ErrorBoundary>
          <Outlet />
        </ErrorBoundary>
      </main>
    </div>
  );
}
```

- The header renders once and stays as you move between pages; only the `<Outlet />` content changes.
- The `ErrorBoundary` around the outlet (week 4) means a crash on one page leaves the header working.

## 5. Link and NavLink

```jsx
<Link to="/stays/3">Tea Garden Cottage</Link>         // renders an <a href="/stays/3">
<Link to="..">Back</Link>                             // relative to the current route
<NavLink to="/favorites" className={({ isActive }) => isActive ? 'font-semibold' : ''}>
```

- `<Link>` renders a real `<a>` (so right-click > "open in new tab" works) but intercepts normal clicks to navigate without a reload.
- `<NavLink>` also knows whether it's **active** and passes `isActive` to `className`, `style` or `children`. It sets `aria-current="page"` for screen readers.
- `end` on `<NavLink to="/" end>` makes it active only on exactly `/`, not on every page below it.
- Don't use plain `<a href="/favorites">` for internal links: it reloads the whole page and loses all state.

## 6. URL Parameters: useParams

**What is it?** `useParams()` returns the dynamic segments of the matched route.

```jsx
import { useParams } from 'react-router';
import { useStay } from '../api/stays.js';
import BookingForm from '../forms/BookingForm.jsx';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { formatInr } from '../lib/price.js';

export default function StayPage() {
  const { stayId } = useParams(); // always a string: "3", not 3
  const { data: stay, isPending, isError, error } = useStay(stayId);
  useDocumentTitle(stay ? stay.title : 'Loading stay');

  if (isPending) return <p>Loading stay...</p>;
  if (isError) return <p role="alert">{error.message}</p>;

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <section>
        <h1 className="text-2xl font-bold">{stay.title}</h1>
        <p className="text-slate-600">{stay.city}</p>
        <p className="mt-2">
          {formatInr(stay.pricePerNight)} / night, up to {stay.maxGuests} guests, rating {stay.rating}
        </p>
        <h2 className="mt-4 font-semibold">Amenities</h2>
        <ul className="list-inside list-disc">
          {stay.amenities.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </section>
      <BookingForm stay={stay} />
    </div>
  );
}
```

- At `/stays/3`, `useParams()` returns `{ stayId: '3' }`. It's always a **string**: convert it if you compare with numbers.
- When the user goes from `/stays/3` to `/stays/4`, React Router keeps the **same** `StayPage` and only changes the parameter. Code that depends on the id must react to it changing (here, the query key in week 7 does that).

## 7. Query Strings: useSearchParams

**What is it?** `useSearchParams()` reads and writes the `?key=value` part of the URL, like `useState` but stored in the URL.

**Why use it?** Filters, sort orders, tabs and page numbers in the URL survive a reload, can be shared, and work with the back button.

From `HomePage.jsx` (week 7 shows the whole file):

```jsx
const [params, setParams] = useSearchParams();
const [filters, setFilters] = useState(() => ({
  city: params.get('city') ?? '',
  maxPrice: toNumber(params.get('maxPrice')),
  guests: toNumber(params.get('guests')),
}));
...
useEffect(() => {
  const next = new URLSearchParams();
  Object.entries(query).forEach(([k, v]) => v && next.set(k, String(v)));
  setParams(next, { replace: true });
}, [query, setParams]);
```

- The page reads the URL once, to start with (lazy initial state), and then writes the debounced filters back to it.
- `{ replace: true }` replaces the current history entry instead of adding one, so the back button doesn't step through every keystroke.
- `params.get('x')` returns a string or `null`.

## 8. Navigating in Code: useNavigate and Navigate

| Tool | Use it |
|---|---|
| `const navigate = useNavigate()` then `navigate('/account')` | In event handlers: after a login, a save or a delete |
| `navigate(-1)` | Go back one step |
| `navigate(to, { replace: true })` | Don't leave the current page in history (after login) |
| `navigate(to, { state: {...} })` | Pass data to the next page without putting it in the URL |
| `<Navigate to="/login" replace />` | Redirect **while rendering** (guards) |

Don't call `navigate()` during render: render a `<Navigate />` element instead.

## 9. Protected Routes

**What is it?** Some pages need the user to be signed in. A **guard** checks that and redirects to the sign-in page otherwise.

The project uses a pretend sign-in (a name in context). Week 7 of the expert course replaces it with real JWT authentication, but the routing part stays the same:

```jsx
import { createContext, useContext, useMemo, useState } from 'react';

// A pretend sign-in so the router lesson can show protected routes.
// The expert course replaces this with real JWT authentication.
const AuthContext = createContext(null);

export function AuthProvider({ children, initialUser = null }) {
  const [user, setUser] = useState(initialUser);
  const value = useMemo(
    () => ({
      user,
      signIn: (name) => setUser({ name }),
      signOut: () => setUser(null),
    }),
    [user],
  );
  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
```

The guard is a **layout route**: it renders `<Outlet />` for signed-in users and a `<Navigate>` for everyone else. Every route nested under it is protected:

```jsx
import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from './AuthContext.jsx';

export default function RequireAuth() {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) {
    // Remember where the user wanted to go, so login can send them back.
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return <Outlet />;
}
```

The redirect stores where the user was going in `state.from`. After sign-in, `LoginPage` (week 4) sends them back there: `navigate(location.state?.from ?? '/account', { replace: true })`.

```mermaid
sequenceDiagram
    participant U as User
    participant R as Router
    participant G as RequireAuth
    participant L as LoginPage
    U->>R: open /account
    R->>G: render guard
    G-->>R: Navigate to /login (state.from = /account)
    U->>L: enter name, submit
    L->>R: navigate(/account, replace)
    R->>G: render guard (signed in)
    G-->>U: Outlet renders AccountPage
```

**Important:** a frontend guard only hides screens. It is **not** security. Anyone can change JavaScript in their browser. The real protection is the server refusing requests without a valid token.

## 10. Role-Based Access

Extend the guard with an allowed list of roles:

```jsx
export function RequireRole({ roles }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (!roles.includes(user.role)) return <p role="alert">You don't have access to this page.</p>;
  return <Outlet />;
}

// in routes:
{ element: <RequireRole roles={['admin']} />, children: [{ path: 'admin', element: <AdminPage /> }] }
```

Hide links the user can't use too (`user?.role === 'admin' && <NavLink to="/admin">`), but remember the server must enforce the same rule.

## 11. 404 Pages and Hosting

The `path: '*'` route catches unknown URLs:

```jsx
import { Link } from 'react-router';

export default function NotFoundPage() {
  return (
    <p>
      Page not found. <Link to="/" className="underline">Back to search</Link>
    </p>
  );
}
```

**Hosting an SPA:** if a user reloads `/stays/3`, the browser asks the *server* for `/stays/3`. A plain static server has no such file and returns its own 404. Configure the host to serve `index.html` for every path that isn't a real file:
- Vite's dev server and `vite preview` already do this.
- Netlify: a `_redirects` file containing `/*  /index.html  200`.
- AWS S3 + CloudFront, Nginx and others: expert course, week 8.

## 12. Testing Routes

`createMemoryRouter` keeps the history in memory instead of the address bar. The test helper renders the **real** route tree at any URL:

```jsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { AuthProvider } from '../auth/AuthContext.jsx';
import { FavoritesProvider } from '../hooks/useFavorites.jsx';
import { routes } from '../routes.jsx';

// Renders the real route tree at a given URL. A fresh QueryClient per test keeps caches apart.
// In jsdom, relative URLs like /api/stays resolve against http://localhost:3000.
export function renderApp(url = '/', { user = null } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: [url] });
  const utils = render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider initialUser={user}>
        <FavoritesProvider>
          <RouterProvider router={router} />
        </FavoritesProvider>
      </AuthProvider>
    </QueryClientProvider>,
  );
  return { ...utils, router };
}
```

The routing tests: the guard, the redirect back after sign-in, and the 404 page:

```jsx
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import { render } from '@testing-library/react';
import { renderApp } from './test/renderApp.jsx';

describe('routing', () => {
  it('sends a signed-out user to login, then back to the page they wanted', async () => {
    const { router } = renderApp('/account');
    expect(router.state.location.pathname).toBe('/login');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Enter at least 2 characters')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Your name'), 'Asha');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(router.state.location.pathname).toBe('/account');
    expect(screen.getByText(/Hello, Asha/)).toBeInTheDocument();
  });

  it('lets a signed-in user straight in', () => {
    renderApp('/account', { user: { name: 'Ravi' } });
    expect(screen.getByText(/Hello, Ravi/)).toBeInTheDocument();
  });

  it('shows a 404 page for unknown URLs', () => {
    renderApp('/no/such/page');
    expect(screen.getByText(/Page not found/)).toBeInTheDocument();
  });
});

describe('ErrorBoundary', () => {
  it('replaces a crashed subtree with a message', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    function Broken() {
      throw new Error('boom');
    }
    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong.');
    vi.restoreAllMocks();
  });
});
```

## 13. Common Mistakes

| Mistake | What happens | Fix |
|---|---|---|
| `<a href>` for internal links | Full reload, state lost | `<Link to>` |
| Creating the router inside a component | A new router on each render; state resets | Create it once, at module level |
| Forgetting `<Outlet />` in a layout | Child pages never show | Put `<Outlet />` where children go |
| Comparing `useParams()` values with numbers | `'3' === 3` is false | `Number(stayId)`, or compare strings |
| `navigate()` during render | Warning, or a loop | `<Navigate />` element |
| `NavLink to="/"` always active | It matches every path below `/` | Add `end` |
| Treating the guard as security | Data still reachable through the API | The server checks tokens and roles |
| No `index.html` fallback on the host | Reloading a deep link gives a 404 | Configure rewrites |
| Pushing history for every keystroke | Back button steps through each letter | `setParams(next, { replace: true })` |

## 14. Terms Explained

| Term | Meaning |
|---|---|
| SPA | Single-page application: one HTML page, screens swapped by JavaScript |
| Client-side routing | Changing screens on URL changes without asking the server for a page |
| Route | A rule mapping a URL pattern to what to render |
| Dynamic segment | `:name` in a path; its value comes from `useParams()` |
| Index route | The default child shown at the parent's own path |
| Layout route | A route that renders shared UI and an `<Outlet />` for its children |
| Outlet | The placeholder where the matching child route renders |
| Splat | `*`: matches any remaining path |
| Query string | `?key=value&...` after the path; read with `useSearchParams()` |
| History stack | The list of visited entries the back/forward buttons walk through |
| Guard | A component that only renders its children if a condition holds |
| Memory router | A router whose history lives in memory; used in tests |
| Rewrite / fallback | Host rule serving `index.html` for unknown paths |

## 15. Weekly Build - Multi-Page Stays Finder

1. Install React Router and move to `createBrowserRouter` with `routes.jsx`.
2. Add `Layout` with a header and `NavLink`s, plus pages: search (index), stay details (`stays/:stayId`), favourites, sign in, account, 404.
3. Make each card's title a `Link` to its details page.
4. Put the search filters in the URL with `useSearchParams`, using `replace`.
5. Protect `/account` with `RequireAuth`, and send users back after signing in.
6. Add a role to the pretend user (`signIn(name, role)`), and an `/admin` page only admins can open, with `RequireRole`.
7. Add a "Back to results" link on the details page that keeps the filters. (Hint: pass the search string in `state`, or use `navigate(-1)`.)

**Checklist:**
- [ ] Reloading any page keeps you on it (in `npm run dev` and `npm run preview`)
- [ ] The back button works naturally, with no entry per keystroke
- [ ] The active nav link is highlighted
- [ ] An unknown URL shows your 404 page inside the layout
- [ ] `routes.test.jsx`-style tests cover the guard and the redirect back

## 16. Interview Questions

1. **What is client-side routing?** Changing the URL with the History API and rendering the matching components without reloading the page.
2. **`Link` vs `<a>`?** `Link` renders an `<a>` but navigates without a reload, keeping app state.
3. **What is `Outlet`?** The placeholder in a parent route's element where the matching child route renders.
4. **What is an index route?** The child route shown at the parent's exact path.
5. **How do you read `/stays/:id`?** `const { id } = useParams()`. It's a string.
6. **Why keep filters in the URL?** Shareable, bookmarkable, survives reloads, and works with the back button.
7. **`useNavigate` vs `<Navigate>`?** `useNavigate` for navigation in handlers; `<Navigate>` to redirect while rendering.
8. **How do you build a protected route?** A layout route that renders `<Outlet />` when the user is allowed and `<Navigate to="/login" state={{ from }} />` otherwise.
9. **Is a protected route secure?** No. It's UX only; the server must check authentication and roles.
10. **Why does refreshing a deep link return 404 on some hosts?** The server looks for a file at that path. It must be configured to serve `index.html` for client routes.

## 17. Cheat Sheet

```text
INSTALL     npm i react-router            (react-router-dom is only a re-export now)
CREATE      const router = createBrowserRouter(routes)  <RouterProvider router={router} />   (module level)
ROUTES      { path: '/', element: <Layout />, children: [ { index: true, element: <Home /> },
              { path: 'stays/:id', element: <Stay /> }, { element: <Guard />, children: [...] },
              { path: '*', element: <NotFound /> } ] }
LAYOUT      <header/> <Outlet />
LINKS       <Link to="/x">   <NavLink to="/" end className={({isActive}) => ...}>
PARAMS      const { id } = useParams()              strings!
QUERY       const [p, setP] = useSearchParams()  p.get('city')  setP(next, { replace: true })
NAVIGATE    const nav = useNavigate(); nav('/a', { replace, state }); nav(-1)   <Navigate to replace />
LOCATION    const { pathname, search, state } = useLocation()
GUARD       user ? <Outlet /> : <Navigate to="/login" replace state={{ from: pathname }} />
TEST        createMemoryRouter(routes, { initialEntries: ['/account'] })  router.state.location
HOSTING     serve index.html for unknown paths (Netlify: /*  /index.html  200)
```
