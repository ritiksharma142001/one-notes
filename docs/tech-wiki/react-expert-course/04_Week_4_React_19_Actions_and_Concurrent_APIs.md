---
mdx:
  format: md
---

# Week 4 - React 19 Actions and Concurrent APIs

> **Goal of this week:** use the APIs that make React 19 different: transitions, Actions, form actions with `useActionState` and `useFormStatus`, optimistic updates with `useOptimistic`, `use` with Suspense, `useDeferredValue`, plus portals, `useImperativeHandle` and focus management for dialogs.
>
> **Prerequisites:** [Week 3](03_Week_3_Authentication_JWT_and_Google_Sign_In.md), and the fundamentals course's forms and hooks weeks.
>
> Previous: [Week 3 - Authentication](03_Week_3_Authentication_JWT_and_Google_Sign_In.md) · Next: [Week 5 - How React Works and Performance](05_Week_5_How_React_Works_and_Performance.md)

## Table of Contents
1. [Urgent and Non-Urgent Updates](#1-urgent-and-non-urgent-updates)
2. [useTransition](#2-usetransition)
3. [Actions: Async Transitions](#3-actions-async-transitions)
4. [Form Actions and useActionState](#4-form-actions-and-useactionstate)
5. [useFormStatus](#5-useformstatus)
6. [useOptimistic](#6-useoptimistic)
7. [use and Suspense](#7-use-and-suspense)
8. [useDeferredValue](#8-usedeferredvalue)
9. [Portals](#9-portals)
10. [useImperativeHandle and Focus Management](#10-useimperativehandle-and-focus-management)
11. [Everything Together: the Stay Page](#11-everything-together-the-stay-page)
12. [Testing These APIs](#12-testing-these-apis)
13. [Common Mistakes](#13-common-mistakes)
14. [Terms Explained](#14-terms-explained)
15. [Weekly Build - Likes, Bookings and Reviews](#15-weekly-build---likes-bookings-and-reviews)
16. [Interview Questions](#16-interview-questions)
17. [Cheat Sheet](#17-cheat-sheet)

---

## 1. Urgent and Non-Urgent Updates

**What is it?** Since React 18, rendering is **concurrent**: React can start rendering an update, pause it, throw it away, and start again with newer data. That lets it treat updates differently:

| Urgent | Non-urgent (transition) |
|---|---|
| Typing, clicking, pressing: the screen must react *now* | Showing results, switching tabs, navigating, saving |
| Must never be interrupted | Can be interrupted by an urgent update, and restarted |
| Plain `setState` | `startTransition(() => setState(...))` |

**Why is it needed?** If filtering 2,000 stays takes 100 ms, a plain update freezes the input for 100 ms on every keystroke. Marking the filtering as non-urgent keeps typing instant.

## 2. useTransition

```jsx
const [isPending, startTransition] = useTransition();

function selectTab(tab) {
  startTransition(() => setTab(tab)); // React may render the new tab in the background
}
```

- `isPending` is `true` while the transition is rendering, so you can dim the old content or show a spinner.
- While a transition renders, React keeps showing the **old** screen instead of a Suspense fallback, which avoids flashing spinners.
- If another transition starts before the first finishes, React drops the first. That's how routers avoid race conditions (week 7's search box relies on it).

## 3. Actions: Async Transitions

**What is it?** In React 19, the function passed to `startTransition` can be **async**. React calls such a function an **Action**. `isPending` stays `true` until the whole async function finishes, including the network request.

```jsx
startTransition(async () => {
  const saved = await save(data);    // isPending is true the whole time
  startTransition(() => setValue(saved));
});
```

Note the second `startTransition`: state updates that come **after an `await`** must be wrapped again to count as part of the transition. (React can't yet track the async context across `await`; this may become unnecessary in a future version.)

## 4. Form Actions and useActionState

**What is it?** In React 19, `<form action={fn}>` accepts a **function**. On submit React calls `fn(formData)` inside a transition. No `onSubmit`, no `preventDefault`, no `useState` per field.

`useActionState(action, initialState)` wraps an action and remembers what it **returned**:

```jsx
const [state, formAction, isPending] = useActionState(async (previousState, formData) => {
  // ...do the work...
  return nextState;          // becomes `state` on the next render
}, initialState);

<form action={formAction}>...</form>
```

The booking form uses it with a Redux thunk:

```jsx
import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { useDispatch } from 'react-redux';
import { bookTrip } from '../store/tripsSlice.js';

function SubmitButton() {
  // useFormStatus reads the state of the <form> this component is inside.
  const { pending } = useFormStatus();
  return (
    <button disabled={pending} className="rounded bg-slate-900 px-3 py-2 text-white disabled:opacity-50">
      {pending ? 'Booking...' : 'Confirm booking'}
    </button>
  );
}

// A React 19 form action: React calls `book` with the FormData when the form is submitted,
// tracks pending state, and keeps the returned value as `state` for the next render.
export default function BookingForm({ stay, onBooked }) {
  const dispatch = useDispatch();
  const [state, formAction] = useActionState(async (previous, formData) => {
    const booking = {
      stayId: stay.id,
      checkIn: formData.get('checkIn'),
      checkOut: formData.get('checkOut'),
      guests: Number(formData.get('guests')),
    };
    try {
      const trip = await dispatch(bookTrip(booking)).unwrap(); // unwrap: throw on rejected
      onBooked?.(trip);
      return { error: null, trip };
    } catch (message) {
      return { error: String(message), values: booking };
    }
  }, { error: null });

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <label className="flex flex-col text-sm">
        Check-in
        <input name="checkIn" type="date" required defaultValue={state.values?.checkIn} className="rounded border px-2 py-1" />
      </label>
      <label className="flex flex-col text-sm">
        Check-out
        <input name="checkOut" type="date" required defaultValue={state.values?.checkOut} className="rounded border px-2 py-1" />
      </label>
      <label className="flex flex-col text-sm">
        Guests (max {stay.maxGuests})
        <input name="guests" type="number" min="1" max={stay.maxGuests} defaultValue={state.values?.guests ?? 1} className="rounded border px-2 py-1" />
      </label>
      {state.error && <p role="alert" className="text-red-700">{state.error}</p>}
      <SubmitButton />
    </form>
  );
}
```

- The action builds the booking from `FormData` and awaits `dispatch(bookTrip(...)).unwrap()`, which throws the server's message on failure.
- It returns `{ error, values }`. The inputs use `defaultValue={state.values?.checkIn}`, so after an error the user's dates are still there to correct.
- **React 19 resets a form after its action finishes** (uncontrolled inputs go back to their `defaultValue`). That's why the values are returned in the state. The login page's test checks that the password field is empty after a failed attempt, and keeps the email.

The profile form shows the same pattern, plus `key` to reset the input after each save:

```jsx
import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { http } from '../api/http.js';
import { useAuth } from '../auth/AuthProvider.jsx';

function SaveButton() {
  const { pending } = useFormStatus();
  return <button disabled={pending} className="rounded bg-slate-900 px-3 py-1 text-white">{pending ? 'Saving...' : 'Save'}</button>;
}

export default function ProfilePage() {
  const { user, updateUser } = useAuth();
  const [state, formAction] = useActionState(
    async (previous, formData) => {
      const name = String(formData.get('name'));
      try {
        const { data } = await http.patch('/me', { name });
        updateUser(data);
        return { message: 'Saved.', error: null, name: data.name };
      } catch (e) {
        return { message: null, error: e.message, name }; // keep what the user typed
      }
    },
    { message: null, error: null, name: user.name },
  );

  return (
    <form action={formAction} className="flex max-w-sm flex-col gap-3">
      <h1 className="text-2xl font-bold">Profile</h1>
      <p className="text-sm text-slate-600">{user.email} · {user.role}</p>
      <label className="flex flex-col">
        Display name
        {/* key resets the uncontrolled input to the latest value after each submit */}
        <input key={state.name} name="name" defaultValue={state.name} className="rounded border px-2 py-1" />
      </label>
      {state.error && <p role="alert">{state.error}</p>}
      {state.message && <p role="status">{state.message}</p>}
      <SaveButton />
    </form>
  );
}
```

## 5. useFormStatus

`useFormStatus()` (from `react-dom`) gives a component the status of the **`<form>` it's inside**: `{ pending, data, method, action }`. Its main use is a reusable submit button that disables itself:

```jsx
function SubmitButton() {
  const { pending } = useFormStatus();
  return <button disabled={pending}>{pending ? 'Booking...' : 'Confirm booking'}</button>;
}
```

It must be called from a component **rendered inside** the form, not from the component that renders the `<form>`. For that one, use `isPending` from `useActionState`.

## 6. useOptimistic

**What is it?** `useOptimistic(state, updateFn)` returns a value that you can change **temporarily** during an Action. When the Action finishes, the temporary value disappears and the real `state` shows again: updated if the server agreed, unchanged if it failed.

**Why is it needed?** A like button that waits 300 ms for the server feels slow. Showing the result instantly and rolling back on failure feels instant, and stays correct.

```jsx
import { useOptimistic, useState, useTransition } from 'react';
import { http } from '../api/http.js';

// useOptimistic shows the result immediately, while the request is still running.
// If the request fails, the optimistic value is dropped and the real state shows again.
export default function LikeButton({ stayId, liked, likes, onSaved }) {
  const [optimistic, toggleOptimistic] = useOptimistic({ liked, likes }, (current) => ({
    liked: !current.liked,
    likes: current.likes + (current.liked ? -1 : 1),
  }));
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState(null);

  function handleClick() {
    setError(null);
    startTransition(async () => {
      toggleOptimistic();
      try {
        const { data } = await http.post(`/stays/${stayId}/like`);
        // State set after an await must be wrapped in startTransition again.
        startTransition(() => onSaved(data));
      } catch (e) {
        setError(e.message);
      }
    });
  }

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={handleClick}
        aria-pressed={optimistic.liked}
        className={`rounded px-3 py-1 ${optimistic.liked ? 'bg-rose-600 text-white' : 'bg-slate-100'}`}
      >
        {optimistic.liked ? 'Liked' : 'Like'} ({optimistic.likes})
      </button>
      {isPending && <span className="text-xs text-slate-500">Saving...</span>}
      {error && (
        <span role="alert" className="text-sm text-red-700">
          {error}
        </span>
      )}
    </div>
  );
}
```

```mermaid
sequenceDiagram
    participant U as User
    participant B as LikeButton
    participant S as Server
    U->>B: click
    B->>B: toggleOptimistic(): shows "Liked (14)" at once
    B->>S: POST /stays/7/like
    alt success
        S-->>B: { liked: true, likes: 14 }
        B->>B: onSaved(data): parent state is now the real value
    else failure (503)
        S-->>B: error
        B->>B: Action ends: optimistic value dropped, "Like (13)" again + error message
    end
```

The real value lives in the parent (`StayPage`), which stores the server's answer. The tests check both endings: the count stays at +1 after success, and goes back with an alert after a `503`.

## 7. use and Suspense

**What is it?** `use(promise)` reads the result of a promise **during render**. If it isn't ready, the component **suspends**: React shows the nearest `<Suspense fallback>` and renders it again when the promise settles. If the promise rejects, the nearest error boundary shows. `use(SomeContext)` also works, and unlike other hooks, `use` may be called inside `if` statements.

```jsx
import { use } from 'react';
import { http } from '../api/http.js';

// use(promise) suspends the component until the promise settles. The promise must be
// created outside render and reused, or every render would start a new request.
const cache = new Map();
export function reviewsFor(stayId) {
  if (!cache.has(stayId)) cache.set(stayId, http.get(`/stays/${stayId}/reviews`).then((r) => r.data));
  return cache.get(stayId);
}
export const clearReviewsCache = () => cache.clear();

export default function Reviews({ reviewsPromise }) {
  const reviews = use(reviewsPromise);
  if (reviews.length === 0) return <p>No reviews yet.</p>;
  return (
    <ul className="flex flex-col gap-2">
      {reviews.map((r) => (
        <li key={r.id} className="rounded border p-2">
          <strong>{r.author}</strong> · {r.rating}/5
          <p>{r.text}</p>
        </li>
      ))}
    </ul>
  );
}
```

**The important rule:** the promise must be **created outside render and reused**. A `fetch` inside the component would create a new promise every render, suspend again, and loop forever. Here a small cache by stay id provides a stable promise, and the page memoises it with `useMemo`. In real apps, the promise usually comes from a framework (Next.js, week 7) or a data library.

On the stay page:

```jsx
<ErrorBoundary fallback={(e) => <p role="alert">Could not load reviews: {e.message}</p>}>
  <Suspense fallback={<p>Loading reviews...</p>}>
    <Reviews reviewsPromise={reviewsPromise} />
  </Suspense>
</ErrorBoundary>
```

## 8. useDeferredValue

**What is it?** `useDeferredValue(value)` returns a copy of `value` that is allowed to **lag behind**. React first re-renders with the old deferred value (fast), then renders again in the background with the new one, and can abandon that background render if the value changes again.

The search page filters 2,000 stays. The input uses `query` (always current); the expensive filtering uses `deferredQuery`:

```jsx
import { useCallback, useDeferredValue, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import VirtualStayList from '../components/VirtualStayList.jsx';
import { useToggle } from '../patterns/useToggle.js';
import { MAX_COMPARE, selectCompareIds, toggleCompare } from '../store/compareSlice.js';
import { useSearchStaysQuery } from '../store/staysApi.js';
import { useUiStore } from '../ui/useUiStore.js';
import { Link } from 'react-router';

export default function SearchPage() {
  const [query, setQuery] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  // useDeferredValue: the input updates at once; the expensive filtering of 2,000 stays
  // uses a value that may lag behind, and React can interrupt that work to keep typing smooth.
  const deferredQuery = useDeferredValue(query);
  const isStale = query !== deferredQuery;

  const { data, isLoading, error } = useSearchStaysQuery({ pageSize: 2000 });
  const compareIds = useSelector(selectCompareIds);
  const dispatch = useDispatch();
  const recentlyViewed = useUiStore((s) => s.recentlyViewed);
  const filters = useToggle();

  const results = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    const limit = maxPrice ? Number(maxPrice) : Infinity;
    return (data?.items ?? []).filter(
      (s) => (!q || s.title.toLowerCase().includes(q) || s.city.toLowerCase().includes(q)) && s.pricePerNight <= limit,
    );
  }, [data, deferredQuery, maxPrice]);

  const onToggleCompare = useCallback((id) => dispatch(toggleCompare(id)), [dispatch]);

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col text-sm">
          Search stays
          <input value={query} onChange={(e) => setQuery(e.target.value)} className="rounded border px-2 py-1" />
        </label>
        <button {...filters.getTogglerProps({ className: 'rounded border px-2 py-1 text-sm' })}>
          {filters.on ? 'Hide filters' : 'More filters'}
        </button>
        {filters.on && (
          <label className="flex flex-col text-sm">
            Max price (INR)
            <select value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} className="rounded border px-2 py-1">
              <option value="">Any</option>
              <option value="2000">2,000</option>
              <option value="5000">5,000</option>
            </select>
          </label>
        )}
      </div>
      <p className="text-sm" aria-live="polite">
        {isLoading ? 'Loading stays...' : `${results.length} of ${data?.total ?? 0} stays`}
        {isStale && ' (updating)'} · comparing {compareIds.length}/{MAX_COMPARE}
      </p>
      {error && <p role="alert">{error.message}</p>}
      <div style={{ opacity: isStale ? 0.6 : 1 }}>
        <VirtualStayList stays={results} compareIds={compareIds} onToggleCompare={onToggleCompare} />
      </div>
      {recentlyViewed.length > 0 && (
        <aside className="text-sm">
          <h2 className="font-semibold">Recently viewed</h2>
          <ul className="flex flex-wrap gap-3">
            {recentlyViewed.map((s) => (
              <li key={s.id}>
                <Link to={`/stays/${s.id}`} className="underline">{s.title}</Link>
              </li>
            ))}
          </ul>
        </aside>
      )}
    </section>
  );
}
```

- `isStale = query !== deferredQuery` dims the list while the new results are being prepared.
- **`useDeferredValue` vs debounce:** debouncing waits a fixed time, even on a fast machine. Deferring has no delay: React does the work as soon as it can, and drops it if the user keeps typing.
- **`useDeferredValue` vs `useTransition`:** use a transition when *you* make the state change (a handler). Use a deferred value when you only *receive* the value (a prop, or state you don't control).

## 9. Portals

**What is it?** `createPortal(children, domNode)` renders children into a different DOM node, usually `document.body`, while keeping them in the same place in the **React** tree.

**Why is it needed?** A dialog inside a card with `overflow: hidden` or a low `z-index` gets clipped. Rendered into `body`, it sits above everything. Because it stays in the React tree, it still gets context (the Redux store, the auth state) and React events bubble to its React parents.

## 10. useImperativeHandle and Focus Management

**`useImperativeHandle(ref, () => api)`** lets a component choose what a parent's ref gets. Here the parent gets `open()` and `close()`, not the raw DOM node, so it can't reach in and break the dialog.

**Focus management** makes dialogs usable with a keyboard and screen readers:
- When it opens, move focus **into** the dialog (to the first field).
- Keep `Tab` **inside** it (a focus trap).
- `Escape` closes it.
- When it closes, move focus **back** to the button that opened it.
- `role="dialog"`, `aria-modal="true"` and `aria-labelledby` give it an accessible name.

```jsx
import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// A dialog rendered into document.body with a portal, so no parent's overflow or z-index
// can clip it. The parent controls it through a ref: modalRef.current.open() / .close().
export default function Modal({ title, children, ref, onClose }) {
  const [isOpen, setIsOpen] = useState(false);
  const panel = useRef(null);
  const content = useRef(null);
  const returnFocusTo = useRef(null);

  // useImperativeHandle chooses what the parent's ref sees: two methods, not the DOM node.
  useImperativeHandle(ref, () => ({
    open() {
      returnFocusTo.current = document.activeElement;
      setIsOpen(true);
    },
    close: () => setIsOpen(false),
  }), []);

  // Focus management: move focus into the dialog when it opens, and give it back when it closes.
  useEffect(() => {
    if (!isOpen) return;
    // Focus the first field of the content (not the Close button), or the panel itself.
    const first = content.current.querySelector('input, select, textarea, button, [href]');
    (first ?? panel.current).focus();
    return () => returnFocusTo.current?.focus?.();
  }, [isOpen]);

  if (!isOpen) return null;

  function close() {
    setIsOpen(false);
    onClose?.();
  }

  function handleKeyDown(e) {
    if (e.key === 'Escape') close();
    if (e.key === 'Tab') {
      // Keep Tab inside the dialog (a "focus trap").
      const items = [...panel.current.querySelectorAll('input, select, textarea, button, [href]')];
      const [firstItem, lastItem] = [items[0], items.at(-1)];
      if (e.shiftKey && document.activeElement === firstItem) {
        e.preventDefault();
        lastItem.focus();
      } else if (!e.shiftKey && document.activeElement === lastItem) {
        e.preventDefault();
        firstItem.focus();
      }
    }
  }

  return createPortal(
    <div className="fixed inset-0 flex items-center justify-center bg-black/40" onMouseDown={close}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-lg bg-white p-5 shadow-xl"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 id="modal-title" className="text-lg font-semibold">
            {title}
          </h2>
          <button type="button" onClick={close} aria-label="Close dialog">
            Close
          </button>
        </div>
        <div ref={content}>{children}</div>
      </div>
    </div>,
    document.body,
  );
}
```

(The native `<dialog>` element with `showModal()` gives you much of this for free in browsers. This course writes it by hand so you can see each part, and because the test DOM doesn't fully implement `<dialog>`.)

## 11. Everything Together: the Stay Page

```jsx
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useAuth } from '../auth/AuthProvider.jsx';
import ErrorBoundary from '../components/ErrorBoundary.jsx';
import LikeButton from '../components/LikeButton.jsx';
import Modal from '../components/Modal.jsx';
import Price from '../components/Price.jsx';
import Tabs from '../patterns/Tabs.jsx';
import { useGetStayQuery } from '../store/staysApi.js';
import { useUiStore } from '../ui/useUiStore.js';
import BookingForm from './BookingForm.jsx';
import Reviews, { reviewsFor } from './Reviews.jsx';

export default function StayPage() {
  const id = Number(useParams().stayId);
  const { status } = useAuth();
  // Refetch when the user signs in, so likedByMe is right for them.
  const { data: stay, isLoading, error } = useGetStayQuery(id, { refetchOnMountOrArgChange: true });
  const addRecentlyViewed = useUiStore((s) => s.addRecentlyViewed);
  const bookingModal = useRef(null);
  const [like, setLike] = useState(null); // the server's latest answer, after a like: { id, liked, likes }
  const [bookedTrip, setBookedTrip] = useState(null);
  const reviewsPromise = useMemo(() => reviewsFor(id), [id]);

  useEffect(() => {
    if (stay) addRecentlyViewed(stay);
  }, [stay, addRecentlyViewed]);

  if (isLoading) return <p>Loading stay...</p>;
  if (error) return <p role="alert">{error.message}</p>;

  const latest = like?.id === id ? like : null; // ignore an answer that belongs to another stay
  const liked = latest?.liked ?? stay.likedByMe;
  const likes = latest?.likes ?? stay.likes;

  return (
    <article className="flex flex-col gap-4">
      <header>
        <h1 className="text-2xl font-bold">{stay.title}</h1>
        <p className="text-slate-600">
          {stay.city} · <Price amount={stay.pricePerNight} /> / night · up to {stay.maxGuests} guests · rating {stay.rating}
        </p>
      </header>
      {status === 'signedIn' ? (
        <div className="flex items-center gap-4">
          <LikeButton key={id} stayId={id} liked={liked} likes={likes} onSaved={(data) => setLike({ id, ...data })} />
          <button onClick={() => bookingModal.current.open()} className="rounded bg-slate-900 px-3 py-1 text-white">
            Book this stay
          </button>
        </div>
      ) : (
        <p>
          <Link to="/login" state={{ from: `/stays/${id}` }} className="underline">Sign in</Link> to like or book this stay.
        </p>
      )}
      {bookedTrip && (
        <p role="status" className="rounded bg-green-50 p-2">
          Booked trip #{bookedTrip.id}: {bookedTrip.checkIn} to {bookedTrip.checkOut}. <Link to="/trips" className="underline">See your trips</Link>
        </p>
      )}
      <Tabs defaultValue="reviews">
        <Tabs.List>
          <Tabs.Tab value="reviews">Reviews</Tabs.Tab>
          <Tabs.Tab value="details">Details</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="reviews">
          <ErrorBoundary fallback={(e) => <p role="alert">Could not load reviews: {e.message}</p>}>
            <Suspense fallback={<p>Loading reviews...</p>}>
              <Reviews reviewsPromise={reviewsPromise} />
            </Suspense>
          </ErrorBoundary>
        </Tabs.Panel>
        <Tabs.Panel value="details">
          <p>Stay #{stay.id}, hosted by host #{stay.hostId}. {stay.likes} people like it.</p>
        </Tabs.Panel>
      </Tabs>
      <Modal ref={bookingModal} title={`Book ${stay.title}`}>
        <BookingForm
          stay={stay}
          onBooked={(trip) => {
            setBookedTrip(trip);
            bookingModal.current.close();
          }}
        />
      </Modal>
    </article>
  );
}
```

- `useGetStayQuery(id, { refetchOnMountOrArgChange: true })` refetches when the page opens, so `likedByMe` is right for whoever is signed in.
- `like` stores the server's latest answer **with its stay id**, so an answer for another stay (if the user moved on quickly) is ignored.
- The booking dialog is opened through its ref: `bookingModal.current.open()`.
- `Tabs` (week 6) holds the reviews and the details.

## 12. Testing These APIs

```jsx
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '../test/setup.js';
import { renderApp } from '../test/renderApp.jsx';
import { useUiStore } from '../ui/useUiStore.js';

const STAY = 7; // "Riverside Cabin 7", which has 3 reviews

// Wait for the page and its suspended reviews to finish loading before interacting.
async function openStay(as) {
  await renderApp(`/stays/${STAY}`, { as });
  await screen.findAllByRole('listitem');
}

describe('stay page', () => {
  it('asks signed-out visitors to sign in, and records the visit', async () => {
    await renderApp(`/stays/${STAY}`);
    expect(await screen.findByRole('heading', { name: 'Riverside Cabin 7' })).toBeInTheDocument();
    expect(screen.getByText(/to like or book this stay/)).toBeInTheDocument();
    expect(useUiStore.getState().recentlyViewed[0]).toEqual({ id: 7, title: 'Riverside Cabin 7' });
  });

  it('loads reviews through use() and Suspense, and switches tabs', async () => {
    await renderApp('/stays/3'); // stay 3 has 3 reviews
    expect(await screen.findByText('Loading reviews...')).toBeInTheDocument();
    expect(await screen.findAllByRole('listitem')).toHaveLength(3);
    await userEvent.click(screen.getByRole('tab', { name: 'Details' }));
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Stay #3');
  });

  it('shows a like at once (optimistic), then keeps the server answer', async () => {
    await openStay('guest');
    const button = await screen.findByRole('button', { name: /^Like \(\d+\)$/ });
    const before = Number(button.textContent.match(/\d+/)[0]);
    await userEvent.click(button);
    expect(screen.getByRole('button', { name: `Liked (${before + 1})` })).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(screen.queryByText('Saving...')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: `Liked (${before + 1})` })).toBeInTheDocument();
  });

  it('rolls the like back when the server fails', async () => {
    await openStay('guest');
    const button = await screen.findByRole('button', { name: /^Like \(\d+\)$/ });
    const label = button.textContent;
    server.use(http.post('*/api/stays/:id/like', () => HttpResponse.json({ message: 'Could not save your like. Try again.' }, { status: 503 })));
    await userEvent.click(button);
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save your like. Try again.');
    expect(screen.getByRole('button', { name: label })).toHaveAttribute('aria-pressed', 'false');
  });

  it('books in a modal: focus moves in, Escape closes it and focus returns', async () => {
    await openStay('guest');
    const open = await screen.findByRole('button', { name: 'Book this stay' });
    await userEvent.click(open);
    const dialog = screen.getByRole('dialog', { name: 'Book Riverside Cabin 7' });
    expect(within(dialog).getByLabelText('Check-in')).toHaveFocus();
    expect(dialog.parentElement.parentElement).toBe(document.body); // rendered through a portal
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(open).toHaveFocus();
  });

  it('books with a form action, then refuses the same dates', async () => {
    await openStay('guest');
    for (let attempt = 1; attempt <= 2; attempt++) {
      await userEvent.click(await screen.findByRole('button', { name: 'Book this stay' }));
      const dialog = screen.getByRole('dialog');
      await userEvent.type(within(dialog).getByLabelText('Check-in'), '2099-02-10');
      await userEvent.type(within(dialog).getByLabelText('Check-out'), '2099-02-12');
      await userEvent.click(within(dialog).getByRole('button', { name: 'Confirm booking' }));
      if (attempt === 1) {
        expect(await screen.findByRole('status')).toHaveTextContent('Booked trip #1: 2099-02-10 to 2099-02-12');
      } else {
        expect(await within(dialog).findByRole('alert')).toHaveTextContent('Those dates are already booked');
        expect(within(dialog).getByLabelText('Check-in')).toHaveValue('2099-02-10'); // kept for correction
      }
    }
  });
});
```

Things worth copying:
- The optimistic test reads the count from the page instead of hard-coding it, then checks it went up **before** the server answered (`Saving...` is still shown).
- The rollback test overrides one route with `server.use(...)` to return `503`.
- The modal test checks focus moves in, `Escape` closes, focus returns, and that the dialog is a direct child of `document.body` (the portal).
- `openStay` waits for the suspended reviews first. Without it, React warned that a component suspended inside an `act` call that wasn't awaited.

## 13. Common Mistakes

| Mistake | What happens | Fix |
|---|---|---|
| Setting state after `await` without `startTransition` | It isn't part of the Action; flicker | Wrap it in `startTransition` again |
| `useFormStatus` in the component that renders the `<form>` | `pending` is always false | Call it in a child inside the form |
| Expecting inputs to keep their values after an action | React 19 resets the form | Return the values in state and use `defaultValue` |
| Creating the promise for `use()` during render | Suspends forever, re-fetches in a loop | Create it outside render, cache it |
| No error boundary around `use()` | A rejected promise crashes the page | Error boundary + Suspense |
| Keeping the optimistic value as the source of truth | Wrong numbers after failures | Real state in the parent; optimistic is temporary |
| Transition around the *input's* state | Typing lags | Inputs urgent; results deferred |
| Dialog without focus management | Keyboard users get lost behind it | Focus in, trap, Escape, focus back |
| `useImperativeHandle` exposing the DOM node | Parents break the component's internals | Expose a small API |

## 14. Terms Explained

| Term | Meaning |
|---|---|
| Concurrent rendering | React can prepare, pause and abandon renders |
| Transition | A non-urgent update that can be interrupted |
| Action | An async function run inside a transition |
| Form action | A function passed to `<form action>`; called with `FormData` |
| `useActionState` | Runs an action and keeps its last return value as state |
| `useFormStatus` | Reads the pending state of the enclosing form |
| Optimistic update | Showing the expected result before the server confirms |
| `use` | Reads a promise or context during render; may suspend |
| Suspend | A component pausing until its data is ready, showing a fallback meanwhile |
| Deferred value | A copy of a value that may lag behind to keep the UI responsive |
| Portal | Rendering into a DOM node outside the parent's DOM |
| Imperative handle | The custom object a component exposes through a ref |
| Focus trap | Keeping keyboard focus inside a dialog |

## 15. Weekly Build - Likes, Bookings and Reviews

1. Build `LikeButton` with `useOptimistic`. Run the mock API with `LIKE_FAIL_RATE=0.5` and watch likes roll back.
2. Build the booking dialog: portal, focus management, `useImperativeHandle`, and a form action with `useActionState` and `useFormStatus`.
3. Show the server's `409` for overlapping dates inside the dialog, keeping the dates.
4. Load reviews with `use()` and Suspense, with an error boundary. Make the reviews endpoint fail once to see the boundary.
5. Add a "Write a review" form action with an optimistic review that appears at once with "(sending)" next to it.
6. Use `useDeferredValue` on the search box and compare it with a 300 ms debounce, typing quickly with CPU throttling on (DevTools > Performance > CPU 4x slowdown).

**Checklist:**
- [ ] Every action shows a pending state
- [ ] Every optimistic update has a tested failure path
- [ ] The dialog works with keyboard only, and focus returns to the button
- [ ] No promise passed to `use()` is created during render

## 16. Interview Questions

1. **What is a transition?** A state update marked non-urgent with `startTransition`; React can interrupt it to handle urgent updates.
2. **What is an Action in React 19?** An async function run in a transition; React tracks its pending state until it finishes.
3. **What does `useActionState` return?** `[state, formAction, isPending]`: the action's last result, a wrapped action to pass to a form, and a pending flag.
4. **Why does a form lose its values after an action?** React 19 resets uncontrolled forms when the action succeeds. Return the values in state if you need to keep them.
5. **Where must `useFormStatus` be called?** In a component rendered inside the `<form>`.
6. **How does `useOptimistic` roll back?** The optimistic value exists only during the Action; when it ends, the real state is shown, so nothing needs undoing.
7. **What does `use(promise)` do, and what's the catch?** Reads a promise in render and suspends until it resolves. The promise must be stable across renders.
8. **`useDeferredValue` vs debouncing?** Deferring has no fixed delay and can be interrupted; debouncing always waits.
9. **Why render modals in a portal?** To escape parent overflow and stacking contexts, while keeping React context and event bubbling.
10. **What does good dialog focus management involve?** Move focus in on open, trap Tab, close on Escape, and restore focus to the trigger on close.

## 17. Cheat Sheet

```text
TRANSITION  const [isPending, startTransition] = useTransition()   startTransition(() => setX(v))
ACTION      startTransition(async () => { const r = await save(); startTransition(() => setX(r)); })
FORM        const [state, formAction, isPending] = useActionState(async (prev, formData) => next, init)
            <form action={formAction}>  <input name="x" defaultValue={state.x} />   (form resets after action)
STATUS      function Submit() { const { pending } = useFormStatus(); ... }   (inside the form; from react-dom)
OPTIMISTIC  const [shown, apply] = useOptimistic(real, (cur, arg) => next)   apply(arg) inside an action
USE         const data = use(stablePromise)   <ErrorBoundary><Suspense fallback>...</Suspense></ErrorBoundary>
DEFERRED    const d = useDeferredValue(value)   isStale = value !== d
PORTAL      createPortal(<Dialog />, document.body)
HANDLE      useImperativeHandle(ref, () => ({ open, close }), [])
DIALOG      role="dialog" aria-modal aria-labelledby; focus in; trap Tab; Escape; focus back
```
