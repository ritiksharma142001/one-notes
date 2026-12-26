---
mdx:
  format: md
---

# Week 4 - Forms and Validation

> **Goal of this week:** build forms that are pleasant to use and hard to break. Plain controlled forms, uncontrolled forms with `FormData`, React Hook Form, schema validation with Zod, showing errors accessibly, and error boundaries for when rendering itself fails.
>
> **Prerequisites:** [Week 3](03_Week_3_State_Props_and_Events.md): state, events, controlled inputs.
>
> Previous: [Week 3 - State, Props and Events](03_Week_3_State_Props_and_Events.md) · Next: [Week 5 - Hooks in Depth](05_Week_5_Hooks_in_Depth.md)

## Table of Contents
1. [Why Forms Are Hard](#1-why-forms-are-hard)
2. [A Controlled Form by Hand](#2-a-controlled-form-by-hand)
3. [Uncontrolled Forms and FormData](#3-uncontrolled-forms-and-formdata)
4. [React Hook Form](#4-react-hook-form)
5. [Zod: Validation as a Schema](#5-zod-validation-as-a-schema)
6. [Connecting Zod to React Hook Form](#6-connecting-zod-to-react-hook-form)
7. [The Booking Form](#7-the-booking-form)
8. [Accessible Errors](#8-accessible-errors)
9. [Server Errors: Never Trust the Browser Alone](#9-server-errors-never-trust-the-browser-alone)
10. [Error Boundaries](#10-error-boundaries)
11. [Testing the Rules](#11-testing-the-rules)
12. [Common Mistakes](#12-common-mistakes)
13. [Terms Explained](#13-terms-explained)
14. [Weekly Build - Booking Form](#14-weekly-build---booking-form)
15. [Interview Questions](#15-interview-questions)
16. [Cheat Sheet](#16-cheat-sheet)

---

## 1. Why Forms Are Hard

A real form needs much more than inputs and a button:

| Need | Example |
|---|---|
| Field rules | Email must look like an email; guests 1 to 4 |
| Cross-field rules | Check-out after check-in |
| When to show errors | Not while the user is still typing their first character; definitely on submit |
| Conversion | Inputs give strings; you need numbers and dates |
| Submission state | Disable the button while sending; show success or a server error |
| Accessibility | Errors linked to fields, so screen readers announce them |

You can do all of this with `useState` (section 2), and for one or two fields you should. For bigger forms, a form library plus a schema keeps the code short and the rules in one place.

## 2. A Controlled Form by Hand

The project's sign-in page is a small controlled form with no library:

```jsx
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useAuth } from '../auth/AuthContext.jsx';

// A plain controlled form, without any form library, to compare with BookingForm.
export default function LoginPage() {
  const [name, setName] = useState('');
  const [touched, setTouched] = useState(false);
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const error = name.trim().length < 2 ? 'Enter at least 2 characters' : null;

  function handleSubmit(event) {
    event.preventDefault();
    setTouched(true);
    if (error) return;
    signIn(name.trim());
    navigate(location.state?.from ?? '/account', { replace: true });
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex max-w-sm flex-col gap-3">
      <h1 className="text-2xl font-bold">Sign in</h1>
      <label className="flex flex-col">
        Your name
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => setTouched(true)}
          aria-invalid={touched && !!error}
          className="rounded border px-2 py-1"
        />
      </label>
      {touched && error && <p className="text-sm text-red-700">{error}</p>}
      <button className="rounded bg-slate-900 px-3 py-2 text-white">Sign in</button>
    </form>
  );
}
```

**How does it work?**
- `name` is state; the error message is **derived** from it, not stored.
- `touched` waits until the user leaves the field (`onBlur`) or submits before showing the error.
- `noValidate` turns off the browser's own popup validation so the form shows our messages instead.
- `aria-invalid` tells assistive technology that the field has a problem.
- On success it signs in and navigates (week 6 explains `useNavigate` and `location.state`).

## 3. Uncontrolled Forms and FormData

**What is it?** Let the DOM keep the input values and read them all once, on submit:

```jsx
function NewsletterForm({ onSubscribe }) {
  function handleSubmit(e) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget)); // { email: '...', city: '...' }
    onSubscribe(data);
    e.currentTarget.reset();
  }
  return (
    <form onSubmit={handleSubmit}>
      <input name="email" type="email" required />
      <input name="city" defaultValue="Goa" />  {/* defaultValue, not value */}
      <button>Subscribe</button>
    </form>
  );
}
```

**Why use it?** No re-render on every keystroke, and very little code. Each input needs a `name`. React 19's form **actions** build on this idea (expert course, week 4).

| | Controlled | Uncontrolled |
|---|---|---|
| Value lives in | React state | The DOM |
| Re-renders while typing | Yes | No |
| Live validation, formatting, dependent fields | Easy | Harder |
| Code for a simple form | More | Less |

React Hook Form is uncontrolled underneath, which is why it's fast, but it gives you the conveniences of controlled forms.

## 4. React Hook Form

```bash
npm install react-hook-form
```

**What is it?** A small library that registers your inputs, tracks values, touched fields and errors, and runs validation, without re-rendering the whole form on every keystroke.

```jsx
import { useForm } from 'react-hook-form';

function ContactForm({ onSend }) {
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    defaultValues: { email: '', message: '' },
  });

  return (
    <form onSubmit={handleSubmit(onSend)} noValidate>
      <input {...register('email', { required: 'Email is required' })} />
      {errors.email && <p>{errors.email.message}</p>}
      <textarea {...register('message', { minLength: { value: 10, message: 'At least 10 characters' } })} />
      {errors.message && <p>{errors.message.message}</p>}
      <button disabled={isSubmitting}>Send</button>
    </form>
  );
}
```

| API | What it does |
|---|---|
| `register('name', rules?)` | Returns `name`, `ref`, `onChange` and `onBlur` to spread onto an input |
| `handleSubmit(fn)` | Validates, then calls `fn(values)` only if everything passes |
| `formState.errors` | `{ field: { message } }` for each failing field |
| `formState.isSubmitting` | `true` while an async `fn` is running |
| `watch('field')` | Reads a value live (re-renders when it changes) |
| `reset(values?)` | Clears the form, or loads new values |
| `setError('field', { message })` | Shows an error from somewhere else, such as the server |
| `defaultValues` | Starting values; also what `reset()` returns to |

By default errors appear after the first submit, then update as the user fixes them. `useForm({ mode: 'onBlur' })` shows them when leaving each field instead.

## 5. Zod: Validation as a Schema

```bash
npm install zod @hookform/resolvers
```

**What is it?** Zod lets you describe the shape of valid data once, as a **schema**, and then check any value against it.

**Why is it needed?** The rules live in one place, outside the component, and are easy to test. The same schema can validate API responses, URL parameters, or (in a Node backend) request bodies.

```js
import { z } from 'zod';

const signup = z.object({
  email: z.email({ error: 'Enter a valid email' }),
  age: z.coerce.number().int().min(18, { error: 'You must be 18 or over' }),
});

signup.safeParse({ email: 'a@b.co', age: '21' });
// { success: true, data: { email: 'a@b.co', age: 21 } }   <- '21' became 21

signup.safeParse({ email: 'nope', age: '12' }).error.issues.map((i) => i.message);
// ['Enter a valid email', 'You must be 18 or over']
```

| Piece | Meaning |
|---|---|
| `z.string()`, `z.number()`, `z.boolean()`, `z.object({...})`, `z.array(...)`, `z.enum([...])` | Types |
| `.min()`, `.max()`, `.int()`, `.trim()`, `.regex()`, `.optional()` | Refinements on a type |
| `z.email()`, `z.url()` | Common string formats (Zod 4 has them at the top level) |
| `z.coerce.number()` | Converts the input with `Number()` first: perfect for form fields |
| `.refine(check, { error, path })` | A custom rule; `path` says which field gets the error |
| `parse` / `safeParse` | Throws on failure / returns `{ success, data \| error }` |

Zod 4 uses `{ error: '...' }` for custom messages. Older tutorials use `{ message: '...' }`, from Zod 3.

The booking schema. It's a **function**, because the guest limit depends on the stay, and because tests need to fix "today":

```js
import { z } from 'zod';

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

// A function, because the guest limit depends on the stay being booked.
// `today` is a parameter so tests can pin the date.
export function bookingSchema({ maxGuests, today = new Date().toISOString().slice(0, 10) }) {
  return z
    .object({
      name: z.string().trim().min(2, { error: 'Enter your full name' }),
      email: z.email({ error: 'Enter a valid email address' }),
      checkIn: z.string().regex(isoDate, { error: 'Pick a check-in date' }),
      checkOut: z.string().regex(isoDate, { error: 'Pick a check-out date' }),
      // Inputs always give strings; coerce turns "2" into 2 before checking it.
      guests: z.coerce
        .number({ error: 'Enter the number of guests' })
        .int()
        .min(1, { error: 'At least 1 guest' })
        .max(maxGuests, { error: `This stay takes at most ${maxGuests} guests` }),
    })
    .refine((b) => b.checkIn >= today, { error: 'Check-in cannot be in the past', path: ['checkIn'] })
    .refine((b) => b.checkOut > b.checkIn, { error: 'Check-out must be after check-in', path: ['checkOut'] });
}
```

## 6. Connecting Zod to React Hook Form

`zodResolver(schema)` lets React Hook Form use a Zod schema instead of per-field rules:

```jsx
const { register, handleSubmit, formState: { errors } } = useForm({
  resolver: zodResolver(schema),
  defaultValues: { ... },
});
```

Now `handleSubmit(fn)` runs the schema, maps each Zod issue to its field in `errors`, and calls `fn` with the **parsed** data. `guests` arrives as a number, because of `z.coerce`.

## 7. The Booking Form

```jsx
import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { useCreateBooking } from '../api/stays.js';
import { bookingTotal, formatInr, nightsBetween } from '../lib/price.js';
import { bookingSchema } from './bookingSchema.js';

function Field({ label, error, children }) {
  return (
    <label className="flex flex-col text-sm">
      {label}
      {children}
      {error && <span className="text-red-700">{error.message}</span>}
    </label>
  );
}

export default function BookingForm({ stay }) {
  const schema = useMemo(() => bookingSchema({ maxGuests: stay.maxGuests }), [stay.maxGuests]);
  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { name: '', email: '', checkIn: '', checkOut: '', guests: 1 },
  });
  const booking = useCreateBooking();

  // watch re-renders this component when these fields change, for the live price.
  const nights = nightsBetween(watch('checkIn'), watch('checkOut'));
  const price = bookingTotal(stay.pricePerNight, nights);

  async function onSubmit(values) {
    // Only runs when the schema passes. The server checks again: never trust the browser alone.
    await booking.mutateAsync({ ...values, stayId: stay.id }).catch(() => {});
  }

  if (booking.isSuccess) {
    return (
      <div role="status" className="rounded border border-green-300 bg-green-50 p-4">
        <p className="font-semibold">Booked! Reference #{booking.data.id}</p>
        <button
          className="mt-2 underline"
          onClick={() => {
            booking.reset();
            reset();
          }}
        >
          Make another booking
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-3 rounded border bg-white p-4">
      <h2 className="text-lg font-semibold">Book this stay</h2>
      <Field label="Full name" error={errors.name}>
        <input {...register('name')} className="rounded border px-2 py-1" />
      </Field>
      <Field label="Email" error={errors.email}>
        <input type="email" {...register('email')} className="rounded border px-2 py-1" />
      </Field>
      <div className="flex gap-3">
        <Field label="Check-in" error={errors.checkIn}>
          <input type="date" {...register('checkIn')} className="rounded border px-2 py-1" />
        </Field>
        <Field label="Check-out" error={errors.checkOut}>
          <input type="date" {...register('checkOut')} className="rounded border px-2 py-1" />
        </Field>
      </div>
      <Field label="Guests" error={errors.guests}>
        <input type="number" {...register('guests')} className="w-24 rounded border px-2 py-1" />
      </Field>
      {nights > 0 && (
        <p className="text-sm" data-testid="price">
          {nights} {nights === 1 ? 'night' : 'nights'}: {formatInr(price.base)} + fee {formatInr(price.serviceFee)} ={' '}
          <strong>{formatInr(price.total)}</strong>
        </p>
      )}
      {booking.isError && <p role="alert">{booking.error.message}</p>}
      <button disabled={isSubmitting} className="rounded bg-slate-900 px-3 py-2 text-white disabled:opacity-50">
        {isSubmitting ? 'Booking...' : 'Book now'}
      </button>
    </form>
  );
}
```

Walking through it:
- **`useMemo`** builds the schema only when the guest limit changes (week 5 explains `useMemo`).
- **`Field`** is a tiny component for label + input + error, so the form isn't repetitive.
- **`watch`** reads the dates live to show the price before submitting. The price is derived; it isn't state.
- **`onSubmit`** runs only with valid data. It sends the booking with `useCreateBooking`, a mutation hook from week 7. For now, think of it as "a function that POSTs and remembers whether it succeeded".
- After success it shows a confirmation, and "Make another booking" resets both the request state and the form.

## 8. Accessible Errors

People using screen readers need to know a field has an error, and what it says:

- Wrap inputs in a `<label>` (as `Field` does) or link them with `htmlFor`/`id`. Tests and screen readers then find the field by its label: `getByLabelText('Email')`.
- Set `aria-invalid="true"` on fields with errors.
- Use `role="alert"` for messages that appear after an action (server errors), so they are announced at once.
- Use `role="status"` for good news, such as "Booked!", which is announced politely.
- Don't rely on colour alone: the message text says what's wrong.

## 9. Server Errors: Never Trust the Browser Alone

Browser validation is for **user experience**. Anyone can skip it (with `curl`, or the dev tools), so the server must check everything again. The mock API does that in `checkBooking` (week 2's `server/data.js`).

When the server says no, show its message. In `BookingForm` the mutation's error is shown in a `role="alert"` paragraph. The test in section 11 makes the server reply `409 Those dates are taken` and checks that the message appears.

For errors that belong to one field, call `setError('email', { message: 'Already registered' })` in your submit handler.

## 10. Error Boundaries

**What is it?** A component that catches errors thrown **while rendering** its children and shows a fallback instead of a blank page.

**Why is it needed?** Without one, any render error unmounts the whole app. With one, only the broken part is replaced.

```jsx
import { Component } from 'react';

// Error boundaries must still be class components: there is no hook for componentDidCatch.
export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Render failed:', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        this.props.fallback ?? (
          <div role="alert" className="rounded border border-red-300 bg-red-50 p-4">
            <p className="font-semibold">Something went wrong.</p>
            <button className="mt-2 underline" onClick={() => this.setState({ error: null })}>
              Try again
            </button>
          </div>
        )
      );
    }
    return this.props.children;
  }
}
```

**How does it work?**
- It must be a **class component**: `getDerivedStateFromError` and `componentDidCatch` have no hook equivalents yet. (Many projects use the small `react-error-boundary` package instead of writing their own.)
- `getDerivedStateFromError` switches to the fallback; `componentDidCatch` is for logging.
- "Try again" clears the error and renders the children again.
- The project wraps every page in one (in `Layout`, week 6).

Error boundaries do **not** catch errors in event handlers, in `setTimeout`, or in async code. Use `try`/`catch` there and put the error in state.

## 11. Testing the Rules

The schema is plain JavaScript, so its tests are short. (Week 8 covers Vitest; for now, read them as examples of what the rules do.)

```js
import { describe, expect, it } from 'vitest';
import { bookingSchema } from './bookingSchema.js';

const schema = bookingSchema({ maxGuests: 4, today: '2027-01-01' });
const valid = { name: 'Asha Rao', email: 'asha@example.com', checkIn: '2027-01-10', checkOut: '2027-01-12', guests: '2' };
const messages = (input) => schema.safeParse(input).error?.issues.map((i) => `${i.path.join('.')}: ${i.message}`) ?? [];

describe('bookingSchema', () => {
  it('accepts a valid booking and turns guests into a number', () => {
    const result = schema.safeParse(valid);
    expect(result.success).toBe(true);
    expect(result.data.guests).toBe(2);
  });

  it('rejects too many guests with the stay limit in the message', () => {
    expect(messages({ ...valid, guests: '5' })).toEqual(['guests: This stay takes at most 4 guests']);
  });

  it('rejects check-out on or before check-in', () => {
    expect(messages({ ...valid, checkOut: '2027-01-10' })).toEqual(['checkOut: Check-out must be after check-in']);
  });

  it('rejects past dates and a bad email together', () => {
    expect(messages({ ...valid, email: 'nope', checkIn: '2026-12-30' })).toEqual([
      'email: Enter a valid email address',
      'checkIn: Check-in cannot be in the past',
    ]);
  });
});
```

## 12. Common Mistakes

| Mistake | What happens | Fix |
|---|---|---|
| Forgetting `noValidate` | Browser popups and your messages fight | `<form noValidate>` |
| `Number(value)` without checking `''` | Empty field becomes 0, passes `min(0)` | `z.coerce.number()` with `.min(1)`, or check `''` |
| Validating only in the browser | Bad data reaches your database | Validate again on the server |
| Showing errors while typing the first letter | Annoying | Show after blur or submit |
| `{ message: '...' }` in Zod 4 | Still works, but is deprecated | `{ error: '...' }` |
| Cross-field rule without `path` | Error not shown next to any field | `.refine(fn, { path: ['checkOut'] })` |
| Expecting an error boundary to catch a failed `fetch` | It doesn't: that's async | Handle it in the request code (week 7) |
| Inputs with no label | Unusable with a screen reader; hard to test | `<label>` around or `htmlFor` |
| Double submits | Two bookings | Disable the button while `isSubmitting` |

## 13. Terms Explained

| Term | Meaning |
|---|---|
| Controlled form | Every field's value is in React state |
| Uncontrolled form | Values stay in the DOM; read them on submit |
| `FormData` | Browser API that reads all named fields of a form |
| `defaultValue` | Starting value of an uncontrolled input |
| React Hook Form | A form library: registration, validation and form state with few re-renders |
| `register` | Connects an input to React Hook Form |
| Resolver | An adapter that lets React Hook Form use a schema library |
| Schema | A description of valid data that values can be checked against |
| Zod | A schema validation library for JavaScript and TypeScript |
| Coercion | Converting a value to the expected type before validating |
| Refinement | A custom validation rule added to a schema |
| Touched | The user has visited (focused and left) a field |
| `aria-invalid` | Accessibility attribute marking a field as having an error |
| Error boundary | A component that catches render errors in its children and shows a fallback |

## 14. Weekly Build - Booking Form

1. Add the booking schema and its tests.
2. Build `BookingForm` with React Hook Form and `zodResolver`. For now, make `onSubmit` wait 500 ms (`await new Promise(r => setTimeout(r, 500))`) and then show "Booked!".
3. Show the live price (nights, fee and total) using `watch` and the week-2 price helpers.
4. Add a "Special requests" text area: optional, at most 200 characters, with a live "123/200" counter.
5. Add a "Promo code" field: if filled, it must be `STAY10`, and then the total drops by 10%. Put the rule in the schema.
6. Wrap the form in an `ErrorBoundary`, make a component throw on purpose, and check that the rest of the page still works.

**Checklist:**
- [ ] Submitting an empty form shows every error and sends nothing
- [ ] `guests` reaches `onSubmit` as a number
- [ ] Every input is found by `getByLabelText` in the browser console: `document.querySelector('label')`
- [ ] The button is disabled while submitting
- [ ] The schema has tests for each rule

## 15. Interview Questions

1. **Controlled vs uncontrolled forms: when would you pick each?** Controlled for live validation, formatting or dependent fields; uncontrolled for simple forms where you only need the values on submit.
2. **Why use React Hook Form?** Less code, built-in validation and form state, and few re-renders, because inputs stay uncontrolled.
3. **What does `handleSubmit` do?** Prevents the default submit, runs validation, and calls your function with the values only if they're valid.
4. **Why put validation in a Zod schema rather than in the component?** One source of truth, testable on its own, reusable on the server, and it can convert types.
5. **What is `z.coerce.number()` for?** Form inputs give strings; coercion converts them before validation.
6. **How do you validate one field against another?** `.refine()` on the object, with `path` pointing at the field that should show the error.
7. **Is client-side validation enough?** No. It's for user experience; the server must validate everything again.
8. **What is an error boundary?** A component that catches errors during rendering of its children and shows a fallback UI.
9. **What doesn't an error boundary catch?** Errors in event handlers, async code, server rendering, and in the boundary itself.
10. **How do you make form errors accessible?** Labels linked to inputs, `aria-invalid`, readable text (not just colour), and `role="alert"` for errors that appear after an action.

## 16. Cheat Sheet

```text
BY HAND     const [v, setV] = useState('')  error = derived  touched on blur  <form noValidate>
FORMDATA    Object.fromEntries(new FormData(e.currentTarget))   inputs need name, use defaultValue
RHF         const { register, handleSubmit, watch, reset, setError, formState: { errors, isSubmitting } } = useForm({ defaultValues })
            <input {...register('email')} />   <form onSubmit={handleSubmit(onValid)}>
ZOD         z.object({ email: z.email({ error }), n: z.coerce.number().int().min(1) })
            .refine(v => v.b > v.a, { error, path: ['b'] })   schema.safeParse(x)
RESOLVER    useForm({ resolver: zodResolver(schema) })      import { zodResolver } from '@hookform/resolvers/zod'
A11Y        <label>Text<input/></label>   aria-invalid   role="alert" (errors)   role="status" (success)
BOUNDARY    class with static getDerivedStateFromError + componentDidCatch; not for async/handlers
```
