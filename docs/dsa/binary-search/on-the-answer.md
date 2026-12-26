---
title: Binary search on the answer
sidebar_label: 3. Search on the answer
sidebar_position: 3
description: 'Koko, book allocation, aggressive cows and twenty more problems with one shared pattern in Java.'
---

Here the array isn't searched at all. The **answer** is.

If a speed of 7 is fast enough, then 8 is too. So the answers go "no, no, no, yes, yes, yes", and binary search finds the first yes. Every problem on this page has the same three parts:

1. The smallest and largest possible answer.
2. A check: "does this answer work?"
3. A binary search between them.

**The brute force is always the same:** try the possible answers one by one, using the same check. It is written out once, for Koko. After that, a second approach appears only when it teaches something new.

**Cost** is O(cost of the check × log(range of answers)), and the check is O(n) unless stated otherwise. The code assumes `import java.util.*;`.

**Common mistakes everywhere:**

- When looking for the **last** yes, round `mid` up: `mid = l + (r - l + 1) / 2`. Otherwise the loop never ends.
- Use `long` for totals.

## Koko eating bananas

**Problem.** Koko picks one pile per hour and eats up to `k` bananas from it. Return the smallest `k` that finishes all piles in `h` hours.

**Example.** `[7, 15, 6, 3]` with `h = 8` gives `5`.

### Brute force: try 1, 2, 3 and so on

```java
static int minSpeed(int[] piles, int h) {
    for (int k = 1; ; k++) if (hours(piles, k) <= h) return k;
}

static long hours(int[] piles, int k) {
    long hours = 0;
    for (int p : piles) hours += (p + k - 1L) / k;
    return hours;
}
```

**Cost:** O(n × largest pile) time.

### Optimal: first speed that works

`(p + k - 1) / k` is `p / k` rounded up.

```java
static int minSpeed(int[] piles, int h) {
    int l = 1, r = 1;
    for (int p : piles) r = Math.max(r, p);
    while (l < r) {
        int k = (l + r) >>> 1;
        if (hours(piles, k) <= h) r = k;
        else l = k + 1;
    }
    return l;
}

static long hours(int[] piles, int k) {
    long hours = 0;
    for (int p : piles) hours += (p + k - 1L) / k;
    return hours;
}
```

**Cost:** O(n × log(largest pile)) time, O(1) space.

## Cleaning windows

**Problem.** Floor `i` has `windows[i]` windows. A worker cleans `k` windows an hour and never changes floors within an hour. Return the smallest `k` that finishes in `h` hours, or `-1` if no speed does.

**Example.** `[5, 7, 1, 8]` with `h = 8` gives `4`.

### Optimal: Koko with an impossible case

Each floor with windows takes at least an hour, so more floors than hours is impossible.

```java
static int minRate(int[] windows, int h) {
    int l = 1, r = 1, floors = 0;
    for (int w : windows) {
        r = Math.max(r, w);
        if (w > 0) floors++;
    }
    if (floors > h) return -1;
    while (l < r) {
        int k = (l + r) >>> 1;
        long hours = 0;
        for (int w : windows) hours += (w + k - 1L) / k;
        if (hours <= h) r = k;
        else l = k + 1;
    }
    return l;
}
```

## Smallest divisor

**Problem.** Divide every number by `d`, round each result up, and add them. Return the smallest `d` that makes the total at most `limit`. `limit` is at least the array's length.

**Example.** `[1, 2, 5, 9]` with `limit = 6` gives `5`.

### Optimal: Koko in other words

```java
static int smallestDivisor(int[] a, int limit) {
    int l = 1, r = 1;
    for (int x : a) r = Math.max(r, x);
    while (l < r) {
        int d = (l + r) >>> 1;
        long total = 0;
        for (int x : a) total += (x + d - 1L) / d;
        if (total <= limit) r = d;
        else l = d + 1;
    }
    return l;
}
```

## Square root of a number

**Problem.** Return the square root of `n`, rounded down.

**Example.** `28` gives `5`.

### Optimal: last value whose square fits

```java
static int sqrt(int n) {
    int l = 0, r = n;
    while (l < r) {
        int mid = l + (r - l) / 2 + 1;
        if ((long) mid * mid <= n) l = mid;
        else r = mid - 1;
    }
    return l;
}
```

**Cost:** O(log n) time. Comparing `mid <= n / mid` avoids `long`, if `mid` isn't `0`.

## Nth root of a number

**Problem.** Return the whole number whose `n`-th power is `m`, or `-1`.

**Example.** `n = 3`, `m = 27` gives `3`.

### Optimal: stop multiplying once it is too big

```java
static int nthRoot(int n, int m) {
    int l = 0, r = m;
    while (l < r) {
        int mid = (l + r) >>> 1;
        if (power(mid, n, m) >= m) r = mid;
        else l = mid + 1;
    }
    return power(l, n, m) == m ? l : -1;
}

static long power(int x, int n, int m) {
    long result = 1;
    for (int i = 0; i < n && result <= m && x > 1; i++) result *= x;
    return x > 1 ? result : x;
}
```

**Cost:** O(log m × min(n, log m)) time. Stopping early also prevents overflow.

## Minimum days to make M bouquets

**Problem.** Flower `i` blooms on day `bloom[i]`. A bouquet needs `k` neighbouring open flowers. Return the first day you can make `m` bouquets, or `-1`.

**Example.** `[1, 10, 3, 10, 2]` with `m = 3`, `k = 1` gives `3`.

### Optimal: count runs of open flowers

```java
static int minDays(int[] bloom, int m, int k) {
    if ((long) m * k > bloom.length) return -1;
    int l = 1, r = 1;
    for (int b : bloom) r = Math.max(r, b);
    while (l < r) {
        int day = (l + r) >>> 1, run = 0, made = 0;
        for (int b : bloom) {
            run = b <= day ? run + 1 : 0;
            if (run == k) {
                made++;
                run = 0;
            }
        }
        if (made >= m) r = day;
        else l = day + 1;
    }
    return l;
}
```

## Ship packages within D days

**Problem.** Packages leave in the given order, and one ship sails per day. Return the smallest capacity that ships everything in `days` days.

**Example.** `[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]` with `5` days gives `15`.

### Optimal: load greedily

The capacity must hold the heaviest package, and never needs to be more than the total weight.

```java
static int shipCapacity(int[] weights, int days) {
    int l = 0, r = 0;
    for (int w : weights) {
        l = Math.max(l, w);
        r += w;
    }
    while (l < r) {
        int capacity = (l + r) >>> 1, used = 1, load = 0;
        for (int w : weights) {
            if (load + w > capacity) {
                used++;
                load = 0;
            }
            load += w;
        }
        if (used <= days) r = capacity;
        else l = capacity + 1;
    }
    return l;
}
```

**Common mistake:** starting at `l = 1`. A limit below the largest element makes the count of days meaningless.

Splitting an array, allocating books and painting boards are this same problem with a new story, so their code is nearly identical.

## Split array, largest sum

**Problem.** Split the array into `k` non-empty continuous parts so that the largest part sum is as small as possible. Return that sum. Values are not negative.

**Example.** `[7, 2, 5, 10, 8]` with `k = 2` gives `18`.

### Better: dynamic programming

`best[j]` is the answer for the first `j` elements with the current number of parts.

```java
static int splitArray(int[] a, int k) {
    int n = a.length;
    int[] prefix = new int[n + 1], best = new int[n + 1];
    for (int i = 0; i < n; i++) prefix[i + 1] = prefix[i] + a[i];
    Arrays.fill(best, Integer.MAX_VALUE);
    best[0] = 0;
    for (int part = 1; part <= k; part++) {
        int[] next = new int[n + 1];
        Arrays.fill(next, Integer.MAX_VALUE);
        for (int j = part; j <= n; j++)
            for (int i = part - 1; i < j; i++) next[j] = Math.min(next[j], Math.max(best[i], prefix[j] - prefix[i]));
        best = next;
    }
    return best[n];
}
```

**Cost:** O(k × n²) time, O(n) space.

### Optimal: search on the largest sum

If fewer than `k` parts are enough, cutting one of them again never makes the largest sum bigger.

```java
static int splitArray(int[] a, int k) {
    int l = 0, r = 0;
    for (int x : a) {
        l = Math.max(l, x);
        r += x;
    }
    while (l < r) {
        int limit = (l + r) >>> 1, parts = 1, sum = 0;
        for (int x : a) {
            if (sum + x > limit) {
                parts++;
                sum = 0;
            }
            sum += x;
        }
        if (parts <= k) r = limit;
        else l = limit + 1;
    }
    return l;
}
```

## Book allocation and painter's partition

**Problem 1.** Give `n` books, in order, to `m` students. Each student gets at least one book. Return the smallest possible value of the most pages any student reads, or `-1` if there are more students than books.

**Problem 2.** `k` painters paint boards in order, each a continuous group, at one unit of length per unit of time. Return the shortest time to finish.

**Example.** Pages `[12, 34, 67, 90]` with `2` students gives `113`.

### Optimal: the same split

Students and painters are the parts, and pages and lengths are the values.

```java
static int allocate(int[] pages, int students) {
    if (students > pages.length) return -1;
    int l = 0, r = 0;
    for (int p : pages) {
        l = Math.max(l, p);
        r += p;
    }
    while (l < r) {
        int limit = (l + r) >>> 1, used = 1, sum = 0;
        for (int p : pages) {
            if (sum + p > limit) {
                used++;
                sum = 0;
            }
            sum += p;
        }
        if (used <= students) r = limit;
        else l = limit + 1;
    }
    return l;
}
```

For the painters, leave out the `-1` line, because a painter may stay idle.

## Aggressive cows

**Problem.** Put `k` cows in stalls so that the smallest distance between any two cows is as large as possible. Return that distance.

**Example.** `[0, 3, 4, 7, 10, 9]` with `4` cows gives `3`.

### Optimal: place each cow as early as possible

Now small answers work and large ones don't, so look for the last yes.

```java
static int maxMinDistance(int[] stalls, int k) {
    int[] s = stalls.clone();
    Arrays.sort(s);
    int l = 0, r = s[s.length - 1] - s[0];
    while (l < r) {
        int gap = l + (r - l + 1) / 2, placed = 1, last = s[0];
        for (int x : s)
            if (x - last >= gap) {
                placed++;
                last = x;
            }
        if (placed >= k) l = gap;
        else r = gap - 1;
    }
    return l;
}
```

**Cost:** O(n log n + n log(range)) time.

## Divide chocolate

**Problem.** Cut a bar into `k + 1` continuous pieces and keep the least sweet one. Return the most sweetness you can keep.

**Example.** `[1, 2, 3, 4, 5, 6, 7, 8, 9]` with `k = 5` gives `6`.

### Optimal: cut as soon as a piece is sweet enough

```java
static int maxSweetness(int[] a, int k) {
    int l = 0, r = 0;
    for (int x : a) r += x;
    while (l < r) {
        int least = l + (r - l + 1) / 2, pieces = 0, sum = 0;
        for (int x : a) {
            sum += x;
            if (sum >= least) {
                pieces++;
                sum = 0;
            }
        }
        if (pieces > k) l = least;
        else r = least - 1;
    }
    return l;
}
```

Any leftover at the end simply joins the last piece.

## Cutting ribbons

**Problem.** Cut ribbons into pieces and throw away what is left. Return the longest length that gives at least `k` pieces of exactly that length, or `0`.

**Example.** `[9, 7, 5]` with `k = 3` gives `5`.

### Optimal: count the pieces

```java
static int maxLength(int[] ribbons, int k) {
    int l = 0, r = 0;
    for (int x : ribbons) r = Math.max(r, x);
    while (l < r) {
        int length = l + (r - l + 1) / 2;
        long pieces = 0;
        for (int x : ribbons) pieces += x / length;
        if (pieces >= k) l = length;
        else r = length - 1;
    }
    return l;
}
```

## Maximum number of upgradable servers

**Problem.** Data center `i` has `count[i]` servers and `money[i]`. Upgrading one costs `upgrade[i]`, and selling one brings in `sell[i]`. Return the most servers each center can have upgraded.

**Example.** `count = [4]`, `upgrade = [3]`, `sell = [5]`, `money = [8]` gives `[3]`. Upgrading all four costs 12, which is too much. Selling one gives 13 in total, which pays for the other three.

### Better: binary search on the number upgraded

```java
static int[] maxUpgrades(int[] count, int[] upgrade, int[] sell, int[] money) {
    int[] out = new int[count.length];
    for (int i = 0; i < out.length; i++) {
        int l = 0, r = count[i];
        while (l < r) {
            int k = l + (r - l + 1) / 2;
            if ((long) k * upgrade[i] <= money[i] + (long) (count[i] - k) * sell[i]) l = k;
            else r = k - 1;
        }
        out[i] = l;
    }
    return out;
}
```

**Cost:** O(n log(count)) time.

### Optimal: solve for k

`k × upgrade ≤ money + (count - k) × sell` becomes `k ≤ (money + count × sell) / (upgrade + sell)`.

```java
static int[] maxUpgrades(int[] count, int[] upgrade, int[] sell, int[] money) {
    int[] out = new int[count.length];
    for (int i = 0; i < out.length; i++)
        out[i] = (int) Math.min(count[i], (money[i] + (long) count[i] * sell[i]) / (upgrade[i] + sell[i]));
    return out;
}
```

**Cost:** O(n) time. A check that is a simple inequality often has a direct formula.

## Minimum operations to make numbers non-positive

**Problem.** One operation picks an index, subtracts `x` from it and subtracts `y` from every other element, where `y < x`. Return the fewest operations that leave nothing above `0`.

**Example.** `[3, 4, 1, 7, 6]` with `x = 4`, `y = 2` gives `3`.

### Optimal: count who needs the extra

After `t` operations, every element has lost at least `t × y`. Being picked takes away `x - y` more. Together, the elements can be picked only `t` times.

```java
static int minOperations(int[] a, int x, int y) {
    int l = 0, r = 0;
    for (int v : a) r = Math.max(r, (v + y - 1) / y);
    while (l < r) {
        int t = (l + r) >>> 1;
        long picks = 0;
        for (int v : a) {
            long left = v - (long) t * y;
            if (left > 0) picks += (left + x - y - 1) / (x - y);
        }
        if (picks <= t) r = t;
        else l = t + 1;
    }
    return l;
}
```

## Minimum time to eat all grains

**Problem.** Hens and grains are at points on a line. A hen moves one unit per second and eats at once. Return the shortest time in which all the hens together can eat every grain.

**Example.** Hens `[3, 6, 7]` and grains `[2, 4, 7, 9]` gives `2`.

### Optimal: each hen clears what is left of it first

Given `t` seconds, the leftmost hen must eat the leftmost grain. If it is `d` to the left, the hen either goes left first and turns back, which reaches `t - 2d` to the right, or goes right first, which reaches `(t - d) / 2`.

```java
static int minTime(int[] hens, int[] grains) {
    int[] h = hens.clone(), g = grains.clone();
    Arrays.sort(h);
    Arrays.sort(g);
    long l = 0, r = 3L * (Math.max(h[h.length - 1], g[g.length - 1]) - (long) Math.min(h[0], g[0]));
    while (l < r) {
        long t = (l + r) / 2;
        if (canEat(h, g, t)) r = t;
        else l = t + 1;
    }
    return (int) l;
}

static boolean canEat(int[] h, int[] g, long t) {
    int i = 0;
    for (int hen : h) {
        if (i == g.length) return true;
        long d = Math.max(0, (long) hen - g[i]);
        if (d > t) return false;
        long reach = hen + Math.max(t - 2 * d, (t - d) / 2);
        if (d == 0) reach = hen + t;
        while (i < g.length && (g[i] <= hen || g[i] <= reach)) i++;
    }
    return i == g.length;
}
```

**Cost:** O(n log n + (hens + grains) × log(range)) time.

## Kth smallest subarray sum

**Problem.** All values are positive. Return the `k`-th smallest sum among all subarrays.

**Example.** `[2, 1, 3]` with `k = 4` gives `3`. The sums are `1, 2, 3, 3, 4, 6`.

### Brute force: list every sum

```java
static int kthSum(int[] a, int k) {
    List<Integer> sums = new ArrayList<>();
    for (int i = 0; i < a.length; i++)
        for (int j = i, sum = 0; j < a.length; j++) sums.add(sum += a[j]);
    Collections.sort(sums);
    return sums.get(k - 1);
}
```

**Cost:** O(n² log n) time, O(n²) space.

### Optimal: count sums with a sliding window

The answer is the smallest `s` with at least `k` subarrays of sum at most `s`.

```java
static int kthSum(int[] a, int k) {
    int l = 0, r = 0;
    for (int x : a) r += x;
    while (l < r) {
        int s = (l + r) >>> 1, sum = 0, left = 0;
        long count = 0;
        for (int i = 0; i < a.length; i++) {
            sum += a[i];
            while (sum > s) sum -= a[left++];
            count += i - left + 1;
        }
        if (count >= k) r = s;
        else l = s + 1;
    }
    return l;
}
```

## Minimize the maximum distance to a gas station

**Problem.** Stations stand in rising order on a line. Add `k` more anywhere, even at fractional points. Return the smallest possible largest gap.

**Example.** `[1, 2, 3, 4, 5]` with `k = 4` gives `0.5`.

### Better: always split the widest gap

A heap gives the gap whose parts are the longest right now.

```java
static double minGap(int[] stations, int k) {
    PriorityQueue<int[]> heap = new PriorityQueue<>((p, q) -> Double.compare((double) q[0] / q[1], (double) p[0] / p[1]));
    for (int i = 1; i < stations.length; i++) heap.add(new int[]{stations[i] - stations[i - 1], 1});
    while (k-- > 0) {
        int[] gap = heap.poll();
        gap[1]++;
        heap.add(gap);
    }
    return (double) heap.peek()[0] / heap.peek()[1];
}
```

**Cost:** O((n + k) log n) time.

### Optimal: search on a decimal answer

The answer isn't a whole number, so repeat a fixed number of times. Each round halves the range, and 60 rounds are more than precise enough.

```java
static double minGap(int[] stations, int k) {
    double l = 0, r = 0;
    for (int i = 1; i < stations.length; i++) r = Math.max(r, stations[i] - stations[i - 1]);
    for (int round = 0; round < 60; round++) {
        double gap = (l + r) / 2;
        long needed = 0;
        for (int i = 1; i < stations.length; i++) needed += (long) Math.ceil((stations[i] - stations[i - 1]) / gap) - 1;
        if (needed <= k) r = gap;
        else l = gap;
    }
    return r;
}
```

**Common mistake:** looping `while (r - l > 1e-18)`. Doubles run out of precision first, and the loop never ends.

## Maximum average subarray II

**Problem.** Return the largest average of any subarray with at least `k` elements.

**Example.** `[1, 12, -5, -6, 50, 3]` with `k = 4` gives `12.75`.

### Brute force: every long enough subarray

```java
static double maxAverage(int[] a, int k) {
    double best = Double.NEGATIVE_INFINITY;
    for (int i = 0; i < a.length; i++) {
        double sum = 0;
        for (int j = i; j < a.length; j++) {
            sum += a[j];
            if (j - i + 1 >= k) best = Math.max(best, sum / (j - i + 1));
        }
    }
    return best;
}
```

**Cost:** O(n²) time.

### Optimal: subtract the guess

An average of at least `g` exists exactly when, after subtracting `g` from every element, some subarray of length `k` or more has a sum of at least `0`. Take the sum up to `i`, minus the smallest prefix that ends at least `k` elements earlier.

```java
static double maxAverage(int[] a, int k) {
    double l = Double.POSITIVE_INFINITY, r = Double.NEGATIVE_INFINITY;
    for (int x : a) {
        l = Math.min(l, x);
        r = Math.max(r, x);
    }
    for (int round = 0; round < 60; round++) {
        double g = (l + r) / 2;
        if (reaches(a, k, g)) l = g;
        else r = g;
    }
    return l;
}

static boolean reaches(int[] a, int k, double g) {
    double sum = 0, before = 0, lowest = 0;
    for (int i = 0; i < a.length; i++) {
        sum += a[i] - g;
        if (i >= k) {
            before += a[i - k] - g;
            lowest = Math.min(lowest, before);
        }
        if (i >= k - 1 && sum >= lowest) return true;
    }
    return false;
}
```

**Cost:** O(60 × n) time, O(1) space.

## Make water levels equal

**Problem.** Pour water between buckets, but `loss` percent of whatever you pour is spilled. Return the highest level all buckets can share.

**Example.** `[1, 2, 7]` with `loss = 80` gives `2.0`.

### Optimal: compare what is spare with what is needed

```java
static double equalLevel(int[] buckets, int loss) {
    double l = 0, r = 0;
    for (int b : buckets) r = Math.max(r, b);
    for (int round = 0; round < 60; round++) {
        double level = (l + r) / 2, spare = 0, needed = 0;
        for (int b : buckets) {
            if (b > level) spare += b - level;
            else needed += level - b;
        }
        if (spare * (100 - loss) / 100 >= needed) l = level;
        else r = level;
    }
    return l;
}
```

## Largest font that fits on a screen

**Problem.** `fonts` lists the possible sizes in rising order. `width(size, letter)` and `height(size)` never go down as the size grows. Return the largest size at which the text fits on one line of a `w × h` screen, or `-1`.

### Optimal: search the list of sizes

```java
interface FontInfo {
    int width(int size, char letter);
    int height(int size);
}

static int maxFont(String text, int w, int h, int[] fonts, FontInfo info) {
    int l = 0, r = fonts.length;
    while (l < r) {
        int mid = (l + r) >>> 1;
        if (fits(text, w, h, fonts[mid], info)) l = mid + 1;
        else r = mid;
    }
    return l == 0 ? -1 : fonts[l - 1];
}

static boolean fits(String text, int w, int h, int size, FontInfo info) {
    if (info.height(size) > h) return false;
    long total = 0;
    for (char c : text.toCharArray()) total += info.width(size, c);
    return total <= w;
}
```

**Cost:** O(length of text × log(fonts)) time. Counting each letter once first makes it O(26 × log(fonts)).

## Maximum sized array

**Problem.** An `n × n × n` array has the value `i × (j OR k)` at `[i][j][k]`. Return the largest `n` whose total is at most `s`.

**Example.** `s = 20` gives `2`.

### Better: grow n one step at a time

The total is `(0 + 1 + … + n-1)` times the sum of `j OR k` over all pairs. Going from `n` to `n + 1` adds the pairs that contain the new index `n`.

```java
static int maxSize(long s) {
    long ors = 0;
    for (int n = 1; ; n++) {
        for (int j = 0; j < n; j++) ors += 2L * (j | n);
        ors += n;
        if ((long) n * (n + 1) / 2 * ors > s) return n;
    }
}
```

**Cost:** O(n²) time for the answer `n`, O(1) space.

### Optimal: count the OR bit by bit

A bit of `j OR k` is `0` only if both numbers have a `0` there. If `z` of the numbers below `n` have a `0` in that bit, then `n² - z²` pairs have it set.

```java
static int maxSize(long s) {
    int l = 1, r = 2;
    while (total(r) <= s) r *= 2;
    while (l < r) {
        int n = l + (r - l + 1) / 2;
        if (total(n) <= s) l = n;
        else r = n - 1;
    }
    return l;
}

static long total(int n) {
    long ors = 0;
    for (int b = 0; 1L << b < n; b++) {
        long block = 1L << (b + 1);
        long zeros = n / block * (block / 2) + Math.min(n % block, block / 2);
        ors += ((long) n * n - zeros * zeros) << b;
    }
    return (long) n * (n - 1) / 2 * ors;
}
```

**Cost:** O(log² n) time, O(1) space.

## Minimum time for K virus variants to spread

**Problem.** Each variant starts at a point on an endless grid. Every day, each one also infects the neighbours above, below, left and right of its cells. Return the first day on which some point has at least `k` variants.

**Example.** Points `[1, 1]` and `[6, 1]` with `k = 2` give `3`.

### Better: check every point

A point `(x, y)` has `k` variants on the day equal to its `k`-th smallest distance. The best point always lies within the range of the starting points.

```java
static int minDays(int[][] points, int k) {
    int low = Integer.MAX_VALUE, high = 0;
    for (int[] p : points) {
        low = Math.min(low, Math.min(p[0], p[1]));
        high = Math.max(high, Math.max(p[0], p[1]));
    }
    int best = Integer.MAX_VALUE;
    int[] d = new int[points.length];
    for (int x = low; x <= high; x++)
        for (int y = low; y <= high; y++) {
            for (int i = 0; i < d.length; i++) d[i] = Math.abs(points[i][0] - x) + Math.abs(points[i][1] - y);
            Arrays.sort(d);
            best = Math.min(best, d[k - 1]);
        }
    return best;
}
```

**Cost:** O(range² × n log n) time, which is fine for a grid up to 100 × 100.

### Optimal: turn diamonds into squares

After `t` days a variant covers a diamond. With `u = x + y` and `v = x - y`, it becomes an upright square from `u - t` to `u + t`. If some squares overlap, their overlap starts at the left edge of one and the bottom edge of another, so only those corners need testing. A real grid point has `u` and `v` both even or both odd, so the corners next to it are tested too.

```java
static int minDays(int[][] points, int k) {
    int l = 0, r = 0;
    for (int[] p : points)
        for (int[] q : points) r = Math.max(r, Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]));
    while (l < r) {
        int t = (l + r) >>> 1;
        if (meets(points, k, t)) r = t;
        else l = t + 1;
    }
    return l;
}

static boolean meets(int[][] points, int k, int t) {
    for (int[] p : points)
        for (int[] q : points) {
            int u = p[0] + p[1] - t, v = q[0] - q[1] - t;
            if ((u + v) % 2 == 0) {
                if (cover(points, u, v, t) >= k) return true;
            } else if (cover(points, u + 1, v, t) >= k || cover(points, u, v + 1, t) >= k) return true;
        }
    return false;
}

static int cover(int[][] points, int u, int v, int t) {
    int count = 0;
    for (int[] p : points)
        if (Math.abs(p[0] + p[1] - u) <= t && Math.abs(p[0] - p[1] - v) <= t) count++;
    return count;
}
```

**Cost:** O(n³ × log(range)) time. It doesn't depend on how far apart the points are, which suits few points on a huge grid.
