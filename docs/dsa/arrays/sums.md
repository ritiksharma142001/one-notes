---
title: Pair, triplet and quadruplet sums
sidebar_label: 2. Pair and triplet sums
sidebar_position: 2
description: 'Two Sum, Three Sum, Four Sum and their variations in Java, from brute force to two pointers.'
---

All five problems ask for a few numbers that add up to something. Two tools solve them:

- **Hash map:** remember what you have seen, then ask whether the number you still need is there. Use it when the original indexes matter.
- **Sort and two pointers:** with sorted values, a sum that is too small means move the left pointer right, and a sum that is too big means move the right pointer left. Use it when only the values matter.

Fixing one more number adds one more loop outside: Two Sum is O(n), Three Sum is O(n²) and Four Sum is O(n³).

## Two Sum

**Problem.** Return the indexes of two different elements that add up to `target`, or `[-1, -1]` if there are none.

**Example.** `[2, 7, 11, 15]` with target `9` gives `[0, 1]`.

### Brute force: try every pair

```java
static int[] twoSum(int[] a, int target) {
    for (int i = 0; i < a.length; i++)
        for (int j = i + 1; j < a.length; j++)
            if (a[i] + a[j] == target) return new int[]{i, j};
    return new int[]{-1, -1};
}
```

**Cost:** O(n²) time, O(1) space.

### Better: sort with indexes, then two pointers

Sort the indexes by their values so the original positions aren't lost.

```java
static int[] twoSum(int[] a, int target) {
    Integer[] idx = new Integer[a.length];
    for (int i = 0; i < a.length; i++) idx[i] = i;
    java.util.Arrays.sort(idx, (x, y) -> Integer.compare(a[x], a[y]));
    int l = 0, r = a.length - 1;
    while (l < r) {
        int sum = a[idx[l]] + a[idx[r]];
        if (sum == target) return new int[]{idx[l], idx[r]};
        if (sum < target) l++;
        else r--;
    }
    return new int[]{-1, -1};
}
```

**Cost:** O(n log n) time, O(n) space.

### Optimal: hash map of seen values

For each value `x`, the partner has to be `target - x`. If it was seen earlier, the pair is found.

```java
static int[] twoSum(int[] a, int target) {
    java.util.Map<Integer, Integer> seen = new java.util.HashMap<>();
    for (int i = 0; i < a.length; i++) {
        Integer j = seen.get(target - a[i]);
        if (j != null) return new int[]{j, i};
        seen.put(a[i], i);
    }
    return new int[]{-1, -1};
}
```

**Cost:** O(n) time on average, O(n) space.

**Common mistake:** storing the value before checking for its partner. With target `6`, a single `3` would then pair with itself.

## Two Sum Less Than K

**Problem.** Return the largest sum of two different elements that is strictly less than `k`, or `-1` if there is none. Values are positive.

**Example.** `[34, 23, 1, 24, 75, 33, 54, 8]` with `k = 60` gives `58`, from `34 + 24`.

### Brute force: try every pair

```java
static int twoSumLessThanK(int[] a, int k) {
    int best = -1;
    for (int i = 0; i < a.length; i++)
        for (int j = i + 1; j < a.length; j++)
            if (a[i] + a[j] < k) best = Math.max(best, a[i] + a[j]);
    return best;
}
```

**Cost:** O(n²) time, O(1) space.

### Optimal: sort and two pointers

If the sum is below `k`, it is the best possible for this left value, because every other right value is smaller. Record it and move left up. Otherwise the right value is too big.

```java
static int twoSumLessThanK(int[] a, int k) {
    int[] s = a.clone();
    java.util.Arrays.sort(s);
    int best = -1;
    int l = 0, r = s.length - 1;
    while (l < r) {
        int sum = s[l] + s[r];
        if (sum < k) {
            best = Math.max(best, sum);
            l++;
        } else {
            r--;
        }
    }
    return best;
}
```

**Cost:** O(n log n) time, O(n) space for the copy.

## 3 Sum

**Problem.** Return every different triplet of values that adds up to `0`. The same three values must appear only once in the answer.

**Example.** `[-1, 0, 1, 2, -1, -4]` gives `[-1, -1, 2]` and `[-1, 0, 1]`.

### Brute force: three loops and a set

Sort first, so equal triplets look identical and the set can drop the repeats.

```java
static java.util.List<java.util.List<Integer>> threeSum(int[] input) {
    int[] a = input.clone();
    java.util.Arrays.sort(a);
    java.util.Set<java.util.List<Integer>> out = new java.util.LinkedHashSet<>();
    for (int i = 0; i < a.length; i++)
        for (int j = i + 1; j < a.length; j++)
            for (int k = j + 1; k < a.length; k++)
                if ((long) a[i] + a[j] + a[k] == 0) out.add(java.util.List.of(a[i], a[j], a[k]));
    return new java.util.ArrayList<>(out);
}
```

**Cost:** O(n³) time, plus space for the set.

### Better: fix one, hash the rest

For a fixed first value, the other two form a Two Sum.

```java
static java.util.List<java.util.List<Integer>> threeSum(int[] input) {
    int[] a = input.clone();
    java.util.Arrays.sort(a);
    java.util.Set<java.util.List<Integer>> out = new java.util.LinkedHashSet<>();
    for (int i = 0; i < a.length; i++) {
        java.util.Set<Integer> seen = new java.util.HashSet<>();
        for (int k = i + 1; k < a.length; k++) {
            int need = -a[i] - a[k];
            if (seen.contains(need)) out.add(java.util.List.of(a[i], need, a[k]));
            seen.add(a[k]);
        }
    }
    return new java.util.ArrayList<>(out);
}
```

**Cost:** O(n²) time on average, O(n) space plus the set of answers.

### Optimal: sort, fix one, two pointers

Skipping equal neighbours removes repeats without a set.

```java
static java.util.List<java.util.List<Integer>> threeSum(int[] input) {
    int[] a = input.clone();
    java.util.Arrays.sort(a);
    java.util.List<java.util.List<Integer>> out = new java.util.ArrayList<>();
    for (int i = 0; i < a.length && a[i] <= 0; i++) {
        if (i > 0 && a[i] == a[i - 1]) continue;
        int l = i + 1, r = a.length - 1;
        while (l < r) {
            long sum = (long) a[i] + a[l] + a[r];
            if (sum < 0) {
                l++;
            } else if (sum > 0) {
                r--;
            } else {
                out.add(java.util.List.of(a[i], a[l], a[r]));
                l++;
                r--;
                while (l < r && a[l] == a[l - 1]) l++;
            }
        }
    }
    return out;
}
```

**Cost:** O(n²) time, O(n) space for the sorted copy.

The loop stops once `a[i]` is positive, because three positive numbers can't add up to `0`.

**Common mistake:** skipping when `a[i] == a[i + 1]`. That throws away valid answers such as `[-1, -1, 2]`. Compare with the previous value instead.

## 3Sum Smaller

**Problem.** Count the index triplets whose sum is strictly less than `target`.

**Example.** `[-2, 0, 1, 3]` with target `2` gives `2`: `(-2, 0, 1)` and `(-2, 0, 3)`.

### Brute force: three loops

```java
static int threeSumSmaller(int[] a, int target) {
    int count = 0;
    for (int i = 0; i < a.length; i++)
        for (int j = i + 1; j < a.length; j++)
            for (int k = j + 1; k < a.length; k++)
                if (a[i] + a[j] + a[k] < target) count++;
    return count;
}
```

**Cost:** O(n³) time, O(1) space.

### Optimal: count a whole range at once

After sorting, if `a[i] + a[l] + a[r]` is small enough, then swapping `r` for any index between `l` and `r` is small enough too. That adds `r - l` triplets in one step.

```java
static int threeSumSmaller(int[] input, int target) {
    int[] a = input.clone();
    java.util.Arrays.sort(a);
    int count = 0;
    for (int i = 0; i < a.length - 2; i++) {
        int l = i + 1, r = a.length - 1;
        while (l < r) {
            if (a[i] + a[l] + a[r] < target) {
                count += r - l;
                l++;
            } else {
                r--;
            }
        }
    }
    return count;
}
```

**Cost:** O(n²) time, O(n) space for the sorted copy.

**Why sorting is allowed:** only the number of triplets matters, and changing the order doesn't change which sets of three exist.

## 4 Sum

**Problem.** Return every different set of four values that adds up to `target`.

**Example.** `[1, 0, -1, 0, -2, 2]` with target `0` gives `[-2, -1, 1, 2]`, `[-2, 0, 0, 2]` and `[-1, 0, 0, 1]`.

### Brute force: four loops and a set

```java
static java.util.List<java.util.List<Integer>> fourSum(int[] input, int target) {
    int[] a = input.clone();
    java.util.Arrays.sort(a);
    int n = a.length;
    java.util.Set<java.util.List<Integer>> out = new java.util.LinkedHashSet<>();
    for (int i = 0; i < n; i++)
        for (int j = i + 1; j < n; j++)
            for (int k = j + 1; k < n; k++)
                for (int m = k + 1; m < n; m++)
                    if ((long) a[i] + a[j] + a[k] + a[m] == target)
                        out.add(java.util.List.of(a[i], a[j], a[k], a[m]));
    return new java.util.ArrayList<>(out);
}
```

**Cost:** O(n⁴) time, plus space for the set.

### Better: three loops and a hash set

Fix two values. While scanning for the third, look up whether the fourth was already seen.

```java
static java.util.List<java.util.List<Integer>> fourSum(int[] input, int target) {
    int[] a = input.clone();
    java.util.Arrays.sort(a);
    int n = a.length;
    java.util.Set<java.util.List<Integer>> out = new java.util.LinkedHashSet<>();
    for (int i = 0; i < n; i++)
        for (int j = i + 1; j < n; j++) {
            java.util.Set<Long> seen = new java.util.HashSet<>();
            for (int m = j + 1; m < n; m++) {
                long need = (long) target - a[i] - a[j] - a[m];
                if (seen.contains(need)) out.add(java.util.List.of(a[i], a[j], (int) need, a[m]));
                seen.add((long) a[m]);
            }
        }
    return new java.util.ArrayList<>(out);
}
```

**Cost:** O(n³) time on average, O(n) space plus the set of answers.

### Optimal: fix two, two pointers for the rest

The time is the same as the version above, but it needs no hash set and skips repeats directly.

```java
static java.util.List<java.util.List<Integer>> fourSum(int[] input, int target) {
    int[] a = input.clone();
    java.util.Arrays.sort(a);
    int n = a.length;
    java.util.List<java.util.List<Integer>> out = new java.util.ArrayList<>();
    for (int i = 0; i < n; i++) {
        if (i > 0 && a[i] == a[i - 1]) continue;
        for (int j = i + 1; j < n; j++) {
            if (j > i + 1 && a[j] == a[j - 1]) continue;
            int l = j + 1, r = n - 1;
            while (l < r) {
                long sum = (long) a[i] + a[j] + a[l] + a[r];
                if (sum < target) {
                    l++;
                } else if (sum > target) {
                    r--;
                } else {
                    out.add(java.util.List.of(a[i], a[j], a[l], a[r]));
                    l++;
                    r--;
                    while (l < r && a[l] == a[l - 1]) l++;
                }
            }
        }
    }
    return out;
}
```

**Cost:** O(n³) time, O(n) space for the sorted copy.

**Common mistakes**

- Adding four `int` values without `long`. Four values near one billion overflow and can match the target by accident.
- Writing `j > 0` instead of `j > i + 1`. That skips a valid second value equal to the first, such as `[2, 2, 2, 2]`.
