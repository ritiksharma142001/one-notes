---
title: Problems solved by sorting
sidebar_label: 2. Sorting problems
sidebar_position: 2
description: 'Custom comparators, intervals, visible mountains and sorting with one empty space in Java.'
---

Sorting is often the first step rather than the goal. Once the data is in the right order, a single pass usually finishes the job. The real question is which order to choose.

The code on this page assumes `import java.util.*;`.

## Rearrange in increasing-decreasing order

**Problem.** Sort the first half of the array upward and the second half downward, in place. The halves are the original halves. With an odd length, this note puts the middle element in the second half.

**Example.** `[5, 4, 6, 2, 3, 8, 9, 7]` becomes `[2, 4, 5, 6, 9, 8, 7, 3]`.

### Optimal: sort each half, reverse the second

```java
static void upThenDown(int[] a) {
    int half = a.length / 2;
    Arrays.sort(a, 0, half);
    Arrays.sort(a, half, a.length);
    for (int l = half, r = a.length - 1; l < r; l++, r--) {
        int t = a[l];
        a[l] = a[r];
        a[r] = t;
    }
}
```

**Cost:** O(n log n) time.

**Common mistake:** passing `Collections.reverseOrder()` with an `int[]`. Comparators only work with objects such as `Integer[]`.

## Sort characters in a string

**Problem.** Keep only the English letters and sort them. Capital letters come before small ones.

**Example.** `"TUF123#rocks!"` gives `"FTUckors"`.

### Better: filter and sort

```java
static String sortLetters(String s) {
    StringBuilder letters = new StringBuilder();
    for (char c : s.toCharArray()) if (c >= 'A' && c <= 'Z' || c >= 'a' && c <= 'z') letters.append(c);
    char[] out = letters.toString().toCharArray();
    Arrays.sort(out);
    return new String(out);
}
```

**Cost:** O(n log n) time, O(n) space.

### Optimal: counting sort

There are only 52 letters, so count each one and write them out in order.

```java
static String sortLetters(String s) {
    int[] count = new int['z' + 1];
    for (char c : s.toCharArray()) if (c >= 'A' && c <= 'Z' || c >= 'a' && c <= 'z') count[c]++;
    StringBuilder out = new StringBuilder();
    for (char c = 'A'; c <= 'z'; c++) out.append(String.valueOf(c).repeat(count[c]));
    return out.toString();
}
```

**Cost:** O(n) time, O(1) extra space.

## Sort threats

**Problem.** Each threat is `[id, severity, exploitability]`, and its score is `2 × severity + exploitability`. Sort by score, highest first. Equal scores go by smaller `id`.

**Example.** `[[101, 2, 3], [102, 3, 2], [103, 3, 3]]` gives `[[103, 3, 3], [102, 3, 2], [101, 2, 3]]`.

### Optimal: one comparator with two rules

```java
static int[][] sortThreats(int[][] threats) {
    int[][] out = threats.clone();
    Arrays.sort(out, (x, y) -> {
        long sx = 2L * x[1] + x[2], sy = 2L * y[1] + y[2];
        return sx != sy ? Long.compare(sy, sx) : Integer.compare(x[0], y[0]);
    });
    return out;
}
```

**Cost:** O(n log n) time.

**Common mistake:** comparing with `y - x`. The subtraction can overflow and give the wrong sign. `Integer.compare` and `Long.compare` can't.

## Number of visible mountains

**Problem.** A mountain with its peak at `(x, y)` has sides that go down at 45 degrees to the ground. It is visible if its peak isn't inside another mountain or on its edge. Count the visible ones.

**Example.** Peaks `[2, 2]`, `[6, 3]`, `[5, 4]` give `2`.

On the ground, a mountain covers `x - y` to `x + y`. A mountain is hidden exactly when its stretch lies inside another one.

### Brute force: compare every pair

```java
static int visibleMountains(int[][] peaks) {
    int count = 0;
    for (int i = 0; i < peaks.length; i++) {
        boolean visible = true;
        for (int j = 0; j < peaks.length; j++)
            if (i != j && peaks[j][0] - peaks[j][1] <= peaks[i][0] - peaks[i][1]
                    && peaks[j][0] + peaks[j][1] >= peaks[i][0] + peaks[i][1]) visible = false;
        if (visible) count++;
    }
    return count;
}
```

**Cost:** O(n²) time, O(1) space.

### Optimal: sort by left end

Sort by left end, and put the longer stretch first on a tie. Everything that could hide a mountain now comes before it, so it is visible only if it reaches further right than all of those. Two identical mountains hide each other, so neither counts.

```java
static int visibleMountains(int[][] peaks) {
    int n = peaks.length;
    int[][] s = new int[n][];
    for (int i = 0; i < n; i++) s[i] = new int[]{peaks[i][0] - peaks[i][1], peaks[i][0] + peaks[i][1]};
    Arrays.sort(s, (p, q) -> p[0] != q[0] ? Integer.compare(p[0], q[0]) : Integer.compare(q[1], p[1]));
    int count = 0, reach = Integer.MIN_VALUE;
    for (int i = 0; i < n; i++) {
        if (s[i][1] <= reach) continue;
        reach = s[i][1];
        if (i + 1 == n || !Arrays.equals(s[i], s[i + 1])) count++;
    }
    return count;
}
```

**Cost:** O(n log n) time, O(n) space.

## Maximal uncovered ranges

**Problem.** Some ranges `[l, r]` cover cells of an array with indexes `0` to `n - 1`, and they can overlap. Return the uncovered stretches, each as long as possible, from left to right.

**Example.** `n = 10` with `[3, 5]` and `[7, 8]` gives `[0, 2]`, `[6, 6]`, `[9, 9]`.

### Brute force: mark every cell

```java
static List<List<Integer>> uncovered(int n, int[][] ranges) {
    boolean[] covered = new boolean[n];
    for (int[] x : ranges) for (int i = x[0]; i <= x[1]; i++) covered[i] = true;
    List<List<Integer>> out = new ArrayList<>();
    for (int i = 0; i < n; i++) {
        if (covered[i]) continue;
        int start = i;
        while (i + 1 < n && !covered[i + 1]) i++;
        out.add(List.of(start, i));
    }
    return out;
}
```

**Cost:** O(n × ranges) time, O(n) space. It is impossible for `n` = one billion.

### Optimal: sort and look at the gaps

`next` is the first cell not yet known to be covered.

```java
static List<List<Integer>> uncovered(int n, int[][] ranges) {
    int[][] s = ranges.clone();
    Arrays.sort(s, (p, q) -> Integer.compare(p[0], q[0]));
    List<List<Integer>> out = new ArrayList<>();
    int next = 0;
    for (int[] x : s) {
        if (x[0] > next) out.add(List.of(next, x[0] - 1));
        next = Math.max(next, x[1] + 1);
    }
    if (next < n) out.add(List.of(next, n - 1));
    return out;
}
```

**Cost:** O(m log m) time for `m` ranges, whatever `n` is.

**Common mistake:** setting `next = x[1] + 1` without `Math.max`. A short range inside a long one would move it backwards.

## Longest self-contained substring

**Problem.** Find the longest substring, shorter than the whole string, whose letters appear nowhere outside it. The string has only lowercase letters. Return its length, or `-1`.

**Example.** `"abba"` gives `2`, from `"bb"`.

### Brute force: check every substring

```java
static int selfContained(String s) {
    int n = s.length(), best = -1;
    for (int i = 0; i < n; i++)
        for (int j = i; j < n; j++) {
            if (j - i + 1 == n) continue;
            boolean ok = true;
            for (int k = 0; k < n; k++)
                if ((k < i || k > j) && s.substring(i, j + 1).indexOf(s.charAt(k)) >= 0) ok = false;
            if (ok) best = Math.max(best, j - i + 1);
        }
    return best;
}
```

**Cost:** O(n⁴) time.

### Optimal: start only at first occurrences

A valid substring has to start where some letter appears for the first time, which leaves 26 starts at most. From each start, move right while keeping the furthest last occurrence of the letters inside. When the current index reaches it, the substring is complete.

```java
static int selfContained(String s) {
    int n = s.length(), best = -1;
    int[] first = new int[26], last = new int[26];
    Arrays.fill(first, -1);
    for (int i = 0; i < n; i++) {
        int c = s.charAt(i) - 'a';
        if (first[c] < 0) first[c] = i;
        last[c] = i;
    }
    for (int start : first) {
        if (start < 0) continue;
        int end = start;
        for (int i = start; i < n; i++) {
            int c = s.charAt(i) - 'a';
            if (first[c] < start) break;
            end = Math.max(end, last[c]);
            if (i == end && i - start + 1 < n) best = Math.max(best, i - start + 1);
        }
    }
    return best;
}
```

**Cost:** O(26 × n) time, O(1) space.

## Sort by moving items to the empty space

**Problem.** The array holds `0` to `n - 1` once each, and `0` is an empty space. One move puts any item into the empty space, which leaves its old place empty. The array is sorted when items `1` to `n - 1` are in order and the space is at the start or the end. Return the fewest moves.

**Example.** `[3, 1, 0, 4, 2]` gives `3`.

### Optimal: count cycles

Take one of the two goals. "The item here belongs there" forms cycles.

- **A cycle with the empty space**, of length `L`: each move puts one item in its final place, so it takes `L - 1` moves.
- **Any other cycle** of length `L` above 1: first move one of its items into the empty space to open it up, then finish. That takes `L + 1` moves.

Work this out for both goals and take the smaller.

```java
static int sortWithSpace(int[] a) {
    int n = a.length;
    int[] shifted = new int[n];
    for (int i = 0; i < n; i++) shifted[i] = (a[i] - 1 + n) % n;
    return Math.min(moves(a, 0), moves(shifted, n - 1));
}

/** a[i] is where the item at i belongs; the empty space belongs at home. */
static int moves(int[] a, int home) {
    boolean[] seen = new boolean[a.length];
    int total = 0;
    for (int i = 0; i < a.length; i++) {
        int length = 0;
        boolean hasSpace = false;
        for (int j = i; !seen[j]; j = a[j]) {
            seen[j] = true;
            length++;
            hasSpace |= a[j] == home;
        }
        if (length > 1) total += hasSpace ? length - 1 : length + 1;
    }
    return total;
}
```

**Cost:** O(n) time, O(n) space.
