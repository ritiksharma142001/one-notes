---
title: Merging, order and sorted arrays
sidebar_label: 6. Merging and order
sidebar_position: 6
description: 'Inversions, reverse pairs, merging, unions, intersections and leaders in Java.'
---

Sorted data lets one comparison rule out many elements at once. Most answers here walk two sorted parts side by side, or use merge sort to create those sorted parts.

The code on this page assumes `import java.util.*;`.

## Merge two sorted arrays in place

**Problem.** `a` has `n` sorted values followed by empty space for `m` more. `b` has `m` sorted values. Merge `b` into `a`.

**Example.** `a = [1, 5, 9, 0, 0]`, `n = 3`, `b = [2, 7]` makes `a = [1, 2, 5, 7, 9]`.

### Brute force: add and sort

```java
static void merge(int[] a, int n, int[] b) {
    System.arraycopy(b, 0, a, n, b.length);
    Arrays.sort(a);
}
```

**Cost:** O((n + m) log(n + m)) time.

### Optimal: fill from the back

The empty space is at the end, so place the largest values first. Nothing unread gets overwritten.

```java
static void merge(int[] a, int n, int[] b) {
    int i = n - 1, j = b.length - 1;
    for (int k = n + b.length - 1; j >= 0; k--) {
        if (i >= 0 && a[i] > b[j]) a[k] = a[i--];
        else a[k] = b[j--];
    }
}
```

**Cost:** O(n + m) time, O(1) space. When `b` runs out, the rest of `a` is already in place.

### Variation: two full arrays with no spare room

Here `a` must end up with the smallest values and `b` with the rest. Compare elements a fixed gap apart, swap them if they are out of order, and halve the gap until it reaches 1. This is one pass of Shell sort per gap.

```java
static void mergeFull(int[] a, int[] b) {
    int total = a.length + b.length;
    for (int gap = (total + 1) / 2; gap > 0; gap = gap == 1 ? 0 : (gap + 1) / 2)
        for (int i = 0, j = gap; j < total; i++, j++) {
            int x = i < a.length ? a[i] : b[i - a.length];
            int y = j < a.length ? a[j] : b[j - a.length];
            if (x > y) {
                if (i < a.length) a[i] = y; else b[i - a.length] = y;
                if (j < a.length) a[j] = x; else b[j - a.length] = x;
            }
        }
}
```

**Cost:** O((n + m) log(n + m)) time, O(1) space.

## Count inversions

**Problem.** Count the pairs `i < j` where `a[i] > a[j]`. It measures how far the array is from being sorted.

**Example.** `[5, 3, 2, 4, 1]` gives `8`.

### Brute force: every pair

```java
static long inversions(int[] a) {
    long count = 0;
    for (int i = 0; i < a.length; i++)
        for (int j = i + 1; j < a.length; j++) if (a[i] > a[j]) count++;
    return count;
}
```

**Cost:** O(n²) time, O(1) space.

### Optimal: count while merge sorting

When merging two sorted halves, if the right value is smaller than the left one, it is also smaller than everything left in the left half. Add them all at once.

```java
static long inversions(int[] a) {
    return sort(a, new int[a.length], 0, a.length - 1);
}

static long sort(int[] a, int[] tmp, int l, int r) {
    if (l >= r) return 0;
    int mid = (l + r) >>> 1;
    long count = sort(a, tmp, l, mid) + sort(a, tmp, mid + 1, r);
    int i = l, j = mid + 1;
    for (int k = l; k <= r; k++) {
        if (j > r || i <= mid && a[i] <= a[j]) {
            tmp[k] = a[i++];
        } else {
            count += mid - i + 1;
            tmp[k] = a[j++];
        }
    }
    System.arraycopy(tmp, l, a, l, r - l + 1);
    return count;
}
```

**Cost:** O(n log n) time, O(n) space. It sorts the array, so pass a copy if the order matters.

**Common mistake:** using `a[i] < a[j]`. Equal values would then count as inversions.

## Reverse pairs

**Problem.** Count the pairs `i < j` where `a[i] > 2 × a[j]`.

**Example.** `[6, 4, 1, 2, 7]` gives `3`: `(6, 1)`, `(6, 2)` and `(4, 1)`.

### Brute force: every pair

```java
static long reversePairs(int[] a) {
    long count = 0;
    for (int i = 0; i < a.length; i++)
        for (int j = i + 1; j < a.length; j++) if (a[i] > 2L * a[j]) count++;
    return count;
}
```

**Cost:** O(n²) time, O(1) space.

### Optimal: count, then merge

The counting rule is different from the sorting rule, so count in its own loop before merging. Both halves are sorted, so `j` only moves forward.

```java
static long reversePairs(int[] a) {
    return sort(a, 0, a.length);
}

static long sort(int[] a, int l, int r) {
    if (r - l < 2) return 0;
    int mid = (l + r) >>> 1;
    long count = sort(a, l, mid) + sort(a, mid, r);
    for (int i = l, j = mid; i < mid; i++) {
        while (j < r && a[i] > 2L * a[j]) j++;
        count += j - mid;
    }
    int[] merged = new int[r - l];
    for (int i = l, j = mid, k = 0; k < merged.length; k++)
        merged[k] = j == r || i < mid && a[i] <= a[j] ? a[i++] : a[j++];
    System.arraycopy(merged, 0, a, l, merged.length);
    return count;
}
```

**Cost:** O(n log n) time, O(n) space.

**Common mistake:** writing `2 * a[j]` with `int`. Large values overflow and give the wrong sign.

## Union of two sorted arrays

**Problem.** Return the different values found in either array, in sorted order.

**Example.** `[1, 2, 2, 3]` and `[2, 5]` give `[1, 2, 3, 5]`.

### Brute force: a sorted set

```java
static List<Integer> union(int[] a, int[] b) {
    TreeSet<Integer> set = new TreeSet<>();
    for (int x : a) set.add(x);
    for (int x : b) set.add(x);
    return new ArrayList<>(set);
}
```

**Cost:** O((n + m) log(n + m)) time.

### Optimal: walk both arrays

Take the smaller front value, and add it only if it differs from the last one added.

```java
static List<Integer> union(int[] a, int[] b) {
    List<Integer> out = new ArrayList<>();
    int i = 0, j = 0;
    while (i < a.length || j < b.length) {
        int x = j == b.length || i < a.length && a[i] <= b[j] ? a[i++] : b[j++];
        if (out.isEmpty() || out.get(out.size() - 1) != x) out.add(x);
    }
    return out;
}
```

**Cost:** O(n + m) time, O(1) extra space.

## Intersection of two sorted arrays

**Problem.** Return the values found in both arrays. A value that appears twice in both appears twice in the answer.

**Example.** `[1, 2, 2, 3, 5]` and `[1, 2, 7]` give `[1, 2]`.

### Brute force: match and mark

```java
static List<Integer> intersection(int[] a, int[] b) {
    boolean[] used = new boolean[b.length];
    List<Integer> out = new ArrayList<>();
    for (int x : a)
        for (int j = 0; j < b.length; j++)
            if (!used[j] && b[j] == x) {
                used[j] = true;
                out.add(x);
                break;
            }
    return out;
}
```

**Cost:** O(n × m) time, O(m) space.

### Optimal: move the smaller side

```java
static List<Integer> intersection(int[] a, int[] b) {
    List<Integer> out = new ArrayList<>();
    int i = 0, j = 0;
    while (i < a.length && j < b.length) {
        if (a[i] < b[j]) i++;
        else if (a[i] > b[j]) j++;
        else {
            out.add(a[i]);
            i++;
            j++;
        }
    }
    return out;
}
```

**Cost:** O(n + m) time, O(1) extra space.

## Intersection of three sorted arrays

**Problem.** Each array is strictly increasing. Return the values found in all three.

**Example.** `[1, 2, 3, 5]`, `[1, 2, 5, 7]` and `[1, 3, 5, 8]` give `[1, 5]`.

### Better: count each value

```java
static List<Integer> threeWay(int[] a, int[] b, int[] c) {
    Map<Integer, Integer> count = new TreeMap<>();
    for (int[] arr : List.of(a, b, c)) for (int x : arr) count.merge(x, 1, Integer::sum);
    List<Integer> out = new ArrayList<>();
    count.forEach((value, times) -> { if (times == 3) out.add(value); });
    return out;
}
```

**Cost:** O(n log n) time, O(n) space, where `n` is the total length.

### Optimal: three pointers

If the three fronts are equal, take the value. Otherwise move every pointer that is behind the largest front.

```java
static List<Integer> threeWay(int[] a, int[] b, int[] c) {
    List<Integer> out = new ArrayList<>();
    int i = 0, j = 0, k = 0;
    while (i < a.length && j < b.length && k < c.length) {
        int max = Math.max(a[i], Math.max(b[j], c[k]));
        if (a[i] == max && b[j] == max && c[k] == max) {
            out.add(max);
            i++;
            j++;
            k++;
        } else {
            if (a[i] < max) i++;
            if (b[j] < max) j++;
            if (c[k] < max) k++;
        }
    }
    return out;
}
```

**Cost:** O(n) time, O(1) extra space.

## Longest common subsequence of sorted arrays

**Problem.** Each row is strictly increasing. Return the longest sequence that is a subsequence of every row.

**Example.** `[[1, 3, 4], [1, 4, 7, 9]]` gives `[1, 4]`.

### Brute force: search every row

```java
static List<Integer> commonSequence(int[][] rows) {
    List<Integer> out = new ArrayList<>();
    for (int x : rows[0]) {
        boolean everywhere = true;
        for (int[] row : rows) {
            boolean found = false;
            for (int y : row) if (x == y) found = true;
            everywhere &= found;
        }
        if (everywhere) out.add(x);
    }
    return out;
}
```

**Cost:** O(first row × total values) time.

### Optimal: count rows per value

Every row is increasing, so shared values always appear in the same order. The answer is simply the values that are in every row.

```java
static List<Integer> commonSequence(int[][] rows) {
    Map<Integer, Integer> count = new HashMap<>();
    for (int[] row : rows) for (int x : row) count.merge(x, 1, Integer::sum);
    List<Integer> out = new ArrayList<>();
    for (int x : rows[0]) if (count.get(x) == rows.length) out.add(x);
    return out;
}
```

**Cost:** O(total values) time on average, and the same space.

## Sort transformed array

**Problem.** `x` is sorted. Apply `f(v) = a·v² + b·v + c` to each value and return the results sorted.

**Example.** `[-4, -2, 2, 4]` with `a = 1`, `b = 3`, `c = 5` gives `[3, 9, 15, 33]`.

### Brute force: transform and sort

```java
static int[] sortTransformed(int[] x, int a, int b, int c) {
    int[] out = new int[x.length];
    for (int i = 0; i < x.length; i++) out[i] = a * x[i] * x[i] + b * x[i] + c;
    Arrays.sort(out);
    return out;
}
```

**Cost:** O(n log n) time.

### Optimal: work in from both ends

The curve opens upward when `a > 0`, so the largest results are at the two ends: fill from the back. When `a ≤ 0`, the smallest are at the ends: fill from the front.

```java
static int[] sortTransformed(int[] x, int a, int b, int c) {
    int n = x.length, l = 0, r = n - 1;
    int[] out = new int[n];
    for (int k = 0; k < n; k++) {
        int fl = a * x[l] * x[l] + b * x[l] + c;
        int fr = a * x[r] * x[r] + b * x[r] + c;
        if (a > 0) {
            out[n - 1 - k] = Math.max(fl, fr);
            if (fl >= fr) l++; else r--;
        } else {
            out[k] = Math.min(fl, fr);
            if (fl <= fr) l++; else r--;
        }
    }
    return out;
}
```

**Cost:** O(n) time, O(1) extra space.

## Leaders in an array

**Problem.** A leader is greater than every element to its right. Return the leaders in their original order. The last element is always one.

**Example.** `[10, 22, 12, 3, 0, 6]` gives `[22, 12, 6]`.

### Brute force: check everything to the right

```java
static List<Integer> leaders(int[] a) {
    List<Integer> out = new ArrayList<>();
    for (int i = 0; i < a.length; i++) {
        boolean leader = true;
        for (int j = i + 1; j < a.length; j++) if (a[j] >= a[i]) leader = false;
        if (leader) out.add(a[i]);
    }
    return out;
}
```

**Cost:** O(n²) time.

### Optimal: scan from the right

The largest value seen so far is all you need to compare with.

```java
static List<Integer> leaders(int[] a) {
    List<Integer> out = new ArrayList<>();
    for (int i = a.length - 1; i >= 0; i--)
        if (out.isEmpty() || a[i] > out.get(out.size() - 1)) out.add(a[i]);
    Collections.reverse(out);
    return out;
}
```

**Cost:** O(n) time, O(1) extra space. The last leader found is also the largest value so far.

## Rearrange array elements by sign

**Problem.** The array has as many positive as negative numbers. Alternate them, starting with a positive, and keep the order within each sign.

**Example.** `[2, 4, 5, -1, -3, -4]` gives `[2, -1, 4, -3, 5, -4]`.

### Better: split, then join

```java
static int[] bySign(int[] a) {
    List<Integer> pos = new ArrayList<>(), neg = new ArrayList<>();
    for (int x : a) (x > 0 ? pos : neg).add(x);
    int[] out = new int[a.length];
    for (int i = 0; i < pos.size(); i++) {
        out[2 * i] = pos.get(i);
        out[2 * i + 1] = neg.get(i);
    }
    return out;
}
```

**Cost:** O(n) time in two passes, with two extra lists.

### Optimal: write straight into place

```java
static int[] bySign(int[] a) {
    int[] out = new int[a.length];
    int p = 0, q = 1;
    for (int x : a) {
        if (x > 0) {
            out[p] = x;
            p += 2;
        } else {
            out[q] = x;
            q += 2;
        }
    }
    return out;
}
```

**Cost:** O(n) time in one pass, O(n) space for the answer.

## Dot product of two sparse vectors

**Problem.** Multiply two equal-length vectors position by position and add the results. Most values are `0`.

**Example.** `[1, 0, 0, 2, 3]` and `[0, 3, 0, 4, 0]` give `8`.

### Brute force: visit every position

```java
static long dot(int[] a, int[] b) {
    long sum = 0;
    for (int i = 0; i < a.length; i++) sum += (long) a[i] * b[i];
    return sum;
}
```

**Cost:** O(n) time, even if only a few values matter.

### Optimal: keep only the non-zero values

Store each vector as `[index, value]` pairs once. Every later dot product walks the two short lists.

```java
static long dot(int[] a, int[] b) {
    List<int[]> x = compress(a), y = compress(b);
    long sum = 0;
    for (int i = 0, j = 0; i < x.size() && j < y.size(); ) {
        int[] p = x.get(i), q = y.get(j);
        if (p[0] == q[0]) {
            sum += (long) p[1] * q[1];
            i++;
            j++;
        } else if (p[0] < q[0]) i++;
        else j++;
    }
    return sum;
}

static List<int[]> compress(int[] v) {
    List<int[]> out = new ArrayList<>();
    for (int i = 0; i < v.length; i++) if (v[i] != 0) out.add(new int[]{i, v[i]});
    return out;
}
```

**Cost:** O(n) once to compress, then O(non-zero values) for each product.

## Product of two run-length encoded arrays

**Problem.** `[value, count]` means the value repeats `count` times. Both inputs describe arrays of the same length. Return their position-by-position product, encoded with as few pairs as possible.

**Example.** `[[1, 3], [2, 3]]` and `[[6, 3], [3, 3]]` give `[[6, 6]]`.

### Brute force: expand, multiply, encode

It works, but a count of a billion needs a billion cells.

### Optimal: use up the shorter run

```java
static List<List<Integer>> multiplyRuns(int[][] a, int[][] b) {
    List<List<Integer>> out = new ArrayList<>();
    int i = 0, j = 0, usedA = 0, usedB = 0;
    while (i < a.length && j < b.length) {
        int count = Math.min(a[i][1] - usedA, b[j][1] - usedB);
        int product = a[i][0] * b[j][0];
        int last = out.size() - 1;
        if (last >= 0 && out.get(last).get(0) == product)
            out.set(last, List.of(product, out.get(last).get(1) + count));
        else out.add(List.of(product, count));
        usedA += count;
        usedB += count;
        if (usedA == a[i][1]) { i++; usedA = 0; }
        if (usedB == b[j][1]) { j++; usedB = 0; }
    }
    return out;
}
```

**Cost:** O(pairs in a + pairs in b) time.

**Common mistake:** not joining neighbouring runs with the same product, as in the example.

## Merge operations to turn an array into a palindrome

**Problem.** One move replaces two neighbours with their sum. All values are positive. Return the fewest moves that make the array read the same both ways.

**Example.** `[4, 3, 2, 1, 2, 3, 1]` gives `2`: merge the last two values to get `[4, 3, 2, 1, 2, 4]`, then merge `1` and `2` to get `[4, 3, 2, 3, 4]`.

### Optimal: match the two ends

If the ends are equal, both are done. Otherwise the smaller end has to grow, and merging it inward is the only way.

```java
static int palindromeMerges(int[] a) {
    int l = 0, r = a.length - 1, moves = 0;
    long left = a[l], right = a[r];
    while (l < r) {
        if (left == right) {
            if (++l < a.length) left = a[l];
            if (--r >= 0) right = a[r];
        } else if (left < right) {
            left += a[++l];
            moves++;
        } else {
            right += a[--r];
            moves++;
        }
    }
    return moves;
}
```

**Cost:** O(n) time, O(1) space.

**Why it is safe:** the outer block of the final palindrome is the smallest equal sum from both ends. Stopping at the first match keeps the most pieces, so it uses the fewest moves.

## Binary searchable numbers in an unsorted array

**Problem.** All values are different. A binary search that picks its pivot at random still works on some unsorted arrays. Count the values it is guaranteed to find.

**Example.** `[-1, 5, 2]` gives `1`: only `-1` is always found.

A value is always found when everything on its left is smaller and everything on its right is larger. Otherwise some pivot sends the search the wrong way.

### Brute force: check both sides

```java
static int searchable(int[] a) {
    int count = 0;
    for (int i = 0; i < a.length; i++) {
        boolean ok = true;
        for (int j = 0; j < a.length; j++) if (j < i && a[j] > a[i] || j > i && a[j] < a[i]) ok = false;
        if (ok) count++;
    }
    return count;
}
```

**Cost:** O(n²) time, O(1) space.

### Optimal: largest on the left, smallest on the right

```java
static int searchable(int[] a) {
    int n = a.length, count = 0;
    int[] minRight = new int[n + 1];
    minRight[n] = Integer.MAX_VALUE;
    for (int i = n - 1; i >= 0; i--) minRight[i] = Math.min(a[i], minRight[i + 1]);
    int maxLeft = Integer.MIN_VALUE;
    for (int i = 0; i < n; i++) {
        maxLeft = Math.max(maxLeft, a[i]);
        if (a[i] == maxLeft && a[i] == minRight[i]) count++;
    }
    return count;
}
```

**Cost:** O(n) time, O(n) space.
