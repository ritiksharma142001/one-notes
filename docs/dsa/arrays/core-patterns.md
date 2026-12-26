---
title: Core array patterns
sidebar_label: 3. Core patterns
sidebar_position: 3
description: 'Kadane, voting, three-way partition, next permutation and cycle detection explained in Java.'
---

These eight problems each have a one-pass answer that is hard to invent on the spot and easy to remember once you know why it works.

## Kadane's algorithm

**Problem.** Return the largest sum of a non-empty subarray. A subarray is a continuous part of the array.

**Example.** `[-2, 1, -3, 4, -1, 2, 1, -5, 4]` gives `6`, from `[4, -1, 2, 1]`.

### Brute force: recompute every sum

```java
static long maxSubarray(int[] a) {
    long best = Long.MIN_VALUE;
    for (int i = 0; i < a.length; i++)
        for (int j = i; j < a.length; j++) {
            long sum = 0;
            for (int k = i; k <= j; k++) sum += a[k];
            best = Math.max(best, sum);
        }
    return best;
}
```

**Cost:** O(n³) time, O(1) space.

### Better: extend the running sum

The sum from `i` to `j` is the sum from `i` to `j - 1` plus one element.

```java
static long maxSubarray(int[] a) {
    long best = Long.MIN_VALUE;
    for (int i = 0; i < a.length; i++) {
        long sum = 0;
        for (int j = i; j < a.length; j++) {
            sum += a[j];
            best = Math.max(best, sum);
        }
    }
    return best;
}
```

**Cost:** O(n²) time, O(1) space.

### Optimal: drop a negative start

A running sum below zero only makes whatever follows smaller, so start again from the next element.

```java
static long maxSubarray(int[] a) {
    long best = a[0], sum = 0;
    for (int x : a) {
        sum += x;
        best = Math.max(best, sum);
        if (sum < 0) sum = 0;
    }
    return best;
}
```

**Cost:** O(n) time, O(1) space.

**Common mistake:** resetting `sum` before updating `best`. An array of only negative numbers then returns `0`, which no subarray adds up to.

## Maximum product subarray

**Problem.** Return the largest product of a non-empty subarray.

**Example.** `[2, 3, -2, 4]` gives `6`. `[-2, 3, -4]` gives `24`.

### Brute force: try every subarray

```java
static long maxProduct(int[] a) {
    long best = Long.MIN_VALUE;
    for (int i = 0; i < a.length; i++) {
        long product = 1;
        for (int j = i; j < a.length; j++) {
            product *= a[j];
            best = Math.max(best, product);
        }
    }
    return best;
}
```

**Cost:** O(n²) time, O(1) space.

### Optimal: track the largest and the smallest

A negative number turns the smallest product into the largest, so keep both. At each element, either extend a product or start fresh.

```java
static long maxProduct(int[] a) {
    long hi = a[0], lo = a[0], best = a[0];
    for (int i = 1; i < a.length; i++) {
        long x = a[i];
        long withHi = hi * x, withLo = lo * x;
        hi = Math.max(x, Math.max(withHi, withLo));
        lo = Math.min(x, Math.min(withHi, withLo));
        best = Math.max(best, hi);
    }
    return best;
}
```

**Cost:** O(n) time, O(1) space.

**Dry run** on `[-2, 3, -4]`:

| Element | `hi` | `lo` | `best` |
|---|---|---|---|
| -2 | -2 | -2 | -2 |
| 3 | 3 | -6 | 3 |
| -4 | 24 | -12 | 24 |

**Common mistake:** updating `hi` and then using the new `hi` to compute `lo`. Compute both products first.

## Sort an array of 0s, 1s and 2s

**Problem.** Sort an array that holds only `0`, `1` and `2`, in place.

**Example.** `[2, 0, 1, 2, 0]` becomes `[0, 0, 1, 2, 2]`.

### Brute force: a normal sort

```java
static void sortColors(int[] a) {
    java.util.Arrays.sort(a);
}
```

**Cost:** O(n log n) time in general.

### Better: count, then rewrite

```java
static void sortColors(int[] a) {
    int[] count = new int[3];
    for (int x : a) count[x]++;
    int k = 0;
    for (int value = 0; value < 3; value++)
        while (count[value]-- > 0) a[k++] = value;
}
```

**Cost:** O(n) time in two passes, O(1) space.

### Optimal: Dutch national flag

Three pointers split the array into four zones: zeros before `lo`, ones from `lo` to `mid - 1`, unknown from `mid` to `hi`, and twos after `hi`. Each step shrinks the unknown zone.

```java
static void sortColors(int[] a) {
    int lo = 0, mid = 0, hi = a.length - 1;
    while (mid <= hi) {
        if (a[mid] == 0) swap(a, lo++, mid++);
        else if (a[mid] == 1) mid++;
        else swap(a, mid, hi--);
    }
}

static void swap(int[] a, int i, int j) {
    int t = a[i];
    a[i] = a[j];
    a[j] = t;
}
```

**Cost:** O(n) time in one pass, O(1) space.

**Common mistake:** moving `mid` after swapping with `hi`. The value that came from the right hasn't been checked yet. A value from `lo` is safe because it is always a `1`, or `mid` itself.

## Majority element (more than n/2)

**Problem.** One value appears more than `n / 2` times. Find it.

**Example.** `[2, 2, 1, 1, 2]` gives `2`.

### Brute force: count each value

```java
static int majority(int[] a) {
    for (int x : a) {
        int count = 0;
        for (int y : a) if (x == y) count++;
        if (count > a.length / 2) return x;
    }
    return -1;
}
```

**Cost:** O(n²) time, O(1) space.

### Better: hash map of counts

```java
static int majority(int[] a) {
    java.util.Map<Integer, Integer> count = new java.util.HashMap<>();
    for (int x : a)
        if (count.merge(x, 1, Integer::sum) > a.length / 2) return x;
    return -1;
}
```

**Cost:** O(n) time on average, O(n) space.

### Optimal: Boyer–Moore voting

Cancel one copy of the candidate against each different value. The majority has more copies than everything else combined, so it can't be cancelled out completely.

```java
static int majority(int[] a) {
    int candidate = 0, votes = 0;
    for (int x : a) {
        if (votes == 0) candidate = x;
        votes += x == candidate ? 1 : -1;
    }
    return candidate;
}
```

**Cost:** O(n) time, O(1) space.

**Common mistake:** trusting the candidate when a majority isn't guaranteed. In that case, count it once more to confirm.

## Majority element (more than n/3)

**Problem.** Return every value that appears more than `n / 3` times. There can be two at most.

**Example.** `[1, 1, 1, 3, 3, 2, 2, 2]` gives `1` and `2`.

### Brute force: count each new value

```java
static java.util.List<Integer> majorityThird(int[] a) {
    java.util.List<Integer> out = new java.util.ArrayList<>();
    for (int x : a) {
        if (out.contains(x)) continue;
        int count = 0;
        for (int y : a) if (x == y) count++;
        if (count > a.length / 3) out.add(x);
    }
    return out;
}
```

**Cost:** O(n²) time, O(1) extra space.

### Better: hash map of counts

```java
static java.util.List<Integer> majorityThird(int[] a) {
    java.util.Map<Integer, Integer> count = new java.util.HashMap<>();
    java.util.List<Integer> out = new java.util.ArrayList<>();
    for (int x : a)
        if (count.merge(x, 1, Integer::sum) == a.length / 3 + 1) out.add(x);
    return out;
}
```

**Cost:** O(n) time on average, O(n) space.

### Optimal: voting with two candidates

Three values can't each fill more than a third, so two candidates are enough. A value that matches neither cancels one vote from both. The second pass confirms the counts.

```java
static java.util.List<Integer> majorityThird(int[] a) {
    int c1 = 0, c2 = 0, v1 = 0, v2 = 0;
    for (int x : a) {
        if (v1 > 0 && x == c1) v1++;
        else if (v2 > 0 && x == c2) v2++;
        else if (v1 == 0) { c1 = x; v1 = 1; }
        else if (v2 == 0) { c2 = x; v2 = 1; }
        else { v1--; v2--; }
    }
    int n1 = 0, n2 = 0;
    for (int x : a) {
        if (v1 > 0 && x == c1) n1++;
        else if (v2 > 0 && x == c2) n2++;
    }
    java.util.List<Integer> out = new java.util.ArrayList<>();
    if (n1 > a.length / 3) out.add(c1);
    if (n2 > a.length / 3) out.add(c2);
    return out;
}
```

**Cost:** O(n) time, O(1) space.

**Common mistake:** checking for an empty slot before checking for a match. The same value can then take both slots.

## Next permutation

**Problem.** Rearrange the array into the next larger order, as in a dictionary. If it is already the largest, return to the smallest.

**Example.** `[1, 3, 2]` becomes `[2, 1, 3]`. `[3, 2, 1]` becomes `[1, 2, 3]`.

### Brute force: list every permutation

Generate all the orders, sort them and pick the one after the current order. With `n!` orders, ten elements already mean over three million, so this is only worth mentioning in an interview.

**Cost:** at least O(n! × n) time.

### Optimal: change as far right as possible

1. From the right, find the first element smaller than the one after it. Call it the pivot. Everything after it is in falling order.
2. Swap the pivot with the smallest larger value on its right, which is the first one found from the end.
3. Reverse the part after the pivot, so it becomes as small as possible.

If there is no pivot, the whole array is falling, and step 3 alone gives the smallest order.

```java
static void nextPermutation(int[] a) {
    int i = a.length - 2;
    while (i >= 0 && a[i] >= a[i + 1]) i--;
    if (i >= 0) {
        int j = a.length - 1;
        while (a[j] <= a[i]) j--;
        swap(a, i, j);
    }
    for (int l = i + 1, r = a.length - 1; l < r; l++, r--) swap(a, l, r);
}

static void swap(int[] a, int i, int j) {
    int t = a[i];
    a[i] = a[j];
    a[j] = t;
}
```

**Cost:** O(n) time, O(1) space.

**Dry run** on `[2, 1, 5, 4, 3]`: the pivot is `1`, it swaps with `3` to give `[2, 3, 5, 4, 1]`, and reversing the end gives `[2, 3, 1, 4, 5]`.

**Common mistake:** using `>` instead of `>=` in the first loop. Repeated values such as `[1, 5, 5]` then give the wrong result.

## Find the duplicate number

**Problem.** The array has `n + 1` numbers, each from `1` to `n`. One value repeats, possibly many times. Find it without changing the array.

**Example.** `[1, 3, 4, 2, 2]` gives `2`.

### Brute force: compare every pair

```java
static int findDuplicate(int[] a) {
    for (int i = 0; i < a.length; i++)
        for (int j = i + 1; j < a.length; j++)
            if (a[i] == a[j]) return a[i];
    return -1;
}
```

**Cost:** O(n²) time, O(1) space.

### Better: mark what was seen

```java
static int findDuplicate(int[] a) {
    boolean[] seen = new boolean[a.length];
    for (int x : a) {
        if (seen[x]) return x;
        seen[x] = true;
    }
    return -1;
}
```

**Cost:** O(n) time, O(n) space.

### Optimal: treat it as a linked list with a cycle

Read `a[i]` as "from `i`, go to `a[i]`". Two indexes hold the duplicate, so two arrows point to the same place, and that place is where a cycle begins. Floyd's slow and fast pointers find it.

```java
static int findDuplicate(int[] a) {
    int slow = a[0], fast = a[a[0]];
    while (slow != fast) {
        slow = a[slow];
        fast = a[a[fast]];
    }
    slow = 0;
    while (slow != fast) {
        slow = a[slow];
        fast = a[fast];
    }
    return slow;
}
```

**Cost:** O(n) time, O(1) space.

**Why the second loop works:** when the pointers meet, the distance from the start to the cycle's entrance equals the distance from the meeting point to the entrance, give or take whole laps. Moving both one step at a time makes them meet exactly at the entrance.

## Find the repeating and missing number

**Problem.** The array should hold each number from `1` to `n` once, but one number appears twice and another is missing. Return `[repeating, missing]`.

**Example.** `[3, 1, 2, 5, 3]` gives `[3, 4]`.

### Brute force: count each number

```java
static int[] repeatAndMissing(int[] a) {
    int repeat = -1, missing = -1;
    for (int v = 1; v <= a.length; v++) {
        int count = 0;
        for (int x : a) if (x == v) count++;
        if (count == 2) repeat = v;
        if (count == 0) missing = v;
    }
    return new int[]{repeat, missing};
}
```

**Cost:** O(n²) time, O(1) space.

### Better: count array

```java
static int[] repeatAndMissing(int[] a) {
    int[] count = new int[a.length + 1];
    for (int x : a) count[x]++;
    int repeat = -1, missing = -1;
    for (int v = 1; v <= a.length; v++) {
        if (count[v] == 2) repeat = v;
        if (count[v] == 0) missing = v;
    }
    return new int[]{repeat, missing};
}
```

**Cost:** O(n) time, O(n) space.

### Optimal: two equations

Let `R` be the repeating number and `M` the missing one.

- Actual sum minus expected sum gives `R - M`.
- Actual sum of squares minus the expected one gives `R² - M²`, which is `(R - M)(R + M)`.

Dividing the second by the first gives `R + M`, and the two results give both numbers.

```java
static int[] repeatAndMissing(int[] a) {
    long diff = 0, squares = 0;
    for (int i = 0; i < a.length; i++) {
        long x = a[i], want = i + 1;
        diff += x - want;
        squares += x * x - want * want;
    }
    long total = squares / diff;
    int repeat = (int) ((diff + total) / 2);
    return new int[]{repeat, (int) (repeat - diff)};
}
```

**Cost:** O(n) time, O(1) space.

**Common mistake:** squaring an `int`. Anything above 46,340 overflows, so convert to `long` before multiplying.
