---
title: Sliding window on arrays
sidebar_label: 4. Sliding window
sidebar_position: 4
description: 'Fourteen sliding window problems in Java: fixed windows, longest valid windows and counting subarrays.'
---

A window is a continuous stretch of the array from `l` to `r`. Instead of recomputing each stretch, add the element that enters and remove the one that leaves.

| Type | How it moves | Examples here |
|---|---|---|
| Fixed size | Add one on the right, drop one on the left | Diet plan, cards, distinct counts |
| Longest valid | Grow on the right; shrink from the left while the window breaks the rule | Ones with K flips, fruit baskets |
| Count subarrays | For each `r`, count how many left ends work | Nice subarrays, K different integers |

A shrinking window only works if removing elements can never break a valid window.

The code on this page assumes `import java.util.*;`.

## Max consecutive ones with K flips

**Problem.** The array holds `0` and `1`. You may turn up to `k` zeros into ones. Return the longest run of ones you can get. (takeUforward: Max Consecutive Ones III)

**Example.** `[1, 1, 0, 0, 1, 1, 1, 0, 1]` with `k = 1` gives `5`, by flipping the last zero.

### Brute force: grow from every start

```java
static int longestOnes(int[] a, int k) {
    int best = 0;
    for (int i = 0; i < a.length; i++) {
        int zeros = 0;
        for (int j = i; j < a.length; j++) {
            if (a[j] == 0) zeros++;
            if (zeros > k) break;
            best = Math.max(best, j - i + 1);
        }
    }
    return best;
}
```

**Cost:** O(n²) time, O(1) space.

### Optimal: at most K zeros in the window

Flipping zeros is the same as finding the longest window with at most `k` zeros.

```java
static int longestOnes(int[] a, int k) {
    int l = 0, zeros = 0, best = 0;
    for (int r = 0; r < a.length; r++) {
        if (a[r] == 0) zeros++;
        while (zeros > k) if (a[l++] == 0) zeros--;
        best = Math.max(best, r - l + 1);
    }
    return best;
}
```

**Cost:** O(n) time, O(1) space. The inner loop doesn't make it O(n²), because `l` moves forward at most `n` times in total.

## Max consecutive ones with one flip

**Problem.** The same, with exactly one flip allowed. The follow-up: the numbers arrive one at a time and can't be stored. (takeUforward: Max Consecutive Ones II)

**Example.** `[1, 0, 1, 1, 0]` gives `4`.

### Better: the window above with k = 1

```java
static int maxOnesOneFlip(int[] a) {
    int l = 0, zeros = 0, best = 0;
    for (int r = 0; r < a.length; r++) {
        if (a[r] == 0) zeros++;
        while (zeros > 1) if (a[l++] == 0) zeros--;
        best = Math.max(best, r - l + 1);
    }
    return best;
}
```

**Cost:** O(n) time, O(1) space, but it reads old elements again when `l` moves.

### Optimal: remember two run lengths

`plain` is the current run with no flip and `flipped` is the current run with one flip used. A zero ends the plain run, and flipping that zero extends it by one.

```java
static int maxOnesOneFlip(int[] a) {
    int plain = 0, flipped = 0, best = 0;
    for (int x : a) {
        if (x == 1) {
            plain++;
            flipped++;
        } else {
            flipped = plain + 1;
            plain = 0;
        }
        best = Math.max(best, flipped);
    }
    return best;
}
```

**Cost:** O(n) time, O(1) space, and each number is read only once.

## Fruit into baskets

**Problem.** `a[i]` is the type of fruit on tree `i`. You have two baskets, each for one type, and pick one fruit from every tree in a continuous stretch. Return the most fruit you can pick.

**Example.** `[1, 2, 3, 2, 2]` gives `4`, from `[2, 3, 2, 2]`.

### Brute force: grow from every start

```java
static int totalFruit(int[] a) {
    int best = 0;
    for (int i = 0; i < a.length; i++) {
        Set<Integer> types = new HashSet<>();
        for (int j = i; j < a.length; j++) {
            types.add(a[j]);
            if (types.size() > 2) break;
            best = Math.max(best, j - i + 1);
        }
    }
    return best;
}
```

**Cost:** O(n²) time, O(1) space.

### Optimal: longest window with two types

```java
static int totalFruit(int[] a) {
    Map<Integer, Integer> count = new HashMap<>();
    int l = 0, best = 0;
    for (int r = 0; r < a.length; r++) {
        count.merge(a[r], 1, Integer::sum);
        while (count.size() > 2) {
            if (count.merge(a[l], -1, Integer::sum) == 0) count.remove(a[l]);
            l++;
        }
        best = Math.max(best, r - l + 1);
    }
    return best;
}
```

**Cost:** O(n) time on average, O(1) space, since the map holds three types at most.

**Common mistake:** leaving a type in the map with a count of `0`. `count.size()` is then too big.

## Longest semi-repeating subarray

**Problem.** Return the length of the longest subarray in which at most `k` different values appear more than once.

**Example.** `[1, 2, 3, 1, 2, 3, 4]` with `k = 2` gives `6`, from `[2, 3, 1, 2, 3, 4]`.

### Brute force: grow from every start

```java
static int longestSemiRepeating(int[] a, int k) {
    int best = 0;
    for (int i = 0; i < a.length; i++) {
        Map<Integer, Integer> count = new HashMap<>();
        int repeating = 0;
        for (int j = i; j < a.length; j++) {
            if (count.merge(a[j], 1, Integer::sum) == 2) repeating++;
            if (repeating > k) break;
            best = Math.max(best, j - i + 1);
        }
    }
    return best;
}
```

**Cost:** O(n²) time, O(n) space.

### Optimal: track how many values repeat

A value starts repeating when its count goes from 1 to 2, and stops when it goes from 2 to 1.

```java
static int longestSemiRepeating(int[] a, int k) {
    Map<Integer, Integer> count = new HashMap<>();
    int l = 0, repeating = 0, best = 0;
    for (int r = 0; r < a.length; r++) {
        if (count.merge(a[r], 1, Integer::sum) == 2) repeating++;
        while (repeating > k) if (count.merge(a[l++], -1, Integer::sum) == 1) repeating--;
        best = Math.max(best, r - l + 1);
    }
    return best;
}
```

**Cost:** O(n) time on average, O(n) space.

## Binary subarrays with sum

**Problem.** The array holds `0` and `1`. Count the subarrays that add up to `goal`.

**Example.** `[1, 0, 1, 0, 1]` with `goal = 2` gives `4`.

### Brute force: every subarray

```java
static int countWithSum(int[] a, int goal) {
    int count = 0;
    for (int i = 0; i < a.length; i++) {
        int sum = 0;
        for (int j = i; j < a.length; j++) {
            sum += a[j];
            if (sum == goal) count++;
        }
    }
    return count;
}
```

**Cost:** O(n²) time, O(1) space.

### Better: count earlier prefix sums

A subarray ending here has sum `goal` when an earlier prefix sum equals `prefix - goal`.

```java
static int countWithSum(int[] a, int goal) {
    Map<Integer, Integer> seen = new HashMap<>();
    seen.put(0, 1);
    int prefix = 0, count = 0;
    for (int x : a) {
        prefix += x;
        count += seen.getOrDefault(prefix - goal, 0);
        seen.merge(prefix, 1, Integer::sum);
    }
    return count;
}
```

**Cost:** O(n) time on average, O(n) space. This version also works with negative numbers.

### Optimal: at most goal, minus at most goal − 1

A window can't count "exactly" directly, because zeros at the left end give several valid starts. It can count "at most": for each `r`, every start from `l` to `r` works, which is `r - l + 1` subarrays. The difference of two such counts is the exact count.

```java
static int countWithSum(int[] a, int goal) {
    return atMost(a, goal) - atMost(a, goal - 1);
}

static int atMost(int[] a, int goal) {
    if (goal < 0) return 0;
    int l = 0, sum = 0, count = 0;
    for (int r = 0; r < a.length; r++) {
        sum += a[r];
        while (sum > goal) sum -= a[l++];
        count += r - l + 1;
    }
    return count;
}
```

**Cost:** O(n) time, O(1) space.

**Common mistake:** leaving out the `goal < 0` check. With `goal = 0`, the window for `-1` would shrink past its own end.

## Count number of nice subarrays

**Problem.** Count the subarrays that contain exactly `k` odd numbers.

**Example.** `[1, 1, 2, 1, 1]` with `k = 3` gives `2`.

### Brute force: every subarray

```java
static int niceSubarrays(int[] a, int k) {
    int count = 0;
    for (int i = 0; i < a.length; i++) {
        int odd = 0;
        for (int j = i; j < a.length; j++) {
            odd += a[j] & 1;
            if (odd == k) count++;
        }
    }
    return count;
}
```

**Cost:** O(n²) time, O(1) space.

### Optimal: treat odd as 1 and even as 0

It is now the previous problem, so the same "at most" difference works.

```java
static int niceSubarrays(int[] a, int k) {
    return atMost(a, k) - atMost(a, k - 1);
}

static int atMost(int[] a, int k) {
    if (k < 0) return 0;
    int l = 0, odd = 0, count = 0;
    for (int r = 0; r < a.length; r++) {
        odd += a[r] & 1;
        while (odd > k) odd -= a[l++] & 1;
        count += r - l + 1;
    }
    return count;
}
```

**Cost:** O(n) time, O(1) space.

## Subarrays with K different integers

**Problem.** Count the subarrays that contain exactly `k` different values.

**Example.** `[1, 2, 1, 2, 3]` with `k = 2` gives `7`.

### Brute force: every subarray

```java
static int kDistinct(int[] a, int k) {
    int count = 0;
    for (int i = 0; i < a.length; i++) {
        Set<Integer> seen = new HashSet<>();
        for (int j = i; j < a.length; j++) {
            seen.add(a[j]);
            if (seen.size() == k) count++;
            if (seen.size() > k) break;
        }
    }
    return count;
}
```

**Cost:** O(n²) time, O(n) space.

### Optimal: at most K, minus at most K − 1

```java
static int kDistinct(int[] a, int k) {
    return atMost(a, k) - atMost(a, k - 1);
}

static int atMost(int[] a, int k) {
    Map<Integer, Integer> count = new HashMap<>();
    int l = 0, total = 0;
    for (int r = 0; r < a.length; r++) {
        count.merge(a[r], 1, Integer::sum);
        while (count.size() > k) {
            if (count.merge(a[l], -1, Integer::sum) == 0) count.remove(a[l]);
            l++;
        }
        total += r - l + 1;
    }
    return total;
}
```

**Cost:** O(n) time on average, O(n) space.

## Distinct numbers in each subarray

**Problem.** For every window of size `k`, return how many different values it has.

**Example.** `[1, 2, 3, 2, 2, 1, 3]` with `k = 3` gives `[3, 2, 2, 2, 3]`.

### Brute force: a new set per window

```java
static int[] distinctInWindows(int[] a, int k) {
    int[] out = new int[a.length - k + 1];
    for (int i = 0; i < out.length; i++) {
        Set<Integer> seen = new HashSet<>();
        for (int j = i; j < i + k; j++) seen.add(a[j]);
        out[i] = seen.size();
    }
    return out;
}
```

**Cost:** O(n × k) time, O(k) space.

### Optimal: keep counts as the window slides

```java
static int[] distinctInWindows(int[] a, int k) {
    int[] out = new int[a.length - k + 1];
    Map<Integer, Integer> count = new HashMap<>();
    for (int r = 0; r < a.length; r++) {
        count.merge(a[r], 1, Integer::sum);
        if (r >= k && count.merge(a[r - k], -1, Integer::sum) == 0) count.remove(a[r - k]);
        if (r >= k - 1) out[r - k + 1] = count.size();
    }
    return out;
}
```

**Cost:** O(n) time on average, O(k) space.

## Unique flavors after sharing K candies

**Problem.** You must give away `k` candies in a row and keep the rest. Return the most different flavors you can keep.

**Example.** `[1, 2, 2, 3, 4, 3]` with `k = 3` gives `3`, by giving away `[2, 2, 3]`.

### Brute force: try each block

```java
static int shareCandies(int[] a, int k) {
    int best = 0;
    for (int i = 0; i + k <= a.length; i++) {
        Set<Integer> kept = new HashSet<>();
        for (int j = 0; j < a.length; j++) if (j < i || j >= i + k) kept.add(a[j]);
        best = Math.max(best, kept.size());
    }
    return best;
}
```

**Cost:** O(n²) time, O(n) space.

### Optimal: count what is outside the window

Start with every candy kept. As the window slides, one candy leaves your pile and one comes back.

```java
static int shareCandies(int[] a, int k) {
    Map<Integer, Integer> kept = new HashMap<>();
    for (int x : a) kept.merge(x, 1, Integer::sum);
    int best = k == 0 ? kept.size() : 0;
    for (int r = 0; r < a.length; r++) {
        if (kept.merge(a[r], -1, Integer::sum) == 0) kept.remove(a[r]);
        if (r >= k) kept.merge(a[r - k], 1, Integer::sum);
        if (r >= k - 1) best = Math.max(best, kept.size());
    }
    return best;
}
```

**Cost:** O(n) time on average, O(n) space.

## Maximum points from cards

**Problem.** Take exactly `k` cards, each time from the left end or the right end of the row. Return the highest total.

**Example.** `[1, 2, 3, 4, 5, 6, 1]` with `k = 3` gives `12`, from `1 + 6 + 5`.

### Brute force: try each split

Taking `i` cards from the left means taking `k - i` from the right.

```java
static int maxPoints(int[] a, int k) {
    int best = Integer.MIN_VALUE;
    for (int left = 0; left <= k; left++) {
        int sum = 0;
        for (int i = 0; i < left; i++) sum += a[i];
        for (int i = 0; i < k - left; i++) sum += a[a.length - 1 - i];
        best = Math.max(best, sum);
    }
    return best;
}
```

**Cost:** O(k²) time, O(1) space.

### Optimal: trade one left card for one right card

```java
static int maxPoints(int[] a, int k) {
    int sum = 0;
    for (int i = 0; i < k; i++) sum += a[i];
    int best = sum;
    for (int i = 1; i <= k; i++) {
        sum += a[a.length - i] - a[k - i];
        best = Math.max(best, sum);
    }
    return best;
}
```

**Cost:** O(k) time, O(1) space.

**Common mistake:** always taking the bigger end card. A small card can hide a big one behind it, as in `[1, 100, 2, 3]` with `k = 2`.

## Diet plan performance

**Problem.** `a[i]` is the calories eaten on day `i`. For each run of `k` days, lose a point if the total is below `lower` and gain one if it is above `upper`. Return the final points.

**Example.** `[6, 5, 0, 0]` with `k = 2`, `lower = 1`, `upper = 5` gives `0`: totals are 11, 5 and 0.

### Brute force: add up each window

```java
static int dietPoints(int[] a, int k, int lower, int upper) {
    int points = 0;
    for (int i = 0; i + k <= a.length; i++) {
        int sum = 0;
        for (int j = i; j < i + k; j++) sum += a[j];
        if (sum < lower) points--;
        else if (sum > upper) points++;
    }
    return points;
}
```

**Cost:** O(n × k) time, O(1) space.

### Optimal: slide the sum

```java
static int dietPoints(int[] a, int k, int lower, int upper) {
    int points = 0, sum = 0;
    for (int r = 0; r < a.length; r++) {
        sum += a[r];
        if (r >= k) sum -= a[r - k];
        if (r >= k - 1) {
            if (sum < lower) points--;
            else if (sum > upper) points++;
        }
    }
    return points;
}
```

**Cost:** O(n) time, O(1) space.

## Maximum odd numbers in a K-size window

**Problem.** Return the most odd numbers found in any window of size `k`. (takeUforward: Max Odd Numbers in K Window)

**Example.** `[1, 2, 3, 5, 4]` with `k = 3` gives `2`.

### Brute force: count in each window

```java
static int maxOdd(int[] a, int k) {
    int best = 0;
    for (int i = 0; i + k <= a.length; i++) {
        int odd = 0;
        for (int j = i; j < i + k; j++) odd += a[j] & 1;
        best = Math.max(best, odd);
    }
    return best;
}
```

**Cost:** O(n × k) time, O(1) space.

### Optimal: slide the count

```java
static int maxOdd(int[] a, int k) {
    int odd = 0, best = 0;
    for (int r = 0; r < a.length; r++) {
        odd += a[r] & 1;
        if (r >= k) odd -= a[r - k] & 1;
        if (r >= k - 1) best = Math.max(best, odd);
    }
    return best;
}
```

**Cost:** O(n) time, O(1) space.

## Minimum swaps to group all 1s together

**Problem.** The array holds `0` and `1`. Any two positions can be swapped. Return the fewest swaps that put all the ones next to each other.

**Example.** `[1, 0, 1, 0, 1]` gives `1`.

### Brute force: check each block

If there are `k` ones, they end up in some block of size `k`. Each zero in that block costs one swap.

```java
static int minSwaps(int[] a) {
    int k = 0;
    for (int x : a) k += x;
    int best = k;
    for (int i = 0; i + k <= a.length; i++) {
        int zeros = 0;
        for (int j = i; j < i + k; j++) if (a[j] == 0) zeros++;
        best = Math.min(best, zeros);
    }
    return best;
}
```

**Cost:** O(n × k) time, O(1) space.

### Optimal: the window with the most ones

```java
static int minSwaps(int[] a) {
    int k = 0;
    for (int x : a) k += x;
    int ones = 0, most = 0;
    for (int r = 0; r < a.length; r++) {
        ones += a[r];
        if (r >= k) ones -= a[r - k];
        most = Math.max(most, ones);
    }
    return k - most;
}
```

**Cost:** O(n) time, O(1) space.

## Number of subarrays with OR less than K

**Problem.** Count the subarrays whose bitwise OR is strictly less than `k`. Values are not negative.

**Example.** `[1, 2, 4]` with `k = 4` gives `3`: `[1]`, `[2]` and `[1, 2]`.

### Brute force: every subarray

OR never goes down as a subarray grows, so stop at the first one that is too big.

```java
static long countOrLess(int[] a, int k) {
    long count = 0;
    for (int i = 0; i < a.length; i++) {
        int or = 0;
        for (int j = i; j < a.length; j++) {
            or |= a[j];
            if (or >= k) break;
            count++;
        }
    }
    return count;
}
```

**Cost:** O(n²) time, O(1) space.

### Optimal: a window with bit counts

OR can't be undone when an element leaves, because another element may share the bit. Count how many elements have each bit, and drop a bit only when its count reaches zero.

```java
static long countOrLess(int[] a, int k) {
    int[] bits = new int[31];
    int l = 0, or = 0;
    long count = 0;
    for (int r = 0; r < a.length; r++) {
        for (int b = 0; b < 31; b++) if ((a[r] >> b & 1) == 1 && bits[b]++ == 0) or |= 1 << b;
        while (l <= r && or >= k) {
            for (int b = 0; b < 31; b++) if ((a[l] >> b & 1) == 1 && --bits[b] == 0) or &= ~(1 << b);
            l++;
        }
        count += r - l + 1;
    }
    return count;
}
```

**Cost:** O(31 × n) time, O(1) space.
