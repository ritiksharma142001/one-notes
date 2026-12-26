---
mdx:
  format: md
---

# Week 3 - Authentication: JWT and Google Sign-In

> **Goal of this week:** add real sign-in to a React app. How JSON Web Tokens work (you'll write one), access and refresh tokens, where to keep them safely, refresh-token rotation, an Axios interceptor that refreshes exactly once, silent sign-in after a reload, role-based routes, and "Sign in with Google".
>
> **Prerequisites:** [Week 1](01_Week_1_State_Management_with_Redux_Toolkit.md), and the fundamentals course's week 6 (protected routes). The Spring Boot course's [week 9](../spring-boot-course/09_Week_9_JWT_OAuth2_and_Roles.md) builds the same thing on the server side.
>
> Previous: [Week 2 - Zustand](02_Week_2_Zustand_and_Choosing_a_State_Tool.md) · Next: [Week 4 - React 19 Actions and Concurrent APIs](04_Week_4_React_19_Actions_and_Concurrent_APIs.md)

## Table of Contents
1. [Authentication vs Authorisation](#1-authentication-vs-authorisation)
2. [Sessions vs Tokens](#2-sessions-vs-tokens)
3. [Inside a JSON Web Token](#3-inside-a-json-web-token)
4. [Access Tokens and Refresh Tokens](#4-access-tokens-and-refresh-tokens)
5. [Where to Keep Tokens](#5-where-to-keep-tokens)
6. [The Mock Auth Server](#6-the-mock-auth-server)
7. [The Axios Client: Attach, Refresh Once, Retry](#7-the-axios-client-attach-refresh-once-retry)
8. [The Auth Provider and Silent Sign-In](#8-the-auth-provider-and-silent-sign-in)
9. [Login, Logout and Role-Based Routes](#9-login-logout-and-role-based-routes)
10. [Sign In With Google](#10-sign-in-with-google)
11. [Trying It With curl](#11-trying-it-with-curl)
12. [Testing Authentication](#12-testing-authentication)
13. [A Bug the Tests Found](#13-a-bug-the-tests-found)
14. [Common Mistakes](#14-common-mistakes)
15. [Terms Explained](#15-terms-explained)
16. [Weekly Build - Secure StayBook](#16-weekly-build---secure-staybook)
17. [Interview Questions](#17-interview-questions)
18. [Cheat Sheet](#18-cheat-sheet)

---

## 1. Authentication vs Authorisation

| | Authentication | Authorisation |
|---|---|---|
| Question | **Who are you?** | **What may you do?** |
| Example | Email and password, Google sign-in | Only hosts see the host dashboard; you can cancel only your own trips |
| HTTP status when it fails | `401 Unauthorized` (really "unauthenticated") | `403 Forbidden` |

The frontend's job is to **sign in**, **send proof** with each request, and **show only what the user may use**. The server's job is to **check** all of it again on every request. Anything the browser does can be changed by the user.

## 2. Sessions vs Tokens

| | Server session | Token (JWT) |
|---|---|---|
| What the browser holds | A random session id in a cookie | A signed token |
| Where user data lives | In the server's memory or database | Inside the token itself |
| Each request | Server looks the session up | Server checks the signature; no lookup |
| Logout | Delete the session: instant | The token stays valid until it expires (hence short lifetimes and refresh tokens) |
| Good for | Classic web apps on one domain | APIs used by SPAs and mobile apps, several services |

StayBook uses short-lived JWT **access tokens** plus a **refresh token** in an httpOnly cookie, a common and safe combination for SPAs.

## 3. Inside a JSON Web Token

**What is it?** A JWT is three base64url-encoded parts joined by dots: `header.payload.signature`.

```text
eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9 . eyJzdWIiOjEsInJvbGUiOiJndWVzdCIsImV4cCI6...} . kX3...
          header                                  payload                         signature
{"alg":"HS256","typ":"JWT"}         {"sub":1,"role":"guest","type":"access","iat":...,"exp":...}
```

- The **header** says how it's signed.
- The **payload** holds **claims**: `sub` (subject: the user id), `exp` (expiry, in seconds since 1970), `iat` (issued at), and your own, such as `role`.
- The **signature** is an HMAC-SHA256 of `header.payload` with a secret only the server knows. Changing one character of the payload makes the signature wrong.

**The payload is encoded, not encrypted.** Anyone can read it (try `atob` on the middle part). Never put passwords or secrets in it.

Writing one yourself shows there's no magic:

```js
// A minimal JSON Web Token (HS256) implementation, so you can see there is no magic.
// In a real backend use a maintained library (jose, jsonwebtoken, Spring Security).
import { createHmac, timingSafeEqual } from 'node:crypto';

const b64url = (input) => Buffer.from(input).toString('base64url');

export function signJwt(payload, secret, ttlSeconds, now = Date.now()) {
  const header = { alg: 'HS256', typ: 'JWT' };
  const iat = Math.floor(now / 1000);
  const body = { ...payload, iat, exp: iat + ttlSeconds };
  const unsigned = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(body))}`;
  const signature = createHmac('sha256', secret).update(unsigned).digest('base64url');
  return `${unsigned}.${signature}`;
}

// Returns the payload, or null if the token is malformed, tampered with or expired.
export function verifyJwt(token, secret, now = Date.now()) {
  const parts = String(token ?? '').split('.');
  if (parts.length !== 3) return null;
  const [header, body, signature] = parts;
  // Compare the signature TEXT, not decoded bytes: base64url's last character has unused bits,
  // so a few different strings decode to the same bytes, and one of them would sneak through.
  const expected = Buffer.from(createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url'));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null; // constant-time
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
    return payload.exp * 1000 > now ? payload : null;
  } catch {
    return null;
  }
}
```

`timingSafeEqual` compares in constant time, so an attacker can't learn the right signature byte by byte from how long the check takes. Section 13 explains the comment about comparing text.

## 4. Access Tokens and Refresh Tokens

| | Access token | Refresh token |
|---|---|---|
| Purpose | Sent with every API request | Used only to get a new access token |
| Lifetime | Short: 60 seconds here (5-15 minutes is typical) | Long: 7 days here |
| Sent to | Every `/api/*` call, in `Authorization: Bearer ...` | Only `/api/auth/*`, automatically, as a cookie |
| If stolen | Useful only until it expires | Dangerous; hence httpOnly, rotation and revocation |

**Rotation:** every time a refresh token is used, the server issues a **new** one and forgets the old one. A stolen refresh token that the real user has already used is worthless; the server's tests check that reusing one is rejected.

```mermaid
sequenceDiagram
    participant B as Browser (React)
    participant A as API
    B->>A: POST /api/auth/login {email, password}
    A-->>B: 200 {accessToken, user} + Set-Cookie: refresh=R1 (HttpOnly)
    B->>A: GET /api/trips (Authorization: Bearer access1)
    A-->>B: 200 [...]
    Note over B,A: 60 seconds later the access token expires
    B->>A: GET /api/trips (Bearer access1)
    A-->>B: 401
    B->>A: POST /api/auth/refresh (cookie R1)
    A-->>B: 200 {accessToken: access2} + Set-Cookie: refresh=R2 (R1 now invalid)
    B->>A: GET /api/trips (Bearer access2), retried automatically
    A-->>B: 200 [...]
```

## 5. Where to Keep Tokens

| Place | Readable by JavaScript? | Survives reload? | Risk |
|---|---|---|---|
| `localStorage` / `sessionStorage` | Yes | Yes | Any XSS (injected script) can steal it |
| A JavaScript variable (memory) | Only your code | No | Lost on reload: needs silent sign-in |
| **httpOnly cookie** | **No** | Yes | Sent automatically, so protect against CSRF |

StayBook's choice:
- **Access token in memory** (a module variable in `http.js`). XSS can still *use* it while the page is open, but can't send it elsewhere to use later.
- **Refresh token in an httpOnly cookie** with `SameSite=Strict` (not sent on requests started by other sites, which blocks CSRF) and `Path=/api/auth` (sent only to the auth endpoints, never to the rest of the API).
- In production add `Secure` (HTTPS only). The mock API leaves it out so it works on `http://localhost`.

## 6. The Mock Auth Server

The mock API is written as one function, `(Request) => Promise<Response>`, using the web-standard `Request` and `Response` classes. A tiny adapter runs it on a port for development, and the tests run **the same function** inside MSW, so the tests exercise the real rules. The whole file, with the auth routes first:

```js
// The mock API as one function: (Request) => Promise<Response>, using the web-standard
// Request and Response classes. node-server.js runs it on a port; the tests run the very
// same function inside MSW, so the tests exercise the real server rules.
import { randomUUID } from 'node:crypto';
import { checkPassword, createDb } from './db.js';
import { signJwt, verifyJwt } from './jwt.js';

const json = (body, status = 200, headers = {}) =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: body === null ? headers : { 'Content-Type': 'application/json', ...headers },
  });

const problem = (status, message) => json({ message }, status);
const publicUser = ({ passwordHash, ...user }) => user;

function readCookie(request, name) {
  const header = request.headers.get('cookie') ?? '';
  const match = header.split(/;\s*/).find((c) => c.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}

export function createApi({
  db = createDb(),
  secret = 'dev-only-secret-change-me',
  accessTtlSeconds = 60,
  refreshTtlSeconds = 7 * 24 * 3600,
  likeFailRate = 0,
  delayMs = 0,
  now = () => Date.now(),
} = {}) {
  const refreshCookie = (token, maxAge) =>
    `refresh=${token}; HttpOnly; Path=/api/auth; SameSite=Strict; Max-Age=${maxAge}`;

  function issueTokens(user) {
    const jti = randomUUID();
    db.refreshTokens.add(jti);
    const refresh = signJwt({ sub: user.id, jti, type: 'refresh' }, secret, refreshTtlSeconds, now());
    const accessToken = signJwt({ sub: user.id, role: user.role, type: 'access' }, secret, accessTtlSeconds, now());
    return json({ accessToken, user: publicUser(user) }, 200, { 'Set-Cookie': refreshCookie(refresh, refreshTtlSeconds) });
  }

  // Returns the signed-in user, or a 401 Response.
  function authenticate(request) {
    const header = request.headers.get('authorization') ?? '';
    const payload = verifyJwt(header.replace(/^Bearer /, ''), secret, now());
    if (!payload || payload.type !== 'access') return problem(401, 'Sign in again');
    const user = db.users.find((u) => u.id === payload.sub);
    return user ?? problem(401, 'Sign in again');
  }

  const optionalUser = (req) => {
    const user = authenticate(req);
    return user instanceof Response ? null : user;
  };

  const routes = [
    ['POST', /^\/api\/auth\/login$/, async (req) => {
      const { email, password } = await req.json().catch(() => ({}));
      const user = db.users.find((u) => u.email === String(email ?? '').toLowerCase());
      if (!user || !checkPassword(String(password ?? ''), user.passwordHash)) return problem(401, 'Wrong email or password');
      return issueTokens(user);
    }],
    ['POST', /^\/api\/auth\/refresh$/, async (req) => {
      const payload = verifyJwt(readCookie(req, 'refresh'), secret, now());
      if (!payload || payload.type !== 'refresh' || !db.refreshTokens.has(payload.jti)) {
        return json({ message: 'Session expired' }, 401, { 'Set-Cookie': refreshCookie('', 0) });
      }
      db.refreshTokens.delete(payload.jti); // rotation: each refresh token works once
      return issueTokens(db.users.find((u) => u.id === payload.sub));
    }],
    ['POST', /^\/api\/auth\/logout$/, async (req) => {
      const payload = verifyJwt(readCookie(req, 'refresh'), secret, now());
      if (payload) db.refreshTokens.delete(payload.jti);
      return json(null, 204, { 'Set-Cookie': refreshCookie('', 0) });
    }],
    ['GET', /^\/api\/me$/, async (req) => {
      const user = authenticate(req);
      return user instanceof Response ? user : json(publicUser(user));
    }],
    ['PATCH', /^\/api\/me$/, async (req) => {
      const user = authenticate(req);
      if (user instanceof Response) return user;
      const { name } = await req.json().catch(() => ({}));
      if (typeof name !== 'string' || name.trim().length < 2) return problem(400, 'Name must be at least 2 characters');
      user.name = name.trim();
      return json(publicUser(user));
    }],
    ['GET', /^\/api\/stays$/, async (req) => {
      const p = new URL(req.url).searchParams;
      const q = (p.get('q') ?? '').trim().toLowerCase();
      const maxPrice = p.has('maxPrice') ? Number(p.get('maxPrice')) : Infinity;
      const page = Math.max(1, Number(p.get('page') ?? 1));
      const pageSize = Math.min(2000, Math.max(1, Number(p.get('pageSize') ?? 20)));
      const matches = db.stays.filter(
        (s) => (!q || s.title.toLowerCase().includes(q) || s.city.toLowerCase().includes(q)) && s.pricePerNight <= maxPrice,
      );
      return json({ items: matches.slice((page - 1) * pageSize, page * pageSize), total: matches.length, page, pageSize });
    }],
    ['GET', /^\/api\/stays\/(\d+)$/, async (req, [id]) => {
      const stay = db.stays.find((s) => s.id === Number(id));
      if (!stay) return problem(404, 'Stay not found');
      // Public route, but if a valid token is sent, say whether this user liked the stay.
      const user = optionalUser(req);
      return json({ ...stay, likedByMe: user ? db.likes.has(`${user.id}:${stay.id}`) : false });
    }],
    ['GET', /^\/api\/stays\/(\d+)\/reviews$/, async (req, [id]) => {
      const stay = db.stays.find((s) => s.id === Number(id));
      if (!stay) return problem(404, 'Stay not found');
      const authors = ['Kiran', 'Neha', 'Arjun', 'Fatima', 'Joseph'];
      return json(
        Array.from({ length: stay.id % 4 }, (_, i) => ({
          id: i + 1,
          author: authors[(stay.id + i) % authors.length],
          rating: Math.min(5, Math.round(stay.rating) - (i % 2)),
          text: ['Lovely and clean.', 'Great host, would stay again.', 'A bit noisy at night.'][i % 3],
        })),
      );
    }],
    ['POST', /^\/api\/stays\/(\d+)\/like$/, async (req, [id]) => {
      const user = authenticate(req);
      if (user instanceof Response) return user;
      const stay = db.stays.find((s) => s.id === Number(id));
      if (!stay) return problem(404, 'Stay not found');
      if (Math.random() < likeFailRate) return problem(503, 'Could not save your like. Try again.');
      const key = `${user.id}:${stay.id}`;
      const liked = !db.likes.has(key);
      liked ? db.likes.add(key) : db.likes.delete(key);
      stay.likes += liked ? 1 : -1;
      return json({ liked, likes: stay.likes });
    }],
    ['GET', /^\/api\/trips$/, async (req) => {
      const user = authenticate(req);
      if (user instanceof Response) return user;
      return json(db.trips.filter((t) => t.userId === user.id));
    }],
    ['POST', /^\/api\/trips$/, async (req) => {
      const user = authenticate(req);
      if (user instanceof Response) return user;
      if (user.role === 'host') return problem(403, 'Hosts cannot book stays with this account');
      const { stayId, checkIn, checkOut, guests } = await req.json().catch(() => ({}));
      const stay = db.stays.find((s) => s.id === Number(stayId));
      if (!stay) return problem(404, 'Stay not found');
      if (!(checkIn < checkOut)) return problem(400, 'Check-out must be after check-in');
      if (!(guests >= 1 && guests <= stay.maxGuests)) return problem(400, `This stay takes 1 to ${stay.maxGuests} guests`);
      const overlaps = db.trips.some((t) => t.stayId === stay.id && checkIn < t.checkOut && t.checkIn < checkOut);
      if (overlaps) return problem(409, 'Those dates are already booked');
      const trip = { id: db.nextTripId++, userId: user.id, stayId: stay.id, stayTitle: stay.title, checkIn, checkOut, guests };
      db.trips.push(trip);
      return json(trip, 201);
    }],
    ['DELETE', /^\/api\/trips\/(\d+)$/, async (req, [id]) => {
      const user = authenticate(req);
      if (user instanceof Response) return user;
      const index = db.trips.findIndex((t) => t.id === Number(id) && t.userId === user.id);
      if (index === -1) return problem(404, 'Trip not found');
      db.trips.splice(index, 1);
      return json(null, 204);
    }],
    ['GET', /^\/api\/host\/stays$/, async (req) => {
      const user = authenticate(req);
      if (user instanceof Response) return user;
      if (user.role !== 'host' && user.role !== 'admin') return problem(403, 'Hosts only');
      const mine = db.stays.filter((s) => user.role === 'admin' || s.hostId === user.id).slice(0, 20);
      return json(mine.map((s) => ({ ...s, bookings: db.trips.filter((t) => t.stayId === s.id).length })));
    }],
  ];

  return async function handle(request) {
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    const { pathname } = new URL(request.url);
    for (const [method, pattern, handler] of routes) {
      const match = pathname.match(pattern);
      if (match && request.method === method) return handler(request, match.slice(1));
    }
    return problem(404, 'Not found');
  };
}
```

Things to notice:
- Passwords are stored as **salted scrypt hashes** (in `server/db.js`), never as plain text, and compared in constant time.
- Wrong email and wrong password give the **same** message, so attackers can't find out which emails exist.
- `authenticate` accepts only tokens with `type: 'access'`: a refresh token can't be used as an access token.
- Logout deletes the refresh token's id (`jti`) on the server, and clears the cookie.
- Hosts can't book (`403`), guests can't see the host dashboard (`403`), and you can only cancel your own trips (`404` for anyone else's, so they can't even learn it exists).

The Node adapter:

```js
// Runs the mock API on a port: `npm run api`. Vite forwards /api here (vite.config.js).
import { createServer } from 'node:http';
import { createApi } from './api.js';

const PORT = Number(process.env.API_PORT ?? 4000);
const handle = createApi({
  secret: process.env.JWT_SECRET ?? 'dev-only-secret-change-me',
  accessTtlSeconds: Number(process.env.ACCESS_TTL_SECONDS ?? 60),
  likeFailRate: Number(process.env.LIKE_FAIL_RATE ?? 0.2), // some likes fail, to show optimistic rollback
  delayMs: Number(process.env.API_DELAY_MS ?? 300),
});

// Convert Node's request into a web Request, and the Response back.
createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const request = new Request(`http://localhost:${PORT}${req.url}`, {
    method: req.method,
    headers: req.headers,
    body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks),
  });
  const response = await handle(request);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}).listen(PORT, () => console.log(`Mock API on http://localhost:${PORT}`));
```

## 7. The Axios Client: Attach, Refresh Once, Retry

```js
import axios from 'axios';

// One Axios instance for the whole app. The access token lives in memory only (never in
// localStorage, where any injected script could read it). The refresh token is an
// httpOnly cookie that JavaScript can't read at all; the browser sends it to /api/auth.
let accessToken = null;
let onSessionExpired = () => {};

export const setAccessToken = (token) => {
  accessToken = token;
};
export const setSessionExpiredHandler = (fn) => {
  onSessionExpired = fn;
};

export const http = axios.create({ baseURL: '/api', timeout: 8000, withCredentials: true });

// Before every request: attach the token.
http.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

// Several requests can fail with 401 at the same moment. They must share ONE refresh call,
// or each would rotate the refresh token and all but the first would be rejected.
let refreshing = null;
export function refreshSession() {
  refreshing ??= axios
    .post('/api/auth/refresh', null, { withCredentials: true })
    .then((r) => {
      setAccessToken(r.data.accessToken);
      return r.data;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

// After every response: on 401, refresh once and retry the original request.
http.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    const isAuthCall = original?.url?.startsWith('/auth/');
    if (error.response?.status === 401 && original && !original._retried && !isAuthCall) {
      original._retried = true;
      try {
        await refreshSession();
        return http(original);
      } catch {
        setAccessToken(null);
        onSessionExpired();
      }
    }
    const message = error.response?.data?.message ?? error.message;
    return Promise.reject(Object.assign(new Error(message), { status: error.response?.status }));
  },
);
```

**How does it work?**
1. A **request interceptor** adds `Authorization: Bearer <token>` to every request.
2. A **response interceptor** catches `401`s. It refreshes the token, then **retries** the original request once (`_retried` stops loops).
3. Calls to `/auth/*` are never retried this way: a failed refresh is final, and it signs the user out.

**Why refresh only once?** When a page loads, several requests often start together. If the token has expired, they **all** get a `401` at the same moment. If each one refreshed, the first refresh would rotate the token and the others would send an already-used refresh token, so the server would reject them and sign the user out.

The fix is a **single-flight** refresh: the first `401` starts the refresh and stores its promise in `refreshing`; the others wait for the same promise. The test in section 12 fires three requests with an expired token and checks that exactly **one** refresh happened. Changing `refreshing ??= ...` to `refreshing = ...` makes that test fail with "Sign in again", the exact bug described above.

## 8. The Auth Provider and Silent Sign-In

```jsx
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { http, refreshSession, setAccessToken, setSessionExpiredHandler } from '../api/http.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  // 'checking' until we know whether the refresh cookie still gives us a session.
  const [state, setState] = useState({ status: 'checking', user: null });

  const signedIn = useCallback((data) => {
    setAccessToken(data.accessToken);
    setState({ status: 'signedIn', user: data.user });
    return data.user;
  }, []);

  useEffect(() => {
    setSessionExpiredHandler(() => setState({ status: 'signedOut', user: null }));
    // "Silent sign-in": after a reload the access token is gone (it was only in memory),
    // but the httpOnly refresh cookie survives, so one call restores the session.
    refreshSession()
      .then(signedIn)
      .catch(() => setState({ status: 'signedOut', user: null }));
  }, [signedIn]);

  const value = useMemo(
    () => ({
      ...state,
      login: (email, password) => http.post('/auth/login', { email, password }).then((r) => signedIn(r.data)),
      logout: async () => {
        await http.post('/auth/logout').catch(() => {});
        setAccessToken(null);
        setState({ status: 'signedOut', user: null });
      },
      updateUser: (user) => setState((s) => ({ ...s, user })),
    }),
    [state, signedIn],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
```

- The status starts as `'checking'`. Because the access token lives only in memory, a reload loses it, but the refresh cookie survives. On startup the provider calls `/auth/refresh` once (**silent sign-in**). If it works, the user is signed in again without typing anything.
- Pages wait while the status is `'checking'`, so a signed-in user who reloads `/trips` isn't bounced to the login page for a moment.
- `setSessionExpiredHandler` lets the Axios client tell React when a refresh fails for good.

## 9. Login, Logout and Role-Based Routes

The guard from the fundamentals course, now with three states and roles:

```jsx
import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from './AuthProvider.jsx';

// Guards a group of routes. Without `roles`, any signed-in user may enter.
export default function RequireRole({ roles }) {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === 'checking') return <p>Checking your session...</p>;
  if (status === 'signedOut') return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (roles && !roles.includes(user.role)) {
    return <p role="alert">This page is for {roles.join(' or ')} accounts.</p>;
  }
  return <Outlet />;
}
```

The route tree uses it twice: any signed-in user for trips and profile, and hosts or admins for the host dashboard:

```jsx
import { lazy } from 'react';
import RequireRole from './auth/RequireRole.jsx';
import Layout from './pages/Layout.jsx';
import LoginPage from './pages/LoginPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import SearchPage from './pages/SearchPage.jsx';

// Code splitting: each lazy page becomes its own JS file, downloaded the first time it's needed.
const StayPage = lazy(() => import('./pages/StayPage.jsx'));
const TripsPage = lazy(() => import('./pages/TripsPage.jsx'));
const ComparePage = lazy(() => import('./pages/ComparePage.jsx'));
const ProfilePage = lazy(() => import('./pages/ProfilePage.jsx'));
const HostPage = lazy(() => import('./pages/HostPage.jsx'));

export const routes = [
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <SearchPage /> },
      { path: 'stays/:stayId', element: <StayPage /> },
      { path: 'compare', element: <ComparePage /> },
      { path: 'login', element: <LoginPage /> },
      {
        element: <RequireRole />, // any signed-in user
        children: [
          { path: 'trips', element: <TripsPage /> },
          { path: 'profile', element: <ProfilePage /> },
        ],
      },
      {
        element: <RequireRole roles={['host', 'admin']} />,
        children: [{ path: 'host', element: <HostPage /> }],
      },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
```

The login page is a React 19 form action (week 4 explains `useActionState`). When the status turns `signedIn`, it redirects to where the user was going:

```jsx
import { useActionState } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useAuth } from '../auth/AuthProvider.jsx';

export default function LoginPage() {
  const { status, login } = useAuth();
  const location = useLocation();
  const [state, formAction, isPending] = useActionState(async (previous, formData) => {
    try {
      await login(formData.get('email'), formData.get('password'));
      return { error: null };
    } catch (e) {
      return { error: e.message, email: formData.get('email') };
    }
  }, { error: null });

  // Once signed in (now, or already), go where the user was heading.
  if (status === 'signedIn') return <Navigate to={location.state?.from ?? '/'} replace />;

  return (
    <form action={formAction} className="flex max-w-sm flex-col gap-3">
      <h1 className="text-2xl font-bold">Sign in</h1>
      <label className="flex flex-col">
        Email
        <input name="email" type="email" required autoComplete="username" defaultValue={state.email} className="rounded border px-2 py-1" />
      </label>
      <label className="flex flex-col">
        Password
        <input name="password" type="password" required autoComplete="current-password" className="rounded border px-2 py-1" />
      </label>
      {state.error && <p role="alert">{state.error}</p>}
      <button disabled={isPending} className="rounded bg-slate-900 px-3 py-2 text-white">{isPending ? 'Signing in...' : 'Sign in'}</button>
      <p className="text-xs text-slate-500">Sample accounts are listed in the project README.</p>
    </form>
  );
}
```

Logout, from `Layout.jsx`, also clears per-user data from the stores, so the next person on the same browser sees nothing of the last one:

```jsx
async function handleLogout() {
  navigate('/', { replace: true }); // leave protected pages first, so no guard redirects to /login
  await logout();
  dispatch(tripsCleared());
  dispatch(staysApi.util.resetApiState());
}
```

The order matters: an early version signed out first and navigated afterwards. The guard on `/trips` saw "signed out" and redirected to `/login`, and the test caught it.

## 10. Sign In With Google

**How it works ("Sign in with Google" using Google Identity Services):**

```mermaid
sequenceDiagram
    participant U as User
    participant R as React app
    participant G as Google
    participant A as Your API
    U->>R: click "Sign in with Google"
    R->>G: Google's popup (your client id)
    G-->>R: ID token (a JWT signed by Google)
    R->>A: POST /api/auth/google { credential }
    A->>A: verify signature, audience = your client id, expiry, email_verified
    A-->>R: your own access token + refresh cookie (as with password login)
```

The browser never uses Google's token to call your API. Your server checks it once and then issues **its own** tokens, so everything from section 7 onwards stays the same.

Client side, with the `@react-oauth/google` package:

```jsx
import { GoogleLogin, GoogleOAuthProvider } from '@react-oauth/google';

<GoogleOAuthProvider clientId={import.meta.env.VITE_GOOGLE_CLIENT_ID}>
  <GoogleLogin
    onSuccess={({ credential }) => http.post('/auth/google', { credential }).then((r) => signedIn(r.data))}
    onError={() => setError('Google sign-in failed')}
  />
</GoogleOAuthProvider>
```

Server side, with Google's `google-auth-library` for Node:

```js
import { OAuth2Client } from 'google-auth-library';
const google = new OAuth2Client();

const ticket = await google.verifyIdToken({ idToken: credential, audience: process.env.GOOGLE_CLIENT_ID });
const { sub, email, email_verified, name } = ticket.getPayload();
if (!email_verified) return problem(401, 'Google account email is not verified');
// find or create the user by Google's `sub` (stable id), then: return issueTokens(user);
```

To set it up: create an OAuth client of type "Web application" in the Google Cloud console, add `http://localhost:5173` to its **Authorised JavaScript origins**, and put the client id in `.env.local` as `VITE_GOOGLE_CLIENT_ID`. The client id is public; there's no client secret in this flow.

**These Google snippets were not run while writing this course**, because they need a real Google OAuth client. Everything else on this page was run and tested.

## 11. Trying It With curl

Through the Vite proxy (port 5175 here), with a cookie jar standing in for the browser:

```bash
curl -s -c jar -X POST localhost:5175/api/auth/login -H 'content-type: application/json' \
  -d '{"email":"guest@staybook.test","password":"guest-pass-1"}'
```
```text
{"accessToken":"eyJhbGciOiJIUzI1NiIs...","user":{"id":1,"email":"guest@staybook.test","name":"Asha","role":"guest"}}
payload of the token: {"sub":1,"role":"guest","type":"access","iat":1798260495,"exp":1798260555}
cookie jar: #HttpOnly_localhost  FALSE  /api/auth  FALSE  1798864428  refresh  eyJhbGciOiJIUzI1NiI...
```

| Request | Result |
|---|---|
| `GET /api/me` with the token | `200 {"id":1,"email":"guest@staybook.test","name":"Asha","role":"guest"}` |
| `GET /api/me` with the last character of the token changed | `401` (after the fix in section 13) |
| `POST /api/auth/refresh` with the cookie | `200`, and a new cookie |
| `POST /api/auth/refresh` with the **old** cookie again | `401 {"message":"Session expired"}` (rotation) |
| `POST /api/trips` stay 7, Feb 10-12 | `201 {"id":1,...,"stayTitle":"Riverside Cabin 7",...}` |
| Same stay, Feb 11-13 | `409 {"message":"Those dates are already booked"}` |
| `GET /api/host/stays` as a guest | `403 {"message":"Hosts only"}` |
| `POST /api/auth/logout`, then refresh | `204`, then `401` |

## 12. Testing Authentication

The test setup sends every `/api/*` request to the real mock-API function, with a fresh database and a controllable clock for each test:

```js
import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { http } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest';
import { createApi } from '../../server/api.js';
import { setAccessToken } from '../api/http.js';
import { clearReviewsCache } from '../pages/Reviews.jsx';
import { useUiStore } from '../ui/useUiStore.js';

// Every request to /api/* is answered by the real mock-API code (server/api.js),
// with a fresh database for each test. Tests can still override single routes with server.use().
// Lazy pages are compiled on first use in tests, which can take over a second.
configure({ asyncUtilTimeout: 4000 });

// jsdom does no layout, so every element measures 0 x 0 and the virtual list would show no rows.
// Give the list's scroll container the size a browser would (the virtualizer reads clientHeight).
for (const [prop, size] of [['clientHeight', 480], ['clientWidth', 800]]) {
  const real = Object.getOwnPropertyDescriptor(Element.prototype, prop);
  Object.defineProperty(HTMLElement.prototype, prop, {
    configurable: true,
    get() {
      return this.dataset?.testid === 'stay-list' ? size : real.get.call(this);
    },
  });
}

export const api = { handle: null, clock: { now: Date.now() }, calls: [] };

export const server = setupServer(
  http.all('*/api/*', ({ request }) => {
    api.calls.push(`${request.method} ${new URL(request.url).pathname}`);
    return api.handle(request);
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  api.clock.now = Date.now();
  api.calls = [];
  api.handle = createApi({ secret: 'test-secret', now: () => api.clock.now });
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  setAccessToken(null);
  clearReviewsCache();
  localStorage.clear();
  useUiStore.setState({ currency: 'INR', recentlyViewed: [] });
});
afterAll(() => server.close());
```

(The `clientHeight` part is for week 5's virtual list.)

The render helper can sign in first, so the app starts exactly as it would after a reload with a valid refresh cookie:

```jsx
import { render } from '@testing-library/react';
import axios from 'axios';
import { Provider } from 'react-redux';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { AuthProvider } from '../auth/AuthProvider.jsx';
import { routes } from '../routes.jsx';
import { makeStore } from '../store/index.js';

export const accounts = {
  guest: ['guest@staybook.test', 'guest-pass-1'],
  host: ['host@staybook.test', 'host-pass-1'],
  admin: ['admin@staybook.test', 'admin-pass-1'],
};

// Signs in before rendering: the server sets the refresh cookie, and the app's
// silent sign-in on startup turns it into a session, exactly as after a page reload.
export async function renderApp(url = '/', { as } = {}) {
  if (as) await axios.post('/api/auth/login', { email: accounts[as][0], password: accounts[as][1] });
  const store = makeStore();
  const router = createMemoryRouter(routes, { initialEntries: [url] });
  const utils = render(
    <Provider store={store}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </Provider>,
  );
  return { ...utils, store, router };
}
```

Server rules, tested without React:

```js
import { describe, expect, it } from 'vitest';
import { createApi } from '../api.js';
import { signJwt, verifyJwt } from '../jwt.js';

const base = 'http://localhost/api';
const post = (path, body, headers = {}) =>
  new Request(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
const get = (path, headers = {}) => new Request(base + path, { headers });
const cookieOf = (res) => res.headers.get('set-cookie').split(';')[0];

async function login(handle, email = 'guest@staybook.test', password = 'guest-pass-1') {
  const res = await handle(post('/auth/login', { email, password }));
  return { res, body: await res.json(), cookie: cookieOf(res) };
}

describe('jwt', () => {
  it('signs and verifies, and rejects tampered or expired tokens', () => {
    const now = Date.UTC(2027, 0, 1);
    const token = signJwt({ sub: 1, role: 'guest' }, 's3cret', 60, now);
    expect(verifyJwt(token, 's3cret', now)).toMatchObject({ sub: 1, role: 'guest' });
    expect(verifyJwt(token, 'other', now)).toBeNull();
    const [h, , s] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ sub: 1, role: 'admin', exp: 9e9 })).toString('base64url');
    expect(verifyJwt(`${h}.${forged}.${s}`, 's3cret', now)).toBeNull();
    expect(verifyJwt(token, 's3cret', now + 61_000)).toBeNull();
  });

  it('rejects a signature with any character changed, including the last one', () => {
    const now = Date.UTC(2027, 0, 1);
    const token = signJwt({ sub: 1 }, 's3cret', 60, now);
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    for (const position of [token.length - 1, token.length - 10]) {
      for (const ch of alphabet) {
        if (ch === token[position]) continue;
        const changed = token.slice(0, position) + ch + token.slice(position + 1);
        expect(verifyJwt(changed, 's3cret', now)).toBeNull();
      }
    }
  });
});

describe('mock API rules', () => {
  it('rejects a wrong password and sets an httpOnly refresh cookie on success', async () => {
    const handle = createApi();
    expect((await handle(post('/auth/login', { email: 'guest@staybook.test', password: 'x' }))).status).toBe(401);
    const { res, body } = await login(handle);
    expect(res.status).toBe(200);
    expect(body.user).toEqual({ id: 1, email: 'guest@staybook.test', name: 'Asha', role: 'guest' });
    expect(res.headers.get('set-cookie')).toMatch(/^refresh=.+; HttpOnly; Path=\/api\/auth; SameSite=Strict/);
  });

  it('rotates refresh tokens: an old one is rejected after use', async () => {
    const handle = createApi();
    const { cookie } = await login(handle);
    const first = await handle(post('/auth/refresh', null, { cookie }));
    expect(first.status).toBe(200);
    expect((await handle(post('/auth/refresh', null, { cookie }))).status).toBe(401);
    expect((await handle(post('/auth/refresh', null, { cookie: cookieOf(first) }))).status).toBe(200);
  });

  it('expires access tokens', async () => {
    const clock = { now: Date.now() };
    const handle = createApi({ accessTtlSeconds: 60, now: () => clock.now });
    const { body } = await login(handle);
    const auth = { authorization: `Bearer ${body.accessToken}` };
    expect((await handle(get('/me', auth))).status).toBe(200);
    clock.now += 61_000;
    expect((await handle(get('/me', auth))).status).toBe(401);
  });

  it('logout revokes the refresh token', async () => {
    const handle = createApi();
    const { cookie } = await login(handle);
    expect((await handle(post('/auth/logout', null, { cookie }))).status).toBe(204);
    expect((await handle(post('/auth/refresh', null, { cookie }))).status).toBe(401);
  });

  it('books trips, refuses overlapping dates, and enforces roles', async () => {
    const handle = createApi();
    const guest = { authorization: `Bearer ${(await login(handle)).body.accessToken}` };
    const trip = { stayId: 1, checkIn: '2099-05-01', checkOut: '2099-05-04', guests: 1 };
    expect((await handle(post('/trips', trip, guest))).status).toBe(201);
    const clash = await handle(post('/trips', { ...trip, checkIn: '2099-05-03', checkOut: '2099-05-06' }, guest));
    expect([clash.status, (await clash.json()).message]).toEqual([409, 'Those dates are already booked']);
    expect((await handle(post('/trips', { ...trip, checkIn: '2099-05-04', checkOut: '2099-05-06' }, guest))).status).toBe(201);
    expect((await handle(get('/host/stays', guest))).status).toBe(403);

    const host = { authorization: `Bearer ${(await login(handle, 'host@staybook.test', 'host-pass-1')).body.accessToken}` };
    const hostStays = await (await handle(get('/host/stays', host))).json();
    expect(hostStays.every((s) => s.hostId === 2)).toBe(true);
    expect(hostStays.find((s) => s.id === 1).bookings).toBe(2);
    expect((await handle(post('/trips', trip, host))).status).toBe(403);
  });

  it('searches and pages 2,000 stays', async () => {
    const handle = createApi();
    const all = await (await handle(get('/stays?pageSize=2000'))).json();
    expect(all.total).toBe(2000);
    const goa = await (await handle(get('/stays?q=goa&pageSize=5&page=2'))).json();
    expect(goa.items).toHaveLength(5);
    expect(goa.items.every((s) => s.city === 'Goa')).toBe(true);
  });
});
```

The single-flight refresh:

```js
import axios from 'axios';
import { expect, it } from 'vitest';
import { api } from '../test/setup.js';
import { http, setAccessToken } from './http.js';

it('refreshes an expired token once, even for three requests failing together', async () => {
  const { data } = await axios.post('/api/auth/login', { email: 'guest@staybook.test', password: 'guest-pass-1' });
  setAccessToken(data.accessToken);
  expect((await http.get('/me')).data.name).toBe('Asha');

  api.clock.now += 61_000; // the 60-second access token has expired
  api.calls = [];
  const results = await Promise.all([http.get('/me'), http.get('/trips'), http.get('/me')]);

  expect(results.map((r) => r.status)).toEqual([200, 200, 200]);
  expect(api.calls.filter((c) => c === 'POST /api/auth/refresh')).toHaveLength(1);
  expect(api.calls.filter((c) => c === 'GET /api/me')).toHaveLength(4); // 2 failed + 2 retried
});

it('turns API errors into Error objects with the server message and status', async () => {
  await expect(http.get('/stays/99999')).rejects.toMatchObject({ message: 'Stay not found', status: 404 });
});
```

And the user-visible flows: redirect to login and back, silent sign-in, roles, sign-out, and the profile form:

```jsx
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderApp } from './test/renderApp.jsx';

describe('authentication and roles', () => {
  it('sends a signed-out user to sign in, then back to the page they wanted', async () => {
    const { router } = await renderApp('/trips');
    // Wait for what the user sees, not just the URL: the URL changes a moment before the page renders.
    await userEvent.type(await screen.findByLabelText('Email'), 'guest@staybook.test');
    expect(router.state.location.pathname).toBe('/login');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong email or password');
    expect(screen.getByLabelText('Email')).toHaveValue('guest@staybook.test'); // from the action's state
    expect(screen.getByLabelText('Password')).toHaveValue(''); // React 19 resets a form after its action

    // user-event remembers what it typed before the reset, so clear the field first.
    await userEvent.clear(screen.getByLabelText('Password'));
    await userEvent.type(screen.getByLabelText('Password'), 'guest-pass-1');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { name: 'Your trips' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/trips');
  });

  it('restores the session after a reload from the refresh cookie (silent sign-in)', async () => {
    await renderApp('/profile', { as: 'guest' });
    expect(await screen.findByText('Checking your session...')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Profile' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Asha' })).toBeInTheDocument();
  });

  it('shows the host link and dashboard only to hosts', async () => {
    const guest = await renderApp('/host', { as: 'guest' });
    expect(await screen.findByRole('alert')).toHaveTextContent('This page is for host or admin accounts.');
    expect(screen.queryByRole('link', { name: 'Host dashboard' })).not.toBeInTheDocument();
    guest.unmount();

    await renderApp('/host', { as: 'host' });
    expect(await screen.findByRole('heading', { name: 'Host dashboard' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Host dashboard' })).toBeInTheDocument();
    expect(await screen.findAllByRole('row')).toHaveLength(21); // header + 20 listings
  });

  it('signing out clears the session and the store', async () => {
    const { store, router } = await renderApp('/trips', { as: 'guest' });
    await screen.findByRole('heading', { name: 'Your trips' });
    expect(store.getState().trips.status).toBe('succeeded');
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(store.getState().trips.status).toBe('idle');
    expect(await screen.findByRole('link', { name: 'Sign in' })).toBeInTheDocument();
  });
});

describe('profile form action', () => {
  it('shows the server error and keeps the typed value, then saves', async () => {
    await renderApp('/profile', { as: 'guest' });
    const input = await screen.findByLabelText('Display name');
    await userEvent.clear(input);
    await userEvent.type(input, 'A');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Name must be at least 2 characters');
    expect(screen.getByLabelText('Display name')).toHaveValue('A');

    await userEvent.type(screen.getByLabelText('Display name'), 'sha R');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Saved.');
    expect(screen.getByRole('link', { name: 'Asha R' })).toBeInTheDocument(); // header updated
  });
});
```

## 13. A Bug the Tests Found

The first version of `verifyJwt` decoded the signature from base64url and compared **bytes**. Trying a tampered token with `curl` (the last character changed from `E` to `x`) still returned `200`.

Why: 32 bytes of signature take 43 base64url characters, and the last character carries 2 bits that don't belong to any byte. Several different last characters decode to the **same** bytes. That's not a way to forge a token (the signature bytes are still the real ones), but a verifier that accepts several spellings of one token is sloppy, and it can break token blacklists and caches keyed on the token string.

The fix compares the signature **text** with the expected text, and a new test changes every position's character to every other base64url character and expects `null` every time. With the old code, that test fails.

## 14. Common Mistakes

| Mistake | What happens | Fix |
|---|---|---|
| Tokens in `localStorage` | Any XSS steals them | Access token in memory, refresh token in an httpOnly cookie |
| Long-lived access tokens | A stolen token works for days | Minutes, plus refresh tokens |
| Each 401 refreshing on its own | Rotation rejects all but one: random sign-outs | One shared refresh promise |
| Retrying the refresh call itself on 401 | Infinite loop | Never retry `/auth/*`; mark retried requests |
| Trusting the role in the frontend | Anyone can edit JavaScript | The server checks the token's role on every request |
| Different errors for "no such email" and "wrong password" | Attackers learn which emails exist | One message for both |
| Storing passwords unhashed, or with a fast hash | A database leak exposes them | scrypt, bcrypt or Argon2 with a salt |
| Cookies without `SameSite` / `HttpOnly` / `Secure` | CSRF, theft by scripts, sending over HTTP | All three in production |
| Redirecting to login while the session is still being checked | Signed-in users flash to the login page on reload | A `'checking'` status |
| Not clearing stores on logout | The next user sees the previous user's data | Reset slices and caches |

## 15. Terms Explained

| Term | Meaning |
|---|---|
| Authentication / authorisation | Proving who you are / deciding what you may do |
| Session | Server-side record of a signed-in user, found by a cookie id |
| JWT | A signed token `header.payload.signature` carrying claims |
| Claim | One field in a JWT payload (`sub`, `exp`, `role`) |
| HMAC / HS256 | A signature made with a shared secret and SHA-256 |
| Access token | Short-lived token sent with API requests |
| Refresh token | Long-lived token used only to get new access tokens |
| Rotation | Replacing the refresh token each time it's used |
| `jti` | JWT id: lets the server revoke one specific token |
| httpOnly cookie | A cookie JavaScript can't read |
| SameSite | Cookie rule limiting cross-site sending (CSRF protection) |
| XSS | Cross-site scripting: an attacker's script running in your page |
| CSRF | Cross-site request forgery: another site making the browser send authenticated requests |
| Interceptor | Code that runs on every request or response |
| Single-flight | Sharing one in-progress operation among all callers |
| Silent sign-in | Restoring a session from the refresh cookie on startup |
| ID token | Google's JWT that proves who signed in |
| scrypt | A deliberately slow password-hashing function |

## 16. Weekly Build - Secure StayBook

1. Run the mock API and log in as each sample account (they're in the project README).
2. Set `ACCESS_TTL_SECONDS=10`, leave the trips page open, wait, and click around. Watch the network tab: one `refresh`, then the retried requests.
3. Break the single-flight on purpose and see the test fail; then restore it.
4. Add a "Sign out everywhere" endpoint that deletes all of the user's refresh tokens, and a button for it.
5. Add an admin-only page that lists users (`GET /api/admin/users`, role `admin`), with the guard and a server check. Test that a host gets `403` from the API even if they type the URL.
6. Optional: create a Google OAuth client and wire up section 10.

**Checklist:**
- [ ] No token ever appears in `localStorage`, `sessionStorage` or the URL
- [ ] Reloading any protected page keeps you signed in
- [ ] Three parallel requests with an expired token cause one refresh
- [ ] Every protected API route is tested for both `401` and `403`

## 17. Interview Questions

1. **Authentication vs authorisation?** Who you are vs what you may do. Failing them gives 401 and 403.
2. **What are the three parts of a JWT?** Header (algorithm), payload (claims), signature over the first two.
3. **Is a JWT's payload secret?** No, it's only base64url-encoded. The signature makes it tamper-proof, not private.
4. **Why have both access and refresh tokens?** Access tokens are short-lived to limit damage if stolen; refresh tokens get new ones without asking the user to sign in again.
5. **Where should an SPA keep tokens?** Access token in memory; refresh token in an httpOnly, Secure, SameSite cookie.
6. **What is refresh-token rotation?** Each refresh issues a new refresh token and invalidates the old one, so a replayed token is rejected.
7. **How do you avoid multiple simultaneous refreshes?** Share one in-flight refresh promise; queued requests wait for it, then retry.
8. **How does the app stay signed in after a reload?** Silent sign-in: on startup it calls the refresh endpoint, which reads the httpOnly cookie.
9. **Are protected routes in React secure?** No. They're UX; the server must enforce authentication and roles on every request.
10. **How does "Sign in with Google" fit with your own JWTs?** Google returns an ID token; your server verifies it (signature, audience, expiry) and issues its own tokens.

## 18. Cheat Sheet

```text
JWT          base64url(header).base64url(payload).HMAC_SHA256(secret, header.payload)   payload is readable!
CLAIMS       sub iat exp jti + your own (role, type)
TOKENS       access: memory, minutes, Authorization: Bearer   refresh: httpOnly cookie, days, rotated
COOKIE       refresh=...; HttpOnly; Secure; SameSite=Strict; Path=/api/auth; Max-Age=604800
AXIOS        request interceptor: add Bearer | response: 401 -> one shared refresh -> retry once
             never retry /auth/*; failed refresh -> sign out
PROVIDER     status: checking | signedIn | signedOut    startup: POST /auth/refresh (silent sign-in)
GUARD        checking -> wait | signedOut -> <Navigate to="/login" state={{ from }}> | wrong role -> 403 UI
LOGOUT       navigate away, POST /auth/logout (server revokes), clear stores and caches
GOOGLE       GoogleLogin -> credential (ID token) -> POST /api/auth/google -> verifyIdToken -> your tokens
STATUS       401 not signed in / expired    403 signed in but not allowed
```
