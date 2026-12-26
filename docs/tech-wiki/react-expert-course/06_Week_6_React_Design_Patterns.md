---
mdx:
  format: md
---

# Week 6 - React Design Patterns

> **Goal of this week:** learn the patterns that make components reusable and easy to change: composition, container and presentational components, custom hooks, higher-order components, render props, compound components, the state reducer pattern, prop getters, and controlled-or-uncontrolled components. For each, when to use it and when not to.
>
> **Prerequisites:** [Week 5](05_Week_5_How_React_Works_and_Performance.md), and context from the fundamentals course.
>
> Previous: [Week 5 - How React Works and Performance](05_Week_5_How_React_Works_and_Performance.md) · Next: [Week 7 - Next.js and Server Components](07_Week_7_Nextjs_and_Server_Components.md)

## Table of Contents
1. [Why Patterns](#1-why-patterns)
2. [Composition and children](#2-composition-and-children)
3. [Container and Presentational Components](#3-container-and-presentational-components)
4. [Custom Hooks](#4-custom-hooks)
5. [Higher-Order Components](#5-higher-order-components)
6. [Render Props](#6-render-props)
7. [Compound Components](#7-compound-components)
8. [State Reducer and Prop Getters](#8-state-reducer-and-prop-getters)
9. [Controlled or Uncontrolled Components](#9-controlled-or-uncontrolled-components)
10. [Choosing a Pattern](#10-choosing-a-pattern)
11. [Testing the Patterns](#11-testing-the-patterns)
12. [Common Mistakes](#12-common-mistakes)
13. [Terms Explained](#13-terms-explained)
14. [Weekly Build - A Small Component Library](#14-weekly-build---a-small-component-library)
15. [Interview Questions](#15-interview-questions)
16. [Cheat Sheet](#16-cheat-sheet)

---

## 1. Why Patterns

A design pattern is a known good answer to a problem that keeps coming up. In React the problems are usually:
- **Reuse:** the same behaviour in many places (loading states, toggles, permissions).
- **Flexibility:** the component author can't predict every way it will be used.
- **Separation:** keeping data loading apart from display, so each is simpler.

Hooks replaced several older patterns for *sharing logic*. The patterns for *sharing structure* (composition, compound components) are as important as ever.

## 2. Composition and children

**What is it?** Building components by putting other components **inside** them, instead of adding a prop for every variation.

```jsx
// Configuration by props: grows a new prop for every case
<Card title="Reviews" showIcon iconName="star" footerText="See all" footerLink="/reviews" />

// Composition: the caller decides what goes inside
<Card>
  <Card.Header><StarIcon /> Reviews</Card.Header>
  <ReviewList />
  <Card.Footer><Link to="/reviews">See all</Link></Card.Footer>
</Card>
```

`children` is the simplest slot. For more than one slot, pass elements as named props: `<Layout sidebar={<Filters />} main={<Results />} />`.

Composition also fixes some prop drilling: instead of passing `user` through three layers so the bottom one can render `<Avatar user={user} />`, the top component renders `<Page header={<Avatar user={user} />} />`.

## 3. Container and Presentational Components

**What is it?** Split a feature in two:
- A **container** knows where data comes from: the store, the API, the router, loading and errors.
- A **presentational** component only takes props and returns JSX.

StayBook's trips page is the container (week 1 showed it). The list is presentational:

```jsx
import { nights } from '../lib/money.js';

// Presentational component: no data fetching, no store. Props in, JSX out.
// Easy to test, easy to reuse, easy to show in a component catalogue.
export default function TripList({ trips, onCancel, cancellingId }) {
  if (trips.length === 0) return <p>No upcoming trips.</p>;
  return (
    <ul className="flex flex-col gap-2">
      {trips.map((t) => (
        <li key={t.id} className="flex items-center justify-between rounded border p-3">
          <span>
            <strong>{t.stayTitle}</strong> · {t.checkIn} to {t.checkOut} ({nights(t.checkIn, t.checkOut)} nights, {t.guests} guests)
          </span>
          <button onClick={() => onCancel(t.id)} disabled={cancellingId === t.id} className="text-sm underline">
            {cancellingId === t.id ? 'Cancelling...' : 'Cancel'}
          </button>
        </li>
      ))}
    </ul>
  );
}
```

**Why?** `TripList` can be tested with a plain array, reused in an admin view, or shown in a component catalogue such as Storybook, with no store or network. The container is small and has no markup to get lost in.

**Today:** hooks let one component do both cleanly, so don't split everything. Split when the presentational part is reused, or when it's big enough that mixing data logic in makes it hard to read.

## 4. Custom Hooks

The most common pattern in modern React: put stateful logic in a `use...` function. Every caller gets its own state. StayBook's `useAuth`, `useThrottledCallback`, `useUiStore` and the RTK Query hooks are all this pattern, as were `useDebouncedValue` and `useFavorites` in the fundamentals course.

Use a custom hook when two components need the same **behaviour**. Use a component when they need the same **markup**.

## 5. Higher-Order Components

**What is it?** A **higher-order component (HOC)** is a function that takes a component and returns a new component with extra behaviour: `withRole(Component, roles)`.

```jsx
import { useAuth } from '../auth/AuthProvider.jsx';

// A higher-order component (HOC): a function that takes a component and returns a new one.
// The wrapped component renders only for users with one of the given roles.
export function withRole(Component, roles) {
  function WithRole(props) {
    const { user } = useAuth();
    return user && roles.includes(user.role) ? <Component {...props} /> : null;
  }
  WithRole.displayName = `withRole(${Component.displayName ?? Component.name})`; // nicer in DevTools
  return WithRole;
}
```

It's used for the header's host link, which only hosts and admins see:

```jsx
const HostLink = withRole(() => <NavLink to="/host" className={navClass}>Host dashboard</NavLink>, ['host', 'admin']);
...
<HostLink />
```

**How does it work?** `WithRole` renders the wrapped component with all its props, or nothing. Setting `displayName` makes React DevTools show `withRole(...)` instead of an anonymous component.

**Today:** HOCs were everywhere before hooks (`connect()` from old Redux, `withRouter`). Most new code uses a hook instead (`const { user } = useAuth()`). HOCs are still handy for wrapping many components the same way at their definition: permissions, error boundaries, analytics. Downsides: the wrapping is invisible where the component is used, and stacked HOCs make prop names clash.

## 6. Render Props

**What is it?** A component that takes a **function** as a prop (often `children`) and calls it to decide what to render. The component owns *when* and *with what data*; the caller owns *what it looks like*.

```jsx
// Render props: DataView decides WHEN to show loading, error and empty states;
// the caller decides WHAT the data looks like by passing a function as `children`.
export default function DataView({ isLoading, error, data, isEmpty = (d) => d.length === 0, empty, children }) {
  if (isLoading) return <p>Loading...</p>;
  if (error) return <p role="alert">{error.message ?? 'Request failed'}</p>;
  if (!data || isEmpty(data)) return <p>{empty ?? 'Nothing here yet.'}</p>;
  return children(data);
}
```

The host dashboard uses it, so the loading, error and empty logic isn't repeated on every page:

```jsx
import Price from '../components/Price.jsx';
import DataView from '../patterns/DataView.jsx';
import { useGetHostStaysQuery } from '../store/staysApi.js';

export default function HostPage() {
  const { data, isLoading, error } = useGetHostStaysQuery();
  return (
    <section>
      <h1 className="mb-3 text-2xl font-bold">Host dashboard</h1>
      <DataView isLoading={isLoading} error={error} data={data} empty="You have no listings.">
        {(stays) => (
          <table className="w-full text-left text-sm">
            <thead>
              <tr><th>Stay</th><th>City</th><th>Price</th><th>Bookings</th></tr>
            </thead>
            <tbody>
              {stays.map((s) => (
                <tr key={s.id} className="border-t">
                  <td>{s.title}</td><td>{s.city}</td><td><Price amount={s.pricePerNight} /></td><td>{s.bookings}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </DataView>
    </section>
  );
}
```

**Today:** many render-prop libraries became hooks, but render props are still the right tool when the shared part includes **markup** around the caller's markup, as `DataView` does with its loading and error messages.

## 7. Compound Components

**What is it?** Several components that work together and share state through context: `<Tabs>`, `<Tabs.List>`, `<Tabs.Tab>`, `<Tabs.Panel>`. Like HTML's `<select>` and `<option>`.

```jsx
import { createContext, useContext, useId, useState } from 'react';

// Compound components: <Tabs>, <Tabs.List>, <Tabs.Tab> and <Tabs.Panel> work together
// through a shared context, so the user of Tabs arranges the pieces freely.
const TabsContext = createContext(null);

function useTabs() {
  const ctx = useContext(TabsContext);
  if (!ctx) throw new Error('Tabs.* components must be inside <Tabs>');
  return ctx;
}

export default function Tabs({ defaultValue, children }) {
  const [value, setValue] = useState(defaultValue);
  const baseId = useId(); // unique per Tabs instance, stable across renders and server/client
  return <TabsContext value={{ value, setValue, baseId }}>{children}</TabsContext>;
}

Tabs.List = function TabList({ children }) {
  return (
    <div role="tablist" className="mb-3 flex gap-2 border-b">
      {children}
    </div>
  );
};

Tabs.Tab = function Tab({ value, children }) {
  const { value: selected, setValue, baseId } = useTabs();
  const isSelected = value === selected;
  return (
    <button
      type="button"
      role="tab"
      id={`${baseId}-tab-${value}`}
      aria-selected={isSelected}
      aria-controls={`${baseId}-panel-${value}`}
      onClick={() => setValue(value)}
      className={`px-3 py-1 ${isSelected ? 'border-b-2 border-slate-900 font-semibold' : ''}`}
    >
      {children}
    </button>
  );
};

Tabs.Panel = function TabPanel({ value, children }) {
  const { value: selected, baseId } = useTabs();
  if (value !== selected) return null;
  return (
    <div role="tabpanel" id={`${baseId}-panel-${value}`} aria-labelledby={`${baseId}-tab-${value}`}>
      {children}
    </div>
  );
};
```

Usage on the stay page:

```jsx
<Tabs defaultValue="reviews">
  <Tabs.List>
    <Tabs.Tab value="reviews">Reviews</Tabs.Tab>
    <Tabs.Tab value="details">Details</Tabs.Tab>
  </Tabs.List>
  <Tabs.Panel value="reviews">...</Tabs.Panel>
  <Tabs.Panel value="details">...</Tabs.Panel>
</Tabs>
```

**Why?** The user arranges the pieces freely (tabs below panels, an icon inside a tab, extra markup between them) without the component needing a prop for each arrangement. A single `<Tabs items={[{ label, content }]} />` API looks simpler but breaks down at the first unusual layout.

**Details that matter:**
- `useId()` makes ids that are unique per `Tabs` instance, to link each tab to its panel with `aria-controls` and `aria-labelledby`. Two `Tabs` on one page don't clash.
- `useTabs()` throws a clear error if a piece is used outside `<Tabs>`.
- Real tab components also handle arrow-key navigation between tabs; that's part of the weekly build.

## 8. State Reducer and Prop Getters

Two patterns for **flexible hooks**, both in `useToggle`:

```js
import { useReducer } from 'react';

export const toggleActions = { toggle: 'toggle', on: 'on', off: 'off' };

export function toggleReducer(state, action) {
  switch (action.type) {
    case toggleActions.toggle:
      return { on: !state.on };
    case toggleActions.on:
      return { on: true };
    case toggleActions.off:
      return { on: false };
    default:
      throw new Error(`Unknown action: ${action.type}`);
  }
}

// Two patterns in one hook:
// 1. State reducer: callers can pass their own `reducer` to change how actions behave,
//    without the hook needing a new option for every special case.
// 2. Prop getters: getTogglerProps() returns everything a toggle button needs (aria, onClick),
//    and merges the caller's own props so their onClick runs too.
export function useToggle({ initialOn = false, reducer = toggleReducer } = {}) {
  const [{ on }, dispatch] = useReducer(reducer, { on: initialOn });
  const toggle = () => dispatch({ type: toggleActions.toggle });

  const getTogglerProps = ({ onClick, ...props } = {}) => ({
    'aria-expanded': on,
    type: 'button',
    onClick: (event) => {
      onClick?.(event);
      toggle();
    },
    ...props,
  });

  return { on, toggle, setOn: () => dispatch({ type: 'on' }), setOff: () => dispatch({ type: 'off' }), getTogglerProps };
}
```

**State reducer:** the hook runs every change through a reducer, and callers may pass **their own** reducer. They can change any behaviour without the hook adding options. The test uses one that stops toggling after three clicks: a feature the hook's author never planned for.

**Prop getters:** `getTogglerProps()` returns every prop a toggle button needs (`aria-expanded`, `type`, `onClick`), and **merges** the caller's props, so the caller's `onClick` runs too, instead of being overwritten. The search page's "More filters" button uses it:

```jsx
<button {...filters.getTogglerProps({ className: 'rounded border px-2 py-1 text-sm' })}>
  {filters.on ? 'Hide filters' : 'More filters'}
</button>
```

A **props collection** is the simpler version: a fixed object (`togglerProps`) to spread. Prop getters are better because they can merge.

## 9. Controlled or Uncontrolled Components

Like inputs (fundamentals week 3), your own components can support both modes: **controlled** if the parent passes `value` and `onChange`, **uncontrolled** (keeping their own state) otherwise.

```jsx
function Rating({ value, defaultValue = 0, onChange, max = 5 }) {
  const [internal, setInternal] = useState(defaultValue);
  const isControlled = value !== undefined;
  const current = isControlled ? value : internal;

  function select(n) {
    if (!isControlled) setInternal(n);
    onChange?.(n);
  }

  return (
    <div role="radiogroup" aria-label="Rating">
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <button key={n} role="radio" aria-checked={n === current} onClick={() => select(n)}>
          {n}
        </button>
      ))}
    </div>
  );
}

<Rating defaultValue={3} />                          // uncontrolled: manages itself
<Rating value={rating} onChange={setRating} />       // controlled: the parent owns it
```

Don't switch a component between modes during its life (React warns about this for inputs, for the same reason).

## 10. Choosing a Pattern

| Problem | Pattern |
|---|---|
| Same logic, different markup | Custom hook |
| Same wrapper markup, caller's markup inside | `children` / slots, or render props |
| A group of parts that must cooperate, arranged freely | Compound components |
| Wrap many components the same way at definition time | HOC |
| A reusable hook whose behaviour callers need to tweak | State reducer |
| A hook that hands out props for elements | Prop getters |
| A reusable input-like component | Controlled or uncontrolled |
| Data loading kept apart from display | Container and presentational |

Start with the simplest thing: plain props and `children`. Reach for a pattern when a real second use case appears.

## 11. Testing the Patterns

Patterns are tested by their **behaviour**, through the DOM:

```jsx
import { render, renderHook, act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import DataView from './DataView.jsx';
import Tabs from './Tabs.jsx';
import { toggleActions, toggleReducer, useToggle } from './useToggle.js';

describe('Tabs (compound components)', () => {
  it('shows one panel at a time and links tabs to panels for screen readers', async () => {
    render(
      <Tabs defaultValue="a">
        <Tabs.List>
          <Tabs.Tab value="a">First</Tabs.Tab>
          <Tabs.Tab value="b">Second</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="a">Panel A</Tabs.Panel>
        <Tabs.Panel value="b">Panel B</Tabs.Panel>
      </Tabs>,
    );
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Panel A');
    await userEvent.click(screen.getByRole('tab', { name: 'Second' }));
    expect(screen.getByRole('tab', { name: 'Second' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Panel B');
    expect(screen.getByRole('tabpanel')).toHaveAccessibleName('Second');
  });

  it('explains what is wrong when used outside <Tabs>', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Tabs.Tab value="x">X</Tabs.Tab>)).toThrow('Tabs.* components must be inside <Tabs>');
    vi.restoreAllMocks();
  });
});

describe('useToggle (state reducer + prop getters)', () => {
  it('prop getters merge the caller onClick', async () => {
    const onClick = vi.fn();
    function Demo() {
      const t = useToggle();
      return <button {...t.getTogglerProps({ onClick })}>{t.on ? 'on' : 'off'}</button>;
    }
    render(<Demo />);
    await userEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('button')).toHaveTextContent('on');
    expect(screen.getByRole('button')).toHaveAttribute('aria-expanded', 'true');
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('a custom reducer can change the behaviour: stop toggling after 3 clicks', () => {
    let clicks = 0;
    const limited = (state, action) => (action.type === toggleActions.toggle && ++clicks > 3 ? state : toggleReducer(state, action));
    const { result } = renderHook(() => useToggle({ reducer: limited }));
    for (let i = 0; i < 5; i++) act(() => result.current.toggle());
    expect(result.current.on).toBe(true); // on, off, on, then ignored
  });
});

describe('DataView (render props)', () => {
  it('handles loading, error and empty, and renders data through the function', () => {
    const { rerender } = render(<DataView isLoading>{() => null}</DataView>);
    expect(screen.getByText('Loading...')).toBeInTheDocument();
    rerender(<DataView error={{ message: 'Hosts only' }}>{() => null}</DataView>);
    expect(screen.getByRole('alert')).toHaveTextContent('Hosts only');
    rerender(<DataView data={[]} empty="None">{() => null}</DataView>);
    expect(screen.getByText('None')).toBeInTheDocument();
    rerender(<DataView data={[1, 2]}>{(d) => <p>{d.length} items</p>}</DataView>);
    expect(screen.getByText('2 items')).toBeInTheDocument();
  });
});
```

## 12. Common Mistakes

| Mistake | What happens | Fix |
|---|---|---|
| A prop for every variation | Huge, fragile components | Composition |
| HOC created inside a component's render | A new component each render: state lost, remounts | Create HOCs at module level |
| Stacked HOCs passing props by name | Props silently overwrite each other | Hooks, or explicit prop names |
| Compound pieces used outside the parent | Confusing crash | A context hook that throws a clear error |
| Prop getter that overwrites the caller's `onClick` | Caller's handler never runs | Merge handlers |
| Hard-coded ids in reusable components | Duplicate ids when used twice | `useId()` |
| Switching between controlled and uncontrolled | Lost state, warnings | Decide on the first render |
| Splitting every component into container + view | Twice the files, no gain | Split only when it helps |

## 13. Terms Explained

| Term | Meaning |
|---|---|
| Design pattern | A reusable solution to a common problem |
| Composition | Building components by nesting others, not by adding props |
| Slot | A prop (or `children`) that receives markup |
| Container component | Handles data and state; passes plain props down |
| Presentational component | Props in, JSX out; no data fetching |
| Higher-order component | A function from a component to an enhanced component |
| `displayName` | The name React DevTools shows for a component |
| Render prop | A function prop that a component calls to render |
| Compound components | Components that share implicit state through context |
| `useId` | Hook that generates a unique, stable id |
| State reducer pattern | Letting callers replace a hook's reducer |
| Prop getter | A function returning props to spread, merged with the caller's |
| Props collection | A fixed object of props to spread |
| Controlled / uncontrolled component | State owned by the parent / by the component |

## 14. Weekly Build - A Small Component Library

1. Build `Tabs` as compound components, with `useId` and ARIA. Add arrow-key navigation between tabs (Left/Right, Home/End) and test it.
2. Build `Accordion` the same way (`Accordion.Item`, `Accordion.Trigger`, `Accordion.Content`), with a state reducer prop so callers can allow only one open item.
3. Build `Rating` as a controlled-or-uncontrolled component, and test both modes.
4. Build `DataView` and use it on the trips, host and compare pages.
5. Build a `withErrorBoundary(Component, fallback)` HOC and use it on the reviews panel.
6. Write down one place in StayBook where each pattern is used, and one where it would be overkill.

**Checklist:**
- [ ] Every compound component throws a clear error outside its parent
- [ ] Two instances on one page don't share ids
- [ ] Prop getters merge the caller's handlers
- [ ] Tests use roles and labels, not class names

## 15. Interview Questions

1. **What is composition in React, and why prefer it?** Building UIs by nesting components (often via `children`) instead of configuring with many props. More flexible, simpler components.
2. **Container vs presentational components?** Containers handle data and state; presentational components only render props. Hooks made the split optional.
3. **What is a higher-order component?** A function that takes a component and returns a new one with added behaviour.
4. **Why have hooks replaced many HOCs?** Hooks share logic without wrapping, without name clashes, and with visible data flow.
5. **What is a render prop?** A function prop that a component calls to let the caller decide what to render with its data.
6. **What are compound components?** A set of components sharing implicit state through context, like `<Tabs>` with `<Tabs.Tab>` and `<Tabs.Panel>`.
7. **What is the state reducer pattern?** A hook or component accepts a custom reducer so callers can change how state transitions work.
8. **What are prop getters?** Functions that return the props an element needs, merged with the caller's own props.
9. **How do you make a component work controlled or uncontrolled?** Use the `value` prop if it's defined, otherwise internal state; always call `onChange`.
10. **Why use `useId`?** To generate unique ids for accessibility attributes that don't clash between instances and match between server and client.

## 16. Cheat Sheet

```text
COMPOSITION   <Card><Card.Header/>...</Card>   slots: <Layout sidebar={<A/>} main={<B/>} />
CONTAINER     Page: store/API/loading -> <View data={...} onX={...} />   View: props -> JSX
CUSTOM HOOK   function useThing() { ...hooks...; return api }      same logic, different markup
HOC           const withX = (C) => function WithX(p) { ...; return <C {...p} /> }   module level; displayName
RENDER PROP   <DataView data={d}>{(items) => <List items={items} />}</DataView>
COMPOUND      const Ctx = createContext(); Tabs.Tab = ...useContext(Ctx)...; throw outside parent
IDS           const id = useId()   aria-controls / aria-labelledby
STATE REDUCER useToggle({ reducer: (s, a) => custom ?? toggleReducer(s, a) })
PROP GETTER   getTogglerProps({ onClick, ...rest }) => ({ 'aria-expanded': on, onClick: e => { onClick?.(e); toggle() }, ...rest })
CONTROLLED?   const isControlled = value !== undefined; const current = isControlled ? value : internal
```
