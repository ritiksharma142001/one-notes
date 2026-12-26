---
title: Array basics
sidebar_label: 1. Basics
sidebar_position: 1
description: 'Fifteen warm-up array problems in Java: scanning, reversing, rotating and in-place edits.'
---

Most of these need one loop. Where a slower first idea teaches something, it is shown too. Where the single loop is already the best answer, only that is shown.

**Two ideas to take away**

- **Carry the answer:** keep the best value seen so far while scanning once.
- **Read and write pointers:** one index reads every element, another marks where the next kept element goes. This edits the array without a second one.

## Largest element

**Problem.** Return the largest value in a non-empty array.

**Example.** `[3, 9, 2, 7]` gives `9`.

### Brute force: sort first

After sorting, the largest value is last. This does far more work than needed and changes the input, so sort a copy.

```java
static int largest(int[] a) {
    int[] copy = a.clone();
    java.util.Arrays.sort(copy);
    return copy[copy.length - 1];
}
```

**Cost:** O(n log n) time, O(n) space.

### Optimal: one scan

Start with the first element and replace it whenever a bigger one appears.

```java
static int largest(int[] a) {
    int best = a[0];
    for (int x : a) best = Math.max(best, x);
    return best;
}
```

**Cost:** O(n) time, O(1) space.

**Common mistake:** starting `best` at `0`. An array of only negative numbers would then return `0`.

## Smallest element

**Problem.** Return the smallest value in a non-empty array.

**Example.** `[3, 9, 2, 7]` gives `2`.

### Optimal: one scan

The same scan as the largest element, with the comparison flipped.

```java
static int smallest(int[] a) {
    int best = a[0];
    for (int x : a) best = Math.min(best, x);
    return best;
}
```

**Cost:** O(n) time, O(1) space.

## Second largest element

**Problem.** Return the largest value that is strictly smaller than the maximum, or `-1` if there is none. Values are not negative.

**Example.** `[8, 8, 7, 6]` gives `7`, not `8`.

### Brute force: sort, then walk back

Sort a copy and move left from the end until the value changes.

```java
static int secondLargest(int[] a) {
    int[] s = a.clone();
    java.util.Arrays.sort(s);
    for (int i = s.length - 2; i >= 0; i--) {
        if (s[i] != s[s.length - 1]) return s[i];
    }
    return -1;
}
```

**Cost:** O(n log n) time, O(n) space.

### Better: two scans

Find the maximum, then find the largest value that is not equal to it.

```java
static int secondLargest(int[] a) {
    int max = a[0];
    for (int x : a) max = Math.max(max, x);
    int second = -1;
    for (int x : a) if (x != max) second = Math.max(second, x);
    return second;
}
```

**Cost:** O(n) time, O(1) space.

### Optimal: one scan

Keep both values. When a new maximum appears, the old maximum becomes the second.

```java
static int secondLargest(int[] a) {
    int max = -1, second = -1;
    for (int x : a) {
        if (x > max) {
            second = max;
            max = x;
        } else if (x < max && x > second) {
            second = x;
        }
    }
    return second;
}
```

**Cost:** O(n) time, O(1) space.

**Common mistake:** leaving out `x < max`. A repeated maximum would then be counted as the second largest.

## Linear search

**Problem.** Return the first index holding `target`, or `-1` if it is missing.

**Example.** In `[4, 1, 7, 1]`, searching for `1` gives index `1`.

### Optimal: check each element

With no order to rely on, any element could be the target, so every one may need a look.

```java
static int search(int[] a, int target) {
    for (int i = 0; i < a.length; i++) {
        if (a[i] == target) return i;
    }
    return -1;
}
```

**Cost:** O(n) time, O(1) space. If the array is sorted, binary search does it in O(log n).

## Sum of array elements

**Problem.** Add up all the elements.

**Example.** `[2, 5, 1]` gives `8`.

### Optimal: running total

```java
static long sum(int[] a) {
    long total = 0;
    for (int x : a) total += x;
    return total;
}
```

**Cost:** O(n) time, O(1) space.

**Common mistake:** using `int` for the total. Two values near two billion already overflow it.

## Average of all elements

**Problem.** Return the mean of a non-empty array.

**Example.** `[1, 2]` gives `1.5`.

### Optimal: total divided by count

```java
static double average(int[] a) {
    long total = 0;
    for (int x : a) total += x;
    return (double) total / a.length;
}
```

**Cost:** O(n) time, O(1) space.

**Common mistake:** writing `(double) (total / a.length)`. The whole-number division has already dropped the fraction by then.

## Count of odd numbers

**Problem.** Count how many elements are odd.

**Example.** `[1, 2, -3, 4]` gives `2`.

### Optimal: test the last bit

An odd number always has its lowest bit set.

```java
static int countOdd(int[] a) {
    int count = 0;
    for (int x : a) if ((x & 1) == 1) count++;
    return count;
}
```

**Cost:** O(n) time, O(1) space.

**Common mistake:** testing `x % 2 == 1`. In Java, `-3 % 2` is `-1`, so negative odd numbers are missed. `x % 2 != 0` is safe.

## Reverse an array

**Problem.** Reverse the array in place.

**Example.** `[1, 2, 3, 4]` becomes `[4, 3, 2, 1]`.

### Brute force: fill a second array

```java
static void reverse(int[] a) {
    int n = a.length;
    int[] out = new int[n];
    for (int i = 0; i < n; i++) out[i] = a[n - 1 - i];
    System.arraycopy(out, 0, a, 0, n);
}
```

**Cost:** O(n) time, O(n) space.

### Optimal: swap from both ends

The first and last elements trade places, then the pointers move inward until they meet.

```java
static void reverse(int[] a) {
    for (int l = 0, r = a.length - 1; l < r; l++, r--) {
        int t = a[l];
        a[l] = a[r];
        a[r] = t;
    }
}
```

**Cost:** O(n) time, O(1) space.

## Check if the array is sorted

**Problem.** Return `true` if the values never go down from left to right.

**Example.** `[1, 2, 2, 5]` is sorted. `[1, 3, 2]` is not.

### Brute force: compare every pair

```java
static boolean isSorted(int[] a) {
    for (int i = 0; i < a.length; i++)
        for (int j = i + 1; j < a.length; j++)
            if (a[i] > a[j]) return false;
    return true;
}
```

**Cost:** O(n²) time, O(1) space.

### Optimal: compare neighbours

If every neighbour is in order, the whole array is: `a ≤ b` and `b ≤ c` together mean `a ≤ c`.

```java
static boolean isSorted(int[] a) {
    for (int i = 1; i < a.length; i++)
        if (a[i - 1] > a[i]) return false;
    return true;
}
```

**Cost:** O(n) time, O(1) space.

## Remove duplicates from a sorted array

**Problem.** The array is sorted. Move its distinct values to the front, in order, and return how many there are.

**Example.** `[1, 1, 2, 3, 3]` returns `3`, and the array starts with `1, 2, 3`.

### Brute force: use a sorted set

```java
static int removeDuplicates(int[] a) {
    java.util.TreeSet<Integer> set = new java.util.TreeSet<>();
    for (int x : a) set.add(x);
    int k = 0;
    for (int x : set) a[k++] = x;
    return k;
}
```

**Cost:** O(n log n) time, O(n) space. It ignores the fact that the array is already sorted.

### Optimal: read and write pointers

Equal values sit next to each other. Write a value only when it differs from the last one written.

```java
static int removeDuplicates(int[] a) {
    if (a.length == 0) return 0;
    int k = 1;
    for (int i = 1; i < a.length; i++) {
        if (a[i] != a[k - 1]) a[k++] = a[i];
    }
    return k;
}
```

**Cost:** O(n) time, O(1) space.

**Dry run** on `[1, 1, 2, 3, 3]`:

| Read | Last written | Action | `k` |
|---|---|---|---|
| 1 | 1 | skip | 1 |
| 2 | 1 | write 2 | 2 |
| 3 | 2 | write 3 | 3 |
| 3 | 3 | skip | 3 |

## Left rotate by one

**Problem.** Shift every element one place left. The first element moves to the end.

**Example.** `[1, 2, 3]` becomes `[2, 3, 1]`.

### Optimal: save the first, shift the rest

```java
static void rotateOne(int[] a) {
    if (a.length == 0) return;
    int first = a[0];
    for (int i = 1; i < a.length; i++) a[i - 1] = a[i];
    a[a.length - 1] = first;
}
```

**Cost:** O(n) time, O(1) space.

## Left rotate by K places

**Problem.** Rotate the array left by `k` places. `k` can be larger than the array.

**Example.** `[1, 2, 3, 4, 5]` with `k = 2` becomes `[3, 4, 5, 1, 2]`.

### Brute force: rotate by one, K times

```java
static void rotate(int[] a, int k) {
    int n = a.length;
    if (n == 0) return;
    for (int step = 0; step < k % n; step++) {
        int first = a[0];
        for (int i = 1; i < n; i++) a[i - 1] = a[i];
        a[n - 1] = first;
    }
}
```

**Cost:** O(n × k) time, O(1) space.

### Better: place each element directly

The element at index `i` comes from index `(i + k) % n`.

```java
static void rotate(int[] a, int k) {
    int n = a.length;
    if (n == 0) return;
    int[] old = a.clone();
    for (int i = 0; i < n; i++) a[i] = old[(i + k % n) % n];
}
```

**Cost:** O(n) time, O(n) space.

### Optimal: three reversals

Reverse the first `k`, reverse the rest, then reverse everything. The last step swaps the two blocks, and the first two steps make each block come out in its original order.

```java
static void rotate(int[] a, int k) {
    int n = a.length;
    if (n == 0) return;
    k %= n;
    reverse(a, 0, k - 1);
    reverse(a, k, n - 1);
    reverse(a, 0, n - 1);
}

static void reverse(int[] a, int l, int r) {
    while (l < r) {
        int t = a[l];
        a[l++] = a[r];
        a[r--] = t;
    }
}
```

**Cost:** O(n) time, O(1) space.

**Dry run** with `k = 2`: `[1, 2, 3, 4, 5]` → `[2, 1, 3, 4, 5]` → `[2, 1, 5, 4, 3]` → `[3, 4, 5, 1, 2]`.

**Common mistake:** forgetting `k %= n`. The reversal then runs past the end of the array.

## Move zeros to the end

**Problem.** Move every `0` to the end and keep the other elements in order.

**Example.** `[0, 1, 0, 3, 12]` becomes `[1, 3, 12, 0, 0]`.

### Brute force: copy the non-zeros

A new array is already filled with zeros, so only the other values need copying.

```java
static void moveZeros(int[] a) {
    int[] out = new int[a.length];
    int k = 0;
    for (int x : a) if (x != 0) out[k++] = x;
    System.arraycopy(out, 0, a, 0, a.length);
}
```

**Cost:** O(n) time, O(n) space.

### Optimal: swap into the write position

`k` marks the first zero. Each non-zero value swaps into it.

```java
static void moveZeros(int[] a) {
    int k = 0;
    for (int i = 0; i < a.length; i++) {
        if (a[i] != 0) {
            int t = a[k];
            a[k++] = a[i];
            a[i] = t;
        }
    }
}
```

**Cost:** O(n) time, O(1) space.

## Maximum consecutive ones

**Problem.** The array holds only `0` and `1`. Return the length of the longest run of ones.

**Example.** `[1, 1, 0, 1, 1, 1]` gives `3`.

### Brute force: start a run at every index

```java
static int maxOnes(int[] a) {
    int best = 0;
    for (int i = 0; i < a.length; i++) {
        int j = i;
        while (j < a.length && a[j] == 1) j++;
        best = Math.max(best, j - i);
    }
    return best;
}
```

**Cost:** O(n²) time, O(1) space.

### Optimal: count and reset

```java
static int maxOnes(int[] a) {
    int run = 0, best = 0;
    for (int x : a) {
        run = x == 1 ? run + 1 : 0;
        best = Math.max(best, run);
    }
    return best;
}
```

**Cost:** O(n) time, O(1) space.

**Common mistake:** updating `best` only when a zero appears. A run that reaches the end of the array is then missed.

## Find the missing number

**Problem.** The array holds `n` different numbers from `0` to `n`, so exactly one is missing. Find it.

**Example.** `[3, 0, 1]` gives `2`.

### Brute force: look for each number

```java
static int missing(int[] a) {
    for (int want = 0; want <= a.length; want++) {
        boolean found = false;
        for (int x : a) if (x == want) found = true;
        if (!found) return want;
    }
    return -1;
}
```

**Cost:** O(n²) time, O(1) space.

### Better: mark what was seen

```java
static int missing(int[] a) {
    boolean[] seen = new boolean[a.length + 1];
    for (int x : a) seen[x] = true;
    for (int i = 0; i < seen.length; i++) if (!seen[i]) return i;
    return -1;
}
```

**Cost:** O(n) time, O(n) space.

### Optimal: XOR everything

A number XORed with itself is `0`. XOR all the indexes, `n` and all the values: every number that is present cancels out and the missing one is left.

```java
static int missing(int[] a) {
    int x = a.length;
    for (int i = 0; i < a.length; i++) x ^= i ^ a[i];
    return x;
}
```

**Cost:** O(n) time, O(1) space. Subtracting the actual sum from `n(n + 1) / 2` also works, but use `long` so the sum can't overflow.
