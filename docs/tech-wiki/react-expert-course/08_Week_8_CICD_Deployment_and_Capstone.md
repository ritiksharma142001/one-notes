---
mdx:
  format: md
---

# Week 8 - CI/CD, Deployment and Capstone

> **Goal of this week:** ship a React app the professional way. Production builds and environment variables, a GitHub Actions pipeline that tests and builds every change, deploying a SPA to Netlify, and to AWS with S3, CloudFront, CodeBuild and CodePipeline, caching rules that make deploys safe, and a capstone that pulls the whole course together.
>
> **Prerequisites:** weeks 1-7, a GitHub account. Netlify and AWS accounts for the optional deploys.
>
> Previous: [Week 7 - Next.js and Server Components](07_Week_7_Nextjs_and_Server_Components.md) · Back to the [Course index](00_React_Expert_Course_Index.md)

## Table of Contents
1. [What CI/CD Means](#1-what-cicd-means)
2. [The Production Build](#2-the-production-build)
3. [Environment Variables](#3-environment-variables)
4. [Client-Side Routes on a Static Host](#4-client-side-routes-on-a-static-host)
5. [Caching: Hashed Files and index.html](#5-caching-hashed-files-and-indexhtml)
6. [A GitHub Actions Pipeline](#6-a-github-actions-pipeline)
7. [Deploying to Netlify](#7-deploying-to-netlify)
8. [Deploying to AWS: S3 and CloudFront](#8-deploying-to-aws-s3-and-cloudfront)
9. [AWS CodeBuild and CodePipeline](#9-aws-codebuild-and-codepipeline)
10. [Deploying Next.js](#10-deploying-nextjs)
11. [After the Deploy](#11-after-the-deploy)
12. [Capstone - StayBook](#12-capstone---staybook)
13. [Common Mistakes](#13-common-mistakes)
14. [Terms Explained](#14-terms-explained)
15. [Interview Questions](#15-interview-questions)
16. [Cheat Sheet](#16-cheat-sheet)
17. [What to Learn Next](#17-what-to-learn-next)

---

## 1. What CI/CD Means

| Term | Meaning | In this course |
|---|---|---|
| **CI** (continuous integration) | Every push and pull request is tested and built automatically | GitHub Actions runs `npm ci`, `npm test`, `npm run build` |
| **Continuous delivery** | Every passing change on `main` *can* be released with one click | A deploy job behind a manual approval |
| **Continuous deployment** | Every passing change on `main` *is* released automatically | The same deploy job without the approval |

```mermaid
flowchart LR
    A["git push / pull request"] --> B["CI: install"]
    B --> C["test"]
    C --> D["build"]
    D --> E{"main branch?"}
    E -- no --> F["report on the PR"]
    E -- yes --> G["deploy: upload dist/"]
    G --> H["invalidate CDN cache"]
    H --> I["smoke test the live site"]
```

**Why?** A broken change is caught minutes after it's pushed, by a machine, before it reaches users. Deploys become boring and frequent instead of rare and scary.

## 2. The Production Build

```bash
npm run build      # vite build: writes dist/
npm run preview    # serves dist/ locally, to check the real build
```

A Vite build bundles and minifies the code, removes development-only checks, splits code (week 5), and gives each file a **content hash** in its name:

```text
dist/index.html
dist/assets/index-C9x2kQ7a.css
dist/assets/react-BdJ1fL0e.js
dist/assets/vendor-Dm4pT8sQ.js
dist/assets/index-Ba0kXy3n.js
dist/assets/StayPage-q8Fh2LcM.js
```

The hash changes only when the file's contents change. That's what makes the caching in section 5 safe.

Always check the production build before deploying: some bugs (a missing environment variable, a route that only works with the dev server's fallback) only show up there.

## 3. Environment Variables

In Vite, variables in `.env` files that start with **`VITE_`** are **built into** the JavaScript:

```bash
# .env.production
VITE_API_URL=https://api.example.com
VITE_GOOGLE_CLIENT_ID=1234-abc.apps.googleusercontent.com
```

```js
const api = import.meta.env.VITE_API_URL;
```

**Everything built into frontend code is public.** Anyone can read it in the browser. Put only public values there (API URLs, public client ids, analytics keys meant for browsers). Real secrets (database passwords, API secret keys, JWT secrets) belong on the server only.

| File | Loaded |
|---|---|
| `.env` | Always |
| `.env.local` | Always, ignored by git (for your machine) |
| `.env.development` / `.env.production` | Only in that mode |

In CI, set variables in the pipeline's settings (GitHub: repository *Settings > Secrets and variables > Actions*) and they're available to `npm run build`.

## 4. Client-Side Routes on a Static Host

A SPA has one real file, `index.html`. If a user opens `https://example.com/trips` directly, a plain static host looks for a file called `trips`, doesn't find it, and returns **404**.

The fix: tell the host to serve `index.html` for any path that isn't a real file, and let React Router handle it.

| Host | How |
|---|---|
| Netlify | A redirect rule `/* /index.html 200` (section 7) |
| CloudFront + S3 | Custom error responses: 403 and 404 → `/index.html` with status 200 (section 8) |
| Vercel | A rewrite in `vercel.json` (Vite projects are detected automatically) |
| nginx | `try_files $uri /index.html;` |

## 5. Caching: Hashed Files and index.html

| File | Cache header | Why |
|---|---|---|
| `assets/*-[hash].js/css` | `public, max-age=31536000, immutable` | The name changes whenever the content does, so a cached copy is never wrong. Cache for a year. |
| `index.html` | `no-cache` | It names the current hashed files. If it's cached, users keep loading the old app. |

`no-cache` doesn't mean "don't store"; it means "check with the server before using". The browser revalidates it cheaply each time.

Deploy order matters too: upload the new hashed assets **first**, then `index.html`. Otherwise, for a moment, the live `index.html` points at files that don't exist yet.

Also think about open tabs. Someone who loaded the old `index.html` an hour ago may still request an old lazy chunk (say, the old `StayPage-*.js`) when they click. The pipelines below use `aws s3 sync --delete`, which removes old files at once, so that request would fail. For a busy production site, leave out `--delete` and clean up old assets later (for example with an S3 lifecycle rule), so old tabs keep working.

## 6. A GitHub Actions Pipeline

**What is it?** GitHub Actions runs **workflows**, YAML files in `.github/workflows/`, on GitHub's machines when something happens in the repository. A workflow has **jobs**; each job has **steps**; a step either runs a shell command (`run`) or uses a ready-made action (`uses`).

StayBook's workflow tests and builds every push and pull request, and deploys `main` to AWS:

```yaml
name: CI

on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

jobs:
  test-and-build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm            # reuse ~/.npm between runs, keyed on package-lock.json
      - run: npm ci             # exact versions from package-lock.json; fails if it is out of date
      - run: npm test
      - run: npm run build
      - uses: actions/upload-artifact@v4
        with:
          name: dist
          path: dist
          retention-days: 7

  deploy:
    # Only after tests pass, and only for main (not for pull requests).
    needs: test-and-build
    if: github.ref == 'refs/heads/main' && github.event_name == 'push'
    runs-on: ubuntu-latest
    environment: production     # add required reviewers to this environment for a manual approval step
    permissions:
      contents: read
      id-token: write           # lets the job get short-lived AWS credentials through OIDC (no stored keys)
    steps:
      - uses: actions/download-artifact@v4
        with:
          name: dist
          path: dist
      - uses: aws-actions/configure-aws-credentials@v4
        with:
          role-to-assume: ${{ secrets.AWS_DEPLOY_ROLE_ARN }}
          aws-region: ${{ vars.AWS_REGION }}
      - name: Upload to S3
        run: |
          # Hashed files never change: cache them for a year.
          aws s3 sync dist "s3://${{ vars.S3_BUCKET }}" --delete \
            --exclude index.html --cache-control "public, max-age=31536000, immutable"
          # index.html points at the newest hashed files: never cache it.
          aws s3 cp dist/index.html "s3://${{ vars.S3_BUCKET }}/index.html" \
            --cache-control "no-cache"
      - name: Invalidate CloudFront
        run: aws cloudfront create-invalidation --distribution-id "${{ vars.CLOUDFRONT_DISTRIBUTION_ID }}" --paths /index.html
```

How it works:
- `on` lists the events: pushes to `main`, and every pull request.
- `npm ci` installs the exact versions from `package-lock.json` and fails if the lock file doesn't match `package.json`. Never use `npm install` in CI.
- `cache: npm` reuses downloaded packages between runs.
- The build is uploaded as an **artifact**, so the deploy job ships exactly what was tested.
- `needs: test-and-build` and the `if` make the deploy run only after tests pass, and only on `main`.
- `environment: production` lets you add required reviewers in the repository settings: that turns continuous deployment into continuous delivery with a manual approval.
- `id-token: write` with `configure-aws-credentials` uses **OIDC**: GitHub proves the job's identity to AWS, and AWS hands out short-lived credentials for one IAM role. No long-lived AWS keys are stored in GitHub.

Protect `main` in the repository settings (*Branches > Add rule*): require pull requests and require the `test-and-build` check to pass. Then nobody can merge a change that breaks the tests.

## 7. Deploying to Netlify

Netlify builds the site from your repository and serves it from its CDN. The project's settings file:

```toml
[build]
  command = "npm run build"
  publish = "dist"

[build.environment]
  NODE_VERSION = "22"

# Send API calls to the real backend (replace the URL). Netlify proxies them, so the browser
# sees one origin and the refresh cookie keeps working.
[[redirects]]
  from = "/api/*"
  to = "https://api.example.com/api/:splat"
  status = 200

# Client-side routes: serve index.html for any path that isn't a real file.
[[redirects]]
  from = "/*"
  to = "/index.html"
  status = 200

[[headers]]
  for = "/assets/*"
  [headers.values]
    Cache-Control = "public, max-age=31536000, immutable"
```

- `[build]` tells Netlify the command and the folder to publish.
- The first redirect **proxies** `/api/*` to the real backend. The browser only ever talks to one origin, so the refresh-token cookie from week 3 keeps working and no CORS setup is needed.
- The second is the SPA fallback from section 4. Netlify applies redirects only when no file matches, so real files under `assets/` are still served.
- `[[headers]]` sets the long cache on hashed files.

Steps: push the project to GitHub, then in Netlify choose *Add new site > Import an existing project*, pick the repository, and deploy. Every pull request also gets its own **deploy preview** URL.

## 8. Deploying to AWS: S3 and CloudFront

| Service | Role |
|---|---|
| **S3** | Stores the files (a bucket) |
| **CloudFront** | The CDN: serves the files from locations near users, with HTTPS |
| **ACM** | Free TLS certificate for your domain (must be in `us-east-1` for CloudFront) |
| **Route 53** | DNS for your domain (optional; any DNS works) |
| **IAM** | Permissions for whatever uploads the files |

One-time setup, in order:
1. Create a private S3 bucket (keep *Block all public access* on).
2. Create a CloudFront distribution with the bucket as its origin, using **Origin Access Control (OAC)**, so only CloudFront can read the bucket. Accept the bucket policy CloudFront suggests.
3. Set the **default root object** to `index.html`.
4. Add **custom error responses**: for 403 and 404, respond with `/index.html` and status 200 (the SPA fallback; a private bucket returns 403 for missing files).
5. Optional: add your domain with an ACM certificate and a DNS record pointing to the distribution.
6. Create an IAM role for the pipeline that may only `s3:ListBucket`, `s3:PutObject` and `s3:DeleteObject` on that bucket, and `cloudfront:CreateInvalidation` on that distribution.

Each deploy then runs the commands from the workflow above:

```bash
aws s3 sync dist "s3://$S3_BUCKET" --delete --exclude index.html \
  --cache-control "public, max-age=31536000, immutable"
aws s3 cp dist/index.html "s3://$S3_BUCKET/index.html" --cache-control "no-cache"
aws cloudfront create-invalidation --distribution-id "$CLOUDFRONT_DISTRIBUTION_ID" --paths /index.html
```

Only `index.html` needs invalidating: the hashed files are new names, so no edge location has an old copy of them.

## 9. AWS CodeBuild and CodePipeline

If the team wants the whole pipeline inside AWS instead of GitHub Actions:
- **CodePipeline** watches the repository (through a CodeStar connection to GitHub) and runs stages: *Source → Build → (optional) Approval → Deploy*.
- **CodeBuild** is the Build stage: it starts a container and runs the commands in `buildspec.yml`.

```yaml
# AWS CodeBuild build specification, used by an AWS CodePipeline stage.
# Environment variables S3_BUCKET and CLOUDFRONT_DISTRIBUTION_ID are set on the CodeBuild project.
version: 0.2

phases:
  install:
    runtime-versions:
      nodejs: 22
  pre_build:
    commands:
      - npm ci
  build:
    commands:
      - npm test
      - npm run build
  post_build:
    commands:
      # Stop here if the build failed: post_build runs even after a failed build phase.
      - if [ "$CODEBUILD_BUILD_SUCCEEDING" != "1" ]; then echo "Build failed, not deploying"; exit 1; fi
      - aws s3 sync dist "s3://$S3_BUCKET" --delete --exclude index.html --cache-control "public, max-age=31536000, immutable"
      - aws s3 cp dist/index.html "s3://$S3_BUCKET/index.html" --cache-control "no-cache"
      - aws cloudfront create-invalidation --distribution-id "$CLOUDFRONT_DISTRIBUTION_ID" --paths /index.html

artifacts:
  base-directory: dist
  files:
    - '**/*'

cache:
  paths:
    - /root/.npm/**/*
```

- `install`, `pre_build`, `build` and `post_build` run in order. `post_build` runs **even if the build failed**, so the first command checks `CODEBUILD_BUILD_SUCCEEDING` and stops before deploying a broken build.
- `S3_BUCKET` and `CLOUDFRONT_DISTRIBUTION_ID` are set as environment variables on the CodeBuild project, and its service role needs the permissions from step 6 above.
- `artifacts` passes `dist/` to later stages; you can use CodePipeline's built-in **S3 deploy action** instead of the `aws s3` commands.
- `cache` keeps npm's download folder between builds (turn on caching in the CodeBuild project too).

## 10. Deploying Next.js

Next.js (week 7) needs a server for its dynamic parts, so it isn't just files on S3:

| Option | Notes |
|---|---|
| **Vercel** | Made by the Next.js team; push to GitHub and it works, including streaming, caching and the Proxy |
| **Netlify** | Supports Next.js through its adapter, detected automatically |
| **A Node server or container** | `next build` then `next start` (on EC2, ECS, Cloud Run, a VPS). Set `output: 'standalone'` in `next.config` for a small Docker image |
| **AWS Amplify Hosting** | Managed Next.js hosting on AWS |
| Static export (`output: 'export'`) | Plain files, but no Server Functions, Proxy, streaming or on-demand rendering |

## 11. After the Deploy

- **Smoke test:** open the live site, sign in, and do the main task. Automate it with a short Playwright test against the deployed URL as the last pipeline step.
- **Errors:** report runtime errors from users' browsers with a tool such as Sentry (an error boundary's fallback is a good place to report).
- **Performance:** check Core Web Vitals with Lighthouse or the browser's Performance panel, on a throttled connection.
- **Rollback:** Netlify and Vercel can republish an earlier deploy with one click. On S3, the simplest rollback is re-running the pipeline for the previous commit.

## 12. Capstone - StayBook

The course's main project, a holiday-rental booking app, is in the download. Everything in it was built and tested in weeks 1-8:

| Area | What it shows | Week |
|---|---|---|
| Redux Toolkit | Trips slice with thunks, entity adapter, memoised selectors; compare slice | 1 |
| RTK Query | Stay search, stay details, host dashboard, tag invalidation | 1 |
| Zustand | Currency and recently viewed, persisted | 2 |
| Authentication | JWT access token in memory, rotating refresh cookie, single-flight refresh, silent sign-in, roles | 3 |
| React 19 | Form actions, `useActionState`, `useFormStatus`, `useOptimistic`, `use`, `useDeferredValue` | 4 |
| Dialogs | Portal, `useImperativeHandle`, focus trap and focus return | 4 |
| Performance | Virtualised list of 2,000 stays, lazy routes, vendor chunks, React Compiler, throttling | 5 |
| Patterns | Compound tabs, state reducer + prop getters, render props, HOC, container/presentational | 6 |
| Deployment | GitHub Actions, Netlify, CodeBuild files | 8 |

Running it:

```bash
npm install
npm test           # 36 tests
npm run api        # terminal 1: mock API on port 4000
npm run dev        # terminal 2: http://localhost:5173
```

Sign in as `guest@staybook.test` / `guest-pass-1` (more accounts in the README).

The tests, all through the real mock-API code:

```jsx
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { makeStays } from '../../server/db.js';
import { renderApp } from '../test/renderApp.jsx';

const all = makeStays();

describe('search page', () => {
  it('loads 2,000 stays but keeps only a window of rows in the DOM', async () => {
    renderApp('/');
    expect(await screen.findByText(/2000 of 2000 stays/)).toBeInTheDocument();
    const rows = screen.getAllByTestId('stay-row');
    expect(rows.length).toBeGreaterThan(5);
    expect(rows.length).toBeLessThan(30);
  });

  it('filters as you type, and with the extra price filter', async () => {
    renderApp('/');
    await screen.findByText(/2000 of 2000 stays/);
    await userEvent.type(screen.getByLabelText('Search stays'), 'treehouse');
    const expected = all.filter((s) => s.title.includes('Treehouse')).length;
    await waitFor(() => expect(screen.getByText(new RegExp(`^${expected} of 2000 stays`))).toBeInTheDocument());
    await userEvent.click(screen.getByRole('button', { name: 'More filters' }));
    expect(screen.getByRole('button', { name: 'Hide filters' })).toHaveAttribute('aria-expanded', 'true');
    await userEvent.clear(screen.getByLabelText('Search stays'));
    await userEvent.selectOptions(screen.getByLabelText('Max price (INR)'), '2000');
    const cheap = all.filter((s) => s.pricePerNight <= 2000).length;
    await waitFor(() => expect(screen.getByText(new RegExp(`^${cheap} of 2000 stays`))).toBeInTheDocument());
  });

  it('adds stays to compare, at most three, and shows them side by side', async () => {
    const { router } = await renderApp('/');
    await screen.findByText(/2000 of 2000 stays/);
    const boxes = screen.getAllByRole('checkbox', { name: 'Compare' });
    for (const box of boxes.slice(0, 4)) await userEvent.click(box);
    expect(screen.getByText(/comparing 3\/3/)).toBeInTheDocument();
    expect(boxes[3]).not.toBeChecked();

    await router.navigate('/compare');
    expect(await screen.findByRole('heading', { name: 'Compare stays' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Remove' })).toHaveLength(3));
  });

  it('switches currency everywhere through the Zustand store', async () => {
    renderApp('/');
    await screen.findByText(/2000 of 2000 stays/);
    const firstPrice = () => screen.getAllByTestId('stay-row')[0].textContent;
    expect(firstPrice()).toMatch(/₹/);
    await userEvent.selectOptions(screen.getByLabelText('Currency'), 'USD');
    expect(firstPrice()).toMatch(/\$/);
  });
});
```

```js
import axios from 'axios';
import { describe, expect, it } from 'vitest';
import { setAccessToken } from '../api/http.js';
import { MAX_COMPARE, clearCompare, selectCompareIds, toggleCompare } from './compareSlice.js';
import { makeStore } from './index.js';
import { bookTrip, cancelTrip, fetchTrips, selectAllTrips, selectNightsBooked, selectUpcomingTrips } from './tripsSlice.js';

async function signIn() {
  const { data } = await axios.post('/api/auth/login', { email: 'guest@staybook.test', password: 'guest-pass-1' });
  setAccessToken(data.accessToken);
}

describe('compare slice', () => {
  it('toggles ids and stops at the maximum', () => {
    const store = makeStore();
    [5, 6, 7, 8].forEach((id) => store.dispatch(toggleCompare(id)));
    expect(selectCompareIds(store.getState())).toEqual([5, 6, 7]);
    expect(MAX_COMPARE).toBe(3);
    store.dispatch(toggleCompare(6));
    expect(selectCompareIds(store.getState())).toEqual([5, 7]);
    store.dispatch(clearCompare());
    expect(selectCompareIds(store.getState())).toEqual([]);
  });
});

describe('trips slice with thunks', () => {
  it('fetches, books (sorted by date), cancels, and computes selectors', async () => {
    await signIn();
    const store = makeStore();
    await store.dispatch(fetchTrips());
    expect(store.getState().trips.status).toBe('succeeded');
    expect(selectAllTrips(store.getState())).toEqual([]);

    await store.dispatch(bookTrip({ stayId: 3, checkIn: '2099-08-10', checkOut: '2099-08-12', guests: 1 }));
    await store.dispatch(bookTrip({ stayId: 4, checkIn: '2099-07-01', checkOut: '2099-07-04', guests: 1 }));
    expect(selectAllTrips(store.getState()).map((t) => t.checkIn)).toEqual(['2099-07-01', '2099-08-10']);
    expect(selectNightsBooked(store.getState())).toBe(5);
    expect(selectUpcomingTrips(store.getState(), '2099-07-05').map((t) => t.stayId)).toEqual([3]);

    const firstId = selectAllTrips(store.getState())[0].id;
    await store.dispatch(cancelTrip(firstId));
    expect(selectAllTrips(store.getState())).toHaveLength(1);
  });

  it('puts the server message in the rejected action', async () => {
    await signIn();
    const store = makeStore();
    const action = await store.dispatch(bookTrip({ stayId: 3, checkIn: '2099-08-10', checkOut: '2099-08-09', guests: 1 }));
    expect(action.type).toBe('trips/book/rejected');
    expect(action.payload).toBe('Check-out must be after check-in');
  });

  it('memoised selectors return the same array when nothing changed', async () => {
    const store = makeStore();
    const a = selectUpcomingTrips(store.getState(), '2099-01-01');
    const b = selectUpcomingTrips(store.getState(), '2099-01-01');
    expect(a).toBe(b);
  });
});
```

```js
import { expect, it } from 'vitest';
import { useUiStore } from './useUiStore.js';

it('keeps the 5 most recently viewed stays, newest first, without duplicates, and persists them', () => {
  const { addRecentlyViewed, setCurrency } = useUiStore.getState();
  for (let id = 1; id <= 7; id++) addRecentlyViewed({ id, title: `Stay ${id}` });
  addRecentlyViewed({ id: 4, title: 'Stay 4' });
  setCurrency('USD');
  expect(useUiStore.getState().recentlyViewed.map((s) => s.id)).toEqual([4, 7, 6, 5, 3]);
  const saved = JSON.parse(localStorage.getItem('staybook-ui'));
  expect(saved.state.currency).toBe('USD');
  expect(saved.state.recentlyViewed).toHaveLength(5);
});
```

**Extend it** (pick at least three):
1. Wishlists: a Redux slice, a heart on each row, a wishlist page, persisted on the server.
2. A host flow: create and edit a stay with a multi-step form (React Hook Form + Zod from the fundamentals course), with an image URL preview.
3. A map view with lazy-loaded map code, so the main bundle doesn't grow.
4. Reviews with a form action and an optimistic entry.
5. Real Google sign-in (week 3, section 10).
6. Port the stay pages to Next.js for SEO, keeping the booking flow as Client Components.
7. Deploy it: Netlify for the frontend, and a real backend (for example the [Spring Boot course](../spring-boot-course/00_Spring_Boot_Course_Index.md)'s API) for `/api`.

**Capstone checklist:**
- [ ] `npm test` and `npm run build` pass in CI on every pull request
- [ ] No JS file over 500 kB; pages are lazy
- [ ] Tokens never touch `localStorage`
- [ ] Every action has a pending state and a tested failure path
- [ ] Keyboard-only use works for search, booking and sign-in
- [ ] The README explains how to run, test and deploy it

## 13. Common Mistakes

| Mistake | What happens | Fix |
|---|---|---|
| `npm install` in CI | Different versions from your machine | `npm ci` |
| Secrets in `VITE_` variables | Anyone can read them in the browser | Keep secrets on the server |
| No SPA fallback | Reloading `/trips` gives 404 | `/* /index.html 200` or CloudFront error responses |
| Long cache on `index.html` | Users stuck on the old version | `no-cache` for `index.html`, `immutable` for hashed assets |
| Long-lived AWS keys in GitHub secrets | A leak gives lasting access | OIDC with a narrowly scoped role |
| Deploying from a laptop | Untested, unrepeatable releases | Only the pipeline deploys |
| Public S3 bucket | Files reachable without CloudFront and its HTTPS | Private bucket + Origin Access Control |
| No branch protection | Broken code merged to `main` | Required checks on pull requests |
| Not checking `CODEBUILD_BUILD_SUCCEEDING` in `post_build` | A failed build gets deployed | Exit early if it isn't `1` |

## 14. Terms Explained

| Term | Meaning |
|---|---|
| CI | Automatically testing and building every change |
| Continuous delivery / deployment | Every passing change is releasable / is released automatically |
| Pipeline | The ordered steps from a push to a deploy |
| Workflow / job / step | GitHub Actions' file / unit run on one machine / one command or action |
| Artifact | A file produced by one job and used by a later one |
| `npm ci` | Clean install exactly from the lock file |
| Content hash | Part of a filename derived from its contents |
| Cache invalidation | Telling a CDN to drop cached copies |
| CDN | Content delivery network: servers worldwide that cache your files |
| S3 / CloudFront | AWS file storage / AWS CDN |
| Origin Access Control | Lets only CloudFront read a private S3 bucket |
| OIDC | Here: GitHub proving a job's identity to AWS for short-lived credentials |
| CodeBuild / CodePipeline | AWS build service / AWS pipeline service |
| `buildspec.yml` | CodeBuild's list of build commands |
| Deploy preview | A temporary deployment of a pull request |
| Smoke test | A quick check that the main features work after deploying |

## 15. Interview Questions

1. **What is CI/CD?** Automatically testing and building every change (CI), and releasing passing changes either on demand (delivery) or automatically (deployment).
2. **Why `npm ci` instead of `npm install` in a pipeline?** It installs exactly what the lock file says and fails if the lock file is out of date, so builds are repeatable.
3. **Are `VITE_` environment variables secret?** No. They're built into the JavaScript that every visitor downloads.
4. **Why does reloading a SPA route return 404 on some hosts, and how do you fix it?** The host looks for a matching file. Configure it to serve `index.html` for unknown paths.
5. **How should a SPA's files be cached?** Hashed assets for a year with `immutable`; `index.html` with `no-cache`.
6. **How do you deploy a React SPA on AWS?** Build, upload `dist/` to a private S3 bucket behind CloudFront (with OAC), set the SPA fallback, and invalidate `index.html` after each deploy.
7. **What do CodeBuild and CodePipeline do?** CodePipeline runs the stages from source to deploy; CodeBuild runs the build and test commands from `buildspec.yml`.
8. **How can GitHub Actions deploy to AWS without stored keys?** OIDC: the workflow requests a short-lived token and assumes an IAM role that trusts GitHub.
9. **How do you stop broken code from reaching `main`?** Branch protection with required status checks from CI.
10. **How do you deploy a Next.js app?** On a platform that supports it (Vercel, Netlify, Amplify), or as a Node server or container with `next start`; static export only for fully static sites.

## 16. Cheat Sheet

```text
BUILD        npm run build -> dist/      npm run preview      check the real build before shipping
ENV          VITE_* is public; import.meta.env.VITE_X; secrets stay on the server
FALLBACK     Netlify: /* /index.html 200   CloudFront: 403/404 -> /index.html 200   nginx: try_files $uri /index.html
CACHE        assets/*: max-age=31536000, immutable      index.html: no-cache    invalidate /index.html
GH ACTIONS   on: push/pull_request; checkout -> setup-node (cache npm) -> npm ci -> npm test -> npm run build
             deploy job: needs + if main; environment for approval; id-token: write + OIDC role
S3 DEPLOY    aws s3 sync dist s3://bucket --exclude index.html --cache-control "...immutable"
             aws s3 cp dist/index.html s3://bucket/ --cache-control no-cache
             aws cloudfront create-invalidation --distribution-id X --paths /index.html
CODEBUILD    buildspec.yml phases: install (nodejs: 22) pre_build (npm ci) build (test, build) post_build (deploy)
NEXT.JS      Vercel / Netlify / Amplify / next start in a container (output: 'standalone')
```

## 17. What to Learn Next

- **TypeScript** for React: typed props, hooks and Redux state catch whole classes of bugs before they run.
- **End-to-end testing** with Playwright, run in CI against a preview deploy.
- **Accessibility** in depth: the WAI-ARIA Authoring Practices for menus, comboboxes and grids.
- **React Native** to reuse your React knowledge for mobile apps.
- The **backend**: the [Spring Boot 0 to 1 course](../spring-boot-course/00_Spring_Boot_Course_Index.md) builds the kind of API this app talks to.
