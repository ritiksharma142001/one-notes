---
title: Binary search on sorted arrays
sidebar_label: 1. Sorted arrays
sidebar_position: 1
description: 'Lower and upper bound, first and last position, missing numbers and unknown sizes in Java.'
---

Binary search works whenever one check tells you which half can be thrown away. It needs only about 30 checks for a billion values.

**One template covers most of this page.** Find the first index where a condition becomes true, when it is false for a while and then true for the rest:

```java
static int firstTrue(int n, java.util.function.IntPredicate ok) {
    int l = 0, r = n;
    while (l < r) {
        int mid = (l + r) >>> 1;
        if (ok.test(mid)) r = mid;
        else l = mid + 1;
    }
    return l;
}
```

It returns `n` if the condition is never true. Three habits prevent most bugs:

- Start with `r = n`, not `n - 1`, so "not found" has its own value.
- Move `r` to `mid`, never `mid - 1`, because `mid` may be the answer.
- Write `(l + r) >>> 1`. The plain `(l + r) / 2` can overflow.

**The brute force is always a left-to-right scan in O(n).** It is shown only where it isn't obvious. Unless stated otherwise, each binary search takes O(log n) time and O(1) space. The code assumes `import java.util.*;`.

## Search X in a sorted array

**Problem.** Return the index of `target`, or `-1`. Values are different and rising.

**Example.** In `[-1, 0, 3, 5, 9]`, `9` is at index `4`.

### Brute force: scan

```java
static int search(int[] a, int target) {
    for (int i = 0; i < a.length; i++) if (a[i] == target) return i;
    return -1;
}
```

### Optimal: compare with the middle

```java
static int search(int[] a, int target) {
    int l = 0, r = a.length - 1;
    while (l <= r) {
        int mid = (l + r) >>> 1;
        if (a[mid] == target) return mid;
        if (a[mid] < target) l = mid + 1;
        else r = mid - 1;
    }
    return -1;
}
```

**Common mistake:** writing `l < r`. The last remaining element is then never checked.

## Lower bound

**Problem.** Return the first index with `a[i] >= x`, or `n` if there is none.

**Example.** `[1, 2, 2, 3]` with `x = 2` gives `1`.

### Optimal: the template with `>=`

```java
static int lowerBound(int[] a, int x) {
    int l = 0, r = a.length;
    while (l < r) {
        int mid = (l + r) >>> 1;
        if (a[mid] >= x) r = mid;
        else l = mid + 1;
    }
    return l;
}
```

Java's `Arrays.binarySearch` doesn't do this. With repeated values, it returns any matching index.

## Upper bound

**Problem.** Return the first index with `a[i] > x`, or `n` if there is none.

**Example.** `[1, 2, 2, 3]` with `x = 2` gives `3`.

### Optimal: the template with `>`

```java
static int upperBound(int[] a, int x) {
    int l = 0, r = a.length;
    while (l < r) {
        int mid = (l + r) >>> 1;
        if (a[mid] > x) r = mid;
        else l = mid + 1;
    }
    return l;
}
```

For whole numbers, `upperBound(x)` equals `lowerBound(x + 1)`.

## Search insert position

**Problem.** Return the index of `target`, or the index where it should be inserted to keep the array sorted. Values are different.

**Example.** `[1, 3, 5, 6]` with `2` gives `1`.

### Optimal: it is the lower bound

```java
static int insertPosition(int[] a, int target) {
    int l = 0, r = a.length;
    while (l < r) {
        int mid = (l + r) >>> 1;
        if (a[mid] >= target) r = mid;
        else l = mid + 1;
    }
    return l;
}
```

## Floor and ceil

**Problem.** The floor is the largest value `<= x` and the ceil is the smallest value `>= x`. Return both, with `-1` for a missing one.

**Example.** `[3, 4, 7, 8]` with `x = 5` gives `[4, 7]`.

### Optimal: one lower bound

```java
static int[] floorAndCeil(int[] a, int x) {
    int l = 0, r = a.length;
    while (l < r) {
        int mid = (l + r) >>> 1;
        if (a[mid] >= x) r = mid;
        else l = mid + 1;
    }
    int ceil = l < a.length ? a[l] : -1;
    int floor = ceil == x ? x : l > 0 ? a[l - 1] : -1;
    return new int[]{floor, ceil};
}
```

## First and last occurrence

**Problem.** Return the first and last index of `target`, or `[-1, -1]`.

**Example.** `[5, 7, 7, 8, 8, 10]` with `8` gives `[3, 4]`.

### Better: find one, then walk

Find any match and step outward. If every value is equal, that walk is O(n).

```java
static int[] range(int[] a, int target) {
    int at = Arrays.binarySearch(a, target);
    if (at < 0) return new int[]{-1, -1};
    int l = at, r = at;
    while (l > 0 && a[l - 1] == target) l--;
    while (r + 1 < a.length && a[r + 1] == target) r++;
    return new int[]{l, r};
}
```

### Optimal: two boundary searches

```java
static int[] range(int[] a, int target) {
    int first = firstAbove(a, target, true);
    if (first == a.length || a[first] != target) return new int[]{-1, -1};
    return new int[]{first, firstAbove(a, target, false) - 1};
}

static int firstAbove(int[] a, int x, boolean includeEqual) {
    int l = 0, r = a.length;
    while (l < r) {
        int mid = (l + r) >>> 1;
        if (a[mid] > x || includeEqual && a[mid] == x) r = mid;
        else l = mid + 1;
    }
    return l;
}
```

## Last index of a target

**Problem.** Return the last index of `target` in a sorted array with repeats, or `-1`. (takeUforward: Array Upper Bound)

**Example.** `[3, 4, 6, 6, 6, 7]` with `6` gives `4`.

### Optimal: step back from the upper bound

```java
static int lastIndex(int[] a, int target) {
    int l = 0, r = a.length;
    while (l < r) {
        int mid = (l + r) >>> 1;
        if (a[mid] > target) r = mid;
        else l = mid + 1;
    }
    return l > 0 && a[l - 1] == target ? l - 1 : -1;
}
```

## Count occurrences

**Problem.** Return how many times `target` appears in a sorted array.

**Example.** `[0, 0, 1, 1, 1, 2, 3]` with `1` gives `3`.

### Optimal: distance between two boundaries

Everything equal to `target` sits between its lower bound and the lower bound of the next value.

```java
static int count(int[] a, int target) {
    return firstAtLeast(a, target + 1L) - firstAtLeast(a, target);
}

static int firstAtLeast(int[] a, long x) {
    int l = 0, r = a.length;
    while (l < r) {
        int mid = (l + r) >>> 1;
        if (a[mid] >= x) r = mid;
        else l = mid + 1;
    }
    return l;
}
```

Using `long` keeps `target + 1` safe when `target` is the largest `int`.

## Majority element in a sorted array

**Problem.** Return `true` if `target` appears more than `n / 2` times.

**Example.** `[2, 4, 5, 5, 5, 5, 5, 6, 6]` with `5` gives `true`.

### Optimal: one search and one look ahead

If the first match is at `i`, a majority must still be there `n / 2` places later.

```java
static boolean isMajority(int[] a, int target) {
    int l = 0, r = a.length;
    while (l < r) {
        int mid = (l + r) >>> 1;
        if (a[mid] >= target) r = mid;
        else l = mid + 1;
    }
    int last = l + a.length / 2;
    return last < a.length && a[l] == target && a[last] == target;
}
```

## Count blocks of equal numbers

**Problem.** A huge array, read only through `at(i)` and `size()`, keeps equal numbers next to each other, though it isn't sorted. Count its blocks.

**Example.** `[3, 3, 3, 1, 1, 2]` gives `3`.

### Optimal: jump to the end of each block

From the start of a block, "is this still the same value?" is true and then false forever.

```java
interface BigArray {
    int at(long index);
    long size();
}

static int countBlocks(BigArray a) {
    int blocks = 0;
    for (long start = 0; start < a.size(); blocks++) {
        int value = a.at(start);
        long l = start + 1, r = a.size();
        while (l < r) {
            long mid = (l + r) >>> 1;
            if (a.at(mid) != value) r = mid;
            else l = mid + 1;
        }
        start = l;
    }
    return blocks;
}
```

**Cost:** O(blocks × log n) reads, instead of n.

## Fixed point

**Problem.** Values are different and rising. Return the smallest `i` with `a[i] == i`, or `-1`.

**Example.** `[-10, -5, 0, 3, 7]` gives `3`.

### Optimal: search on `a[i] - i`

Values rise by at least 1 per step, so `a[i] - i` never goes down. Find the first place where it reaches `0`.

```java
static int fixedPoint(int[] a) {
    int l = 0, r = a.length;
    while (l < r) {
        int mid = (l + r) >>> 1;
        if (a[mid] >= mid) r = mid;
        else l = mid + 1;
    }
    return l < a.length && a[l] == l ? l : -1;
}
```

## Kth missing positive number

**Problem.** The array holds different positive numbers in rising order. Return the `k`-th positive number that is not in it.

**Example.** `[2, 3, 4, 7, 11]` with `k = 5` gives `9`.

### Brute force: push k forward

Every array value that is not above `k` moves the answer up by one.

```java
static int kthMissing(int[] a, int k) {
    for (int x : a) if (x <= k) k++;
    return k;
}
```

**Cost:** O(n) time, O(1) space.

### Optimal: count the missing numbers

Before index `i`, exactly `a[i] - (i + 1)` numbers are missing. Find the first index with at least `k` missing. With `l` array values before the answer, the answer is `l + k`.

```java
static int kthMissing(int[] a, int k) {
    int l = 0, r = a.length;
    while (l < r) {
        int mid = (l + r) >>> 1;
        if (a[mid] - (mid + 1) >= k) r = mid;
        else l = mid + 1;
    }
    return l + k;
}
```

## Missing element in a sorted array

**Problem.** The same, but count the missing numbers from the first element of the array.

**Example.** `[4, 7, 9, 10]` with `k = 3` gives `8`.

### Optimal: count from the first element

Up to index `i`, `a[i] - a[0] - i` numbers are missing.

```java
static int missingElement(int[] a, int k) {
    int l = 0, r = a.length;
    while (l < r) {
        int mid = (l + r) >>> 1;
        if (a[mid] - a[0] - mid >= k) r = mid;
        else l = mid + 1;
    }
    return a[0] + k + l - 1;
}
```

## Missing number in an arithmetic progression

**Problem.** The numbers went up or down by a fixed step until one was removed. It was not the first or the last. Find it.

**Example.** `[5, 7, 11, 13]` gives `9`.

### Better: compare the sums

The full progression has `n + 1` numbers with the same two ends, so its sum is `(first + last) × (n + 1) / 2`.

```java
static int missingInProgression(int[] a) {
    int n = a.length;
    long sum = 0;
    for (int x : a) sum += x;
    return (int) ((long) (a[0] + a[n - 1]) * (n + 1) / 2 - sum);
}
```

**Cost:** O(n) time, O(1) space.

### Optimal: find where the pattern breaks

Before the gap, `a[i]` equals `a[0] + i × step`. After it, no longer.

```java
static int missingInProgression(int[] a) {
    int n = a.length, step = (a[n - 1] - a[0]) / n;
    int l = 0, r = n - 1;
    while (l < r) {
        int mid = (l + r) >>> 1;
        if (a[mid] != a[0] + mid * step) r = mid;
        else l = mid + 1;
    }
    return a[0] + l * step;
}
```

## Single element in a sorted array

**Problem.** Every value appears twice, except one. Find it.

**Example.** `[1, 1, 2, 3, 3, 4, 4]` gives `2`.

### Brute force: XOR everything

```java
static int single(int[] a) {
    int x = 0;
    for (int v : a) x ^= v;
    return x;
}
```

**Cost:** O(n) time, O(1) space.

### Optimal: check where pairs start

Before the single element, pairs start at even indexes. After it, they start at odd ones. `mid ^ 1` is the partner index: one more for an even `mid`, one less for an odd one.

```java
static int single(int[] a) {
    int l = 0, r = a.length - 1;
    while (l < r) {
        int mid = (l + r) >>> 1;
        if (a[mid] == a[mid ^ 1]) l = mid + 1;
        else r = mid;
    }
    return a[l];
}
```

## Search in a sorted array of unknown size

**Problem.** `get(i)` returns the value at `i`, or `Integer.MAX_VALUE` past the end. Find `target` or return `-1`.

### Optimal: double the range first

```java
interface Reader {
    int get(int index);
}

static int searchUnknown(Reader a, int target) {
    int r = 1;
    while (a.get(r) < target) r *= 2;
    int l = r / 2;
    if (a.get(0) == target) return 0;
    while (l <= r) {
        int mid = (l + r) >>> 1, value = a.get(mid);
        if (value == target) return mid;
        if (value < target) l = mid + 1;
        else r = mid - 1;
    }
    return -1;
}
```

**Cost:** O(log t) time, where `t` is the target's index.

## Index of the large integer

**Problem.** All numbers are equal except one larger one. You can't read them, but `compareSub(l, r, x, y)` compares the sums of `l..r` and `x..y`: `1`, `0` or `-1`. Find the larger number's index.

### Optimal: weigh equal halves

This is the puzzle of finding the heavy coin with a balance scale. If the number of coins is odd, leave the last one out. If the halves balance, it is the heavy one.

```java
interface Scale {
    int compareSub(int l, int r, int x, int y);
    int length();
}

static int largeInteger(Scale scale) {
    int l = 0, r = scale.length() - 1;
    while (l < r) {
        int half = (r - l + 1) / 2;
        int result = scale.compareSub(l, l + half - 1, l + half, l + 2 * half - 1);
        if (result == 0) return r;
        if (result > 0) r = l + half - 1;
        else {
            l += half;
            r = l + half - 1;
        }
    }
    return l;
}
```

**Cost:** O(log n) weighings.

## Neighbours within K distance

**Problem.** For each value `x`, count how many values, including itself, lie between `x - k` and `x + k`.

**Example.** `[1, 4, 7, 8, 9]` with `k = 3` gives `[2, 3, 4, 3, 3]`.

### Brute force: compare with all

```java
static int[] neighbours(int[] a, int k) {
    int[] out = new int[a.length];
    for (int i = 0; i < a.length; i++)
        for (int y : a) if (Math.abs((long) a[i] - y) <= k) out[i]++;
    return out;
}
```

**Cost:** O(n²) time.

### Optimal: sort, then two boundaries

```java
static int[] neighbours(int[] a, int k) {
    int[] s = a.clone(), out = new int[a.length];
    Arrays.sort(s);
    for (int i = 0; i < a.length; i++) out[i] = firstAtLeast(s, (long) a[i] + k + 1) - firstAtLeast(s, (long) a[i] - k);
    return out;
}

static int firstAtLeast(int[] a, long x) {
    int l = 0, r = a.length;
    while (l < r) {
        int mid = (l + r) >>> 1;
        if (a[mid] >= x) r = mid;
        else l = mid + 1;
    }
    return l;
}
```

**Cost:** O(n log n) time, O(n) space.

## Maximum coins heroes can collect

**Problem.** A hero defeats every monster whose power is not above their own, and collects its coins. Monsters come back for the next hero. Return each hero's coins.

**Example.** `heroes = [1, 4, 2]`, `monsters = [1, 1, 5, 2, 3]`, `coins = [2, 3, 4, 5, 6]` gives `[5, 16, 10]`.

### Brute force: check every monster

```java
static long[] collect(int[] heroes, int[] monsters, int[] coins) {
    long[] out = new long[heroes.length];
    for (int h = 0; h < heroes.length; h++)
        for (int m = 0; m < monsters.length; m++) if (monsters[m] <= heroes[h]) out[h] += coins[m];
    return out;
}
```

**Cost:** O(heroes × monsters) time.

### Optimal: sort monsters and add up coins

A sorted map from power to total coins up to that power answers each hero with one lookup.

```java
static long[] collect(int[] heroes, int[] monsters, int[] coins) {
    TreeMap<Integer, Long> total = new TreeMap<>();
    for (int m = 0; m < monsters.length; m++) total.merge(monsters[m], (long) coins[m], Long::sum);
    long sum = 0;
    for (var e : total.entrySet()) e.setValue(sum += e.getValue());
    long[] out = new long[heroes.length];
    for (int h = 0; h < heroes.length; h++) {
        var e = total.floorEntry(heroes[h]);
        out[h] = e == null ? 0 : e.getValue();
    }
    return out;
}
```

**Cost:** O((heroes + monsters) log monsters) time, O(monsters) space.

## Shortest distance to a target color

**Problem.** Colors are `1`, `2` or `3`. For each query `[i, c]`, return the distance from index `i` to the nearest `c`, or `-1`.

**Example.** `[1, 1, 2, 1, 3, 2, 2, 3, 3]` with queries `[1, 3]`, `[2, 2]`, `[6, 1]` gives `[3, 0, 3]`.

### Better: binary search the positions

```java
static List<Integer> nearestColor(int[] colors, int[][] queries) {
    List<TreeSet<Integer>> at = List.of(new TreeSet<>(), new TreeSet<>(), new TreeSet<>(), new TreeSet<>());
    for (int i = 0; i < colors.length; i++) at.get(colors[i]).add(i);
    List<Integer> out = new ArrayList<>();
    for (int[] q : queries) {
        Integer left = at.get(q[1]).floor(q[0]), right = at.get(q[1]).ceiling(q[0]);
        int best = Integer.MAX_VALUE;
        if (left != null) best = q[0] - left;
        if (right != null) best = Math.min(best, right - q[0]);
        out.add(best == Integer.MAX_VALUE ? -1 : best);
    }
    return out;
}
```

**Cost:** O(log n) per query.

### Optimal: work out every answer once

There are only three colors, so one pass from each side gives the nearest of each for every index.

```java
static List<Integer> nearestColor(int[] colors, int[][] queries) {
    int n = colors.length, far = 1 << 29;
    int[][] dist = new int[4][n];
    for (int c = 1; c <= 3; c++) {
        for (int i = 0, d = far; i < n; i++) dist[c][i] = d = colors[i] == c ? 0 : d + 1;
        for (int i = n - 1, d = far; i >= 0; i--) {
            d = colors[i] == c ? 0 : d + 1;
            dist[c][i] = Math.min(dist[c][i], d);
        }
    }
    List<Integer> out = new ArrayList<>();
    for (int[] q : queries) out.add(dist[q[1]][q[0]] >= far ? -1 : dist[q[1]][q[0]]);
    return out;
}
```

**Cost:** O(n) to prepare, then O(1) per query. Space is O(n).
