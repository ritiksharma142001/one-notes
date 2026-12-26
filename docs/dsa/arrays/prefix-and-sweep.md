---
title: Prefix sums and line sweeps
sidebar_label: 7. Prefix sums and sweeps
sidebar_position: 7
description: 'Prefix sums, difference arrays, line sweeps and running counts in Java.'
---

Two opposite tools cover most of this page:

- **Prefix sum:** add up once, then get the sum of any range from two values.
- **Difference array:** to add `v` to a whole range `l..r`, write `+v` at `l` and `-v` at `r + 1`. One running sum at the end applies every update.

A **line sweep** is a difference array for positions too large or too spread out for an array. It keeps only the positions where something changes, in a sorted map.

The code on this page assumes `import java.util.*;`.

## Equilibrium index

**Problem.** Return the first index where the sum of everything on its left equals the sum of everything on its right, or `-1`.

**Example.** `[2, 3, -1, 8, 4]` gives `3`: `2 + 3 - 1 = 4`.

### Brute force: add both sides each time

```java
static int equilibrium(int[] a) {
    for (int i = 0; i < a.length; i++) {
        long left = 0, right = 0;
        for (int j = 0; j < i; j++) left += a[j];
        for (int j = i + 1; j < a.length; j++) right += a[j];
        if (left == right) return i;
    }
    return -1;
}
```

**Cost:** O(n²) time, O(1) space.

### Optimal: total minus left

```java
static int equilibrium(int[] a) {
    long total = 0, left = 0;
    for (int x : a) total += x;
    for (int i = 0; i < a.length; i++) {
        if (left == total - left - a[i]) return i;
        left += a[i];
    }
    return -1;
}
```

**Cost:** O(n) time, O(1) space.

## Maximum sum score of an array

**Problem.** The score at index `i` is the larger of two sums: the first `i + 1` elements, or everything from `i` to the end. Return the best score.

**Example.** `[4, 3, -2, 5]` gives `10`.

### Brute force: add both sums each time

```java
static long maxScore(int[] a) {
    long best = Long.MIN_VALUE;
    for (int i = 0; i < a.length; i++) {
        long front = 0, back = 0;
        for (int j = 0; j <= i; j++) front += a[j];
        for (int j = i; j < a.length; j++) back += a[j];
        best = Math.max(best, Math.max(front, back));
    }
    return best;
}
```

**Cost:** O(n²) time, O(1) space.

### Optimal: running prefix

```java
static long maxScore(int[] a) {
    long total = 0, front = 0, best = Long.MIN_VALUE;
    for (int x : a) total += x;
    for (int x : a) {
        long back = total - front;
        front += x;
        best = Math.max(best, Math.max(front, back));
    }
    return best;
}
```

**Cost:** O(n) time, O(1) space.

## Maximum sum after negating a prefix and a suffix

**Problem.** Negate one prefix and one suffix, once each. Either can be empty, and they may overlap. Return the largest sum possible. (takeUforward: Maximum sum)

**Example.** `[-1, 2, -3]` gives `6`, by negating `[-1]` and `[-3]`.

### Brute force: try every pair

```java
static long maxAfterFlips(int[] a) {
    int n = a.length;
    long best = Long.MIN_VALUE;
    for (int p = 0; p <= n; p++)
        for (int s = 0; s <= n; s++) {
            long sum = 0;
            for (int i = 0; i < n; i++) {
                int sign = (i < p ? -1 : 1) * (i >= s ? -1 : 1);
                sum += sign * a[i];
            }
            best = Math.max(best, sum);
        }
    return best;
}
```

**Cost:** O(n³) time, O(1) space.

### Optimal: keep one middle block

An overlap is negated twice, so it goes back to normal. Either way, one middle block keeps its sign and everything else is negated. If the block sums to `M`, the result is `M - (total - M) = 2M - total`. So `M` should be the largest subarray sum, which Kadane's algorithm finds. An empty block counts as `0`.

```java
static long maxAfterFlips(int[] a) {
    long total = 0, run = 0, middle = 0;
    for (int x : a) {
        total += x;
        run = Math.max(0, run + x);
        middle = Math.max(middle, run);
    }
    return 2 * middle - total;
}
```

**Cost:** O(n) time, O(1) space.

## Range addition

**Problem.** An array of `n` zeros gets updates `[l, r, v]`: add `v` to every index from `l` to `r`. Return the final array.

**Example.** `n = 5` with `[1, 3, 2]`, `[2, 4, 3]`, `[0, 2, -2]` gives `[-2, 0, 3, 5, 3]`.

### Brute force: apply each update in full

```java
static int[] rangeAdd(int n, int[][] updates) {
    int[] out = new int[n];
    for (int[] u : updates) for (int i = u[0]; i <= u[1]; i++) out[i] += u[2];
    return out;
}
```

**Cost:** O(n × updates) time.

### Optimal: difference array

```java
static int[] rangeAdd(int n, int[][] updates) {
    int[] out = new int[n];
    for (int[] u : updates) {
        out[u[0]] += u[2];
        if (u[1] + 1 < n) out[u[1] + 1] -= u[2];
    }
    for (int i = 1; i < n; i++) out[i] += out[i - 1];
    return out;
}
```

**Cost:** O(n + updates) time, O(1) extra space.

## Positions with the required brightness

**Problem.** A street has positions `0` to `n - 1`. A light `[p, range]` covers `p - range` to `p + range`, cut off at the street's ends. Count the positions `i` covered by at least `need[i]` lights.

**Example.** `n = 5`, lights `[0, 1]`, `[2, 1]`, `[3, 2]`, `need = [0, 2, 1, 4, 1]` gives `4`.

### Brute force: light every position

```java
static int litEnough(int n, int[][] lights, int[] need) {
    int count = 0;
    for (int i = 0; i < n; i++) {
        int lit = 0;
        for (int[] x : lights) if (Math.abs(x[0] - i) <= x[1]) lit++;
        if (lit >= need[i]) count++;
    }
    return count;
}
```

**Cost:** O(n × lights) time, O(1) space.

### Optimal: difference array

```java
static int litEnough(int n, int[][] lights, int[] need) {
    int[] diff = new int[n + 1];
    for (int[] x : lights) {
        diff[Math.max(0, x[0] - x[1])]++;
        diff[Math.min(n - 1, x[0] + x[1]) + 1]--;
    }
    int lit = 0, count = 0;
    for (int i = 0; i < n; i++) {
        lit += diff[i];
        if (lit >= need[i]) count++;
    }
    return count;
}
```

**Cost:** O(n + lights) time, O(n) space.

## Brightest position on a street

**Problem.** The street is an endless number line, and a light `[p, range]` covers `p - range` to `p + range`. Return the smallest position covered by the most lights.

**Example.** `[-3, 2]`, `[1, 2]`, `[3, 3]` gives `-1`.

### Brute force: test every left edge

Brightness only goes up where a light begins, so the answer is always some light's left edge.

```java
static int brightest(int[][] lights) {
    int best = 0, where = 0;
    for (int[] c : lights) {
        int pos = c[0] - c[1], lit = 0;
        for (int[] x : lights) if (Math.abs(x[0] - pos) <= x[1]) lit++;
        if (lit > best || lit == best && pos < where) {
            best = lit;
            where = pos;
        }
    }
    return where;
}
```

**Cost:** O(n²) time, O(1) space.

### Optimal: sweep the edges

```java
static int brightest(int[][] lights) {
    TreeMap<Integer, Integer> change = new TreeMap<>();
    for (int[] x : lights) {
        change.merge(x[0] - x[1], 1, Integer::sum);
        change.merge(x[0] + x[1] + 1, -1, Integer::sum);
    }
    int lit = 0, best = 0, where = 0;
    for (var e : change.entrySet()) {
        lit += e.getValue();
        if (lit > best) {
            best = lit;
            where = e.getKey();
        }
    }
    return where;
}
```

**Cost:** O(n log n) time, O(n) space.

**Common mistake:** ending a light at `p + range`. That position is still lit, so the change belongs one step later.

## Average height of buildings in each segment

**Problem.** A building `[start, end, height]` covers the street from `start` up to `end`. For each stretch with at least one building, return `[left, right, average]`, with the average rounded down. Join touching stretches that have the same average.

**Example.** `[1, 4, 2]` and `[3, 9, 4]` give `[1, 3, 2]`, `[3, 4, 3]`, `[4, 9, 4]`.

### Brute force: one unit at a time

```java
static List<List<Integer>> averages(int[][] buildings) {
    int end = 0;
    for (int[] b : buildings) end = Math.max(end, b[1]);
    List<List<Integer>> out = new ArrayList<>();
    for (int x = 0; x < end; x++) {
        int sum = 0, count = 0;
        for (int[] b : buildings) if (b[0] <= x && x < b[1]) { sum += b[2]; count++; }
        if (count > 0) add(out, x, x + 1, sum / count);
    }
    return out;
}

static void add(List<List<Integer>> out, int l, int r, int avg) {
    int last = out.size() - 1;
    if (last >= 0 && out.get(last).get(1) == l && out.get(last).get(2) == avg)
        out.set(last, List.of(out.get(last).get(0), r, avg));
    else out.add(List.of(l, r, avg));
}
```

**Cost:** O(street length × buildings) time.

### Optimal: sweep height and count together

```java
static List<List<Integer>> averages(int[][] buildings) {
    TreeMap<Integer, int[]> change = new TreeMap<>();
    for (int[] b : buildings) {
        int[] s = change.computeIfAbsent(b[0], k -> new int[2]);
        s[0] += b[2];
        s[1]++;
        int[] e = change.computeIfAbsent(b[1], k -> new int[2]);
        e[0] -= b[2];
        e[1]--;
    }
    List<List<Integer>> out = new ArrayList<>();
    int sum = 0, count = 0, prev = 0;
    for (var e : change.entrySet()) {
        if (count > 0) add(out, prev, e.getKey(), sum / count);
        sum += e.getValue()[0];
        count += e.getValue()[1];
        prev = e.getKey();
    }
    return out;
}

static void add(List<List<Integer>> out, int l, int r, int avg) {
    int last = out.size() - 1;
    if (last >= 0 && out.get(last).get(1) == l && out.get(last).get(2) == avg)
        out.set(last, List.of(out.get(last).get(0), r, avg));
    else out.add(List.of(l, r, avg));
}
```

**Cost:** O(n log n) time, O(n) space.

**Common mistake:** joining stretches that don't touch. A gap with no buildings must stay a gap, so the code checks that one ends where the next begins.

## Maximum number of intersections on the chart

**Problem.** Points `(1, y[0])`, `(2, y[1])` and so on are joined by straight lines. Neighbouring heights are different. Return the most points at which one horizontal line can meet the chart.

**Example.** `[1, 2, 1, 2, 1, 3, 2]` gives `5`, with a line at height `1.5`.

The best line may pass between whole heights, so double every height: `1.5` becomes `3`. A corner belongs to two lines but is one point, so each line gives up its end corner to the next one, except the last.

### Brute force: test each useful height

```java
static int maxCrossings(int[] y) {
    int best = 0;
    for (int v : y)
        for (int h = 2 * v - 1; h <= 2 * v + 1; h++) {
            int hits = 0;
            for (int i = 0; i + 1 < y.length; i++) {
                int from = 2 * y[i], to = 2 * y[i + 1];
                if (h == from || h > Math.min(from, to) && h < Math.max(from, to)) hits++;
            }
            if (h == 2 * y[y.length - 1]) hits++;
            best = Math.max(best, hits);
        }
    return best;
}
```

**Cost:** O(n²) time, O(1) space.

### Optimal: sweep over the heights

```java
static int maxCrossings(int[] y) {
    TreeMap<Integer, Integer> change = new TreeMap<>();
    for (int i = 0; i + 1 < y.length; i++) {
        int from = 2 * y[i], to = 2 * y[i + 1];
        if (i + 2 < y.length) to += to > from ? -1 : 1;
        change.merge(Math.min(from, to), 1, Integer::sum);
        change.merge(Math.max(from, to) + 1, -1, Integer::sum);
    }
    int now = 0, best = 0;
    for (int d : change.values()) best = Math.max(best, now += d);
    return best;
}
```

**Cost:** O(n log n) time, O(n) space.

## Maximum total area occupied by pistons

**Problem.** Every piston moves between `0` and `height`, one unit per second, and turns around at each end. `pos[i]` is where piston `i` starts, and `dir` holds `U` or `D` for its direction. The area under a piston equals its position. Return the largest total area at any moment.

**Example.** `height = 5`, `pos = [2, 5]`, `dir = "UD"` gives `7`.

### Brute force: move every piston each second

All pistons are back where they started after `2 × height` seconds, so that much time is enough.

```java
static long maxArea(int height, int[] pos, String dir) {
    int n = pos.length;
    int[] p = pos.clone(), d = new int[n];
    for (int i = 0; i < n; i++) d[i] = dir.charAt(i) == 'U' ? 1 : -1;
    long best = 0;
    for (int t = 0; t <= 2 * height; t++) {
        long sum = 0;
        for (int i = 0; i < n; i++) {
            sum += p[i];
            if (p[i] == height) d[i] = -1;
            if (p[i] == 0) d[i] = 1;
            p[i] += d[i];
        }
        best = Math.max(best, sum);
    }
    return best;
}
```

**Cost:** O(height × n) time, O(n) space.

### Optimal: sweep the turning points

The total changes at a steady speed until some piston turns. A turn at the top changes the speed by `-2`, and one at the bottom by `+2`. Each piston turns twice per cycle, so there are at most `2n` moments to look at.

```java
static long maxArea(int height, int[] pos, String dir) {
    TreeMap<Integer, Integer> turns = new TreeMap<>();
    long area = 0, speed = 0;
    for (int i = 0; i < pos.length; i++) {
        area += pos[i];
        boolean up = dir.charAt(i) == 'U';
        speed += up ? 1 : -1;
        int first = up ? height - pos[i] : pos[i];
        turns.merge(first, up ? -2 : 2, Integer::sum);
        turns.merge(first + height, up ? 2 : -2, Integer::sum);
    }
    long best = area;
    int time = 0;
    for (var e : turns.entrySet()) {
        area += speed * (e.getKey() - time);
        best = Math.max(best, area);
        time = e.getKey();
        speed += e.getValue();
    }
    return best;
}
```

**Cost:** O(n log n) time, O(n) space, whatever the height.

## Count strictly increasing subarrays

**Problem.** Count the subarrays whose values keep going up. A single element counts.

**Example.** `[1, 3, 5, 4, 4, 6]` gives `10`.

### Brute force: grow from every start

```java
static long increasing(int[] a) {
    long count = 0;
    for (int i = 0; i < a.length; i++)
        for (int j = i; j == i || j < a.length && a[j] > a[j - 1]; j++) count++;
    return count;
}
```

**Cost:** O(n²) time, O(1) space.

### Optimal: count by right end

If the rising run ending at `i` has length `k`, exactly `k` valid subarrays end at `i`.

```java
static long increasing(int[] a) {
    long count = 0;
    int run = 0;
    for (int i = 0; i < a.length; i++) {
        run = i > 0 && a[i] > a[i - 1] ? run + 1 : 1;
        count += run;
    }
    return count;
}
```

**Cost:** O(n) time, O(1) space.

## Maximum consecutive good numbers

**Problem.** Every value in `good` is a good number. Return the longest run of good numbers in `a`.

**Example.** `[1, 2, 3, 5, 4, 5, 1]` with `good = [3, 5]` gives `2`.

### Brute force: search the good list each time

```java
static int longestGood(int[] a, int[] good) {
    int run = 0, best = 0;
    for (int x : a) {
        boolean found = false;
        for (int g : good) if (g == x) found = true;
        run = found ? run + 1 : 0;
        best = Math.max(best, run);
    }
    return best;
}
```

**Cost:** O(n × good) time, O(1) space.

### Optimal: put the good numbers in a set

```java
static int longestGood(int[] a, int[] good) {
    Set<Integer> set = new HashSet<>();
    for (int g : good) set.add(g);
    int run = 0, best = 0;
    for (int x : a) {
        run = set.contains(x) ? run + 1 : 0;
        best = Math.max(best, run);
    }
    return best;
}
```

**Cost:** O(n + good) time on average, O(good) space.

## Maximum good subarray length

**Problem.** The title alone doesn't say what "good" means. This note uses the common version: a subarray is good if no value appears more than `k` times in it. Return the longest good length.

**Example.** `[1, 2, 3, 1, 2, 3, 1, 2]` with `k = 2` gives `6`.

### Brute force: grow from every start

```java
static int longestGoodSubarray(int[] a, int k) {
    int best = 0;
    for (int i = 0; i < a.length; i++) {
        Map<Integer, Integer> count = new HashMap<>();
        for (int j = i; j < a.length && count.merge(a[j], 1, Integer::sum) <= k; j++)
            best = Math.max(best, j - i + 1);
    }
    return best;
}
```

**Cost:** O(n²) time, O(n) space.

### Optimal: sliding window

Only the value just added can break the rule, so shrink until that one is back to `k`.

```java
static int longestGoodSubarray(int[] a, int k) {
    Map<Integer, Integer> count = new HashMap<>();
    int l = 0, best = 0;
    for (int r = 0; r < a.length; r++) {
        count.merge(a[r], 1, Integer::sum);
        while (count.get(a[r]) > k) count.merge(a[l++], -1, Integer::sum);
        best = Math.max(best, r - l + 1);
    }
    return best;
}
```

**Cost:** O(n) time on average, O(n) space.

## Maximum frequency score of a subarray

**Problem.** The score of a subarray is the sum of `value^count` over its different values, modulo `10⁹ + 7`. Return the highest score, after the modulo, of any subarray of size `k`.

**Example.** `[1, 1, 1, 2, 1, 2]` with `k = 3` gives `5`, from `[2, 1, 2]`: `2² + 1¹`.

### Brute force: score each window from scratch

```java
static int maxFrequencyScore(int[] a, int k) {
    final long MOD = 1_000_000_007L;
    long best = 0;
    for (int i = 0; i + k <= a.length; i++) {
        Map<Integer, Long> power = new HashMap<>();
        for (int j = i; j < i + k; j++) power.merge(a[j], (long) a[j], (p, x) -> p * x % MOD);
        long score = 0;
        for (long p : power.values()) score = (score + p) % MOD;
        best = Math.max(best, score);
    }
    return (int) best;
}
```

**Cost:** O(n × k) time, O(k) space.

### Optimal: change only two terms per step

When a count changes, take away the old power and add the new one.

```java
static int maxFrequencyScore(int[] a, int k) {
    Map<Integer, Integer> count = new HashMap<>();
    long score = 0, best = 0;
    for (int r = 0; r < a.length; r++) {
        score += change(count, a[r], 1);
        if (r >= k) score += change(count, a[r - k], -1);
        score = Math.floorMod(score, MOD);
        if (r >= k - 1) best = Math.max(best, score);
    }
    return (int) best;
}

static final long MOD = 1_000_000_007L;

static long change(Map<Integer, Integer> count, int x, int by) {
    int before = count.getOrDefault(x, 0), after = before + by;
    count.put(x, after);
    return term(x, after) - term(x, before);
}

static long term(long x, int times) {
    if (times == 0) return 0;
    long result = 1;
    for (x %= MOD; times > 0; times >>= 1, x = x * x % MOD)
        if ((times & 1) == 1) result = result * x % MOD;
    return result;
}
```

**Cost:** O(n log k) time, O(n) space.

**Common mistake:** letting the score go negative after a subtraction. `%` keeps the minus sign in Java, so use `Math.floorMod`.
