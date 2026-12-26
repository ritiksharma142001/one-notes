---
title: Sorting algorithms
sidebar_label: 1. Sorting algorithms
sidebar_position: 1
description: 'Selection, bubble, insertion, merge and quick sort in Java, with recursive versions and costs.'
---

**The problem is the same throughout:** put an `int` array in rising order. `[5, 1, 4, 2]` becomes `[1, 2, 4, 5]`.

| Algorithm | Best | Average | Worst | Extra space | Stable |
|---|---|---|---|---|---|
| Selection | O(n²) | O(n²) | O(n²) | O(1) | No |
| Bubble | O(n) | O(n²) | O(n²) | O(1) | Yes |
| Insertion | O(n) | O(n²) | O(n²) | O(1) | Yes |
| Merge | O(n log n) | O(n log n) | O(n log n) | O(n) | Yes |
| Quick | O(n log n) | O(n log n) | O(n²) | O(log n) | No |

**Stable** means equal elements keep their original order. It matters when you sort records by one field after another.

In real code, use `Arrays.sort`. It uses a tuned quicksort for primitives and a stable merge sort for objects.

## Selection sort

**Idea.** Find the smallest remaining value and swap it into the next position.

```java
static void selectionSort(int[] a) {
    for (int i = 0; i < a.length; i++) {
        int min = i;
        for (int j = i + 1; j < a.length; j++) if (a[j] < a[min]) min = j;
        int t = a[i];
        a[i] = a[min];
        a[min] = t;
    }
}
```

It always makes about `n² / 2` comparisons, even on a sorted array, but never more than `n` swaps. That helps when writing is expensive.

## Bubble sort

**Idea.** Swap neighbours that are out of order. After each pass, the largest remaining value has moved to the end.

```java
static void bubbleSort(int[] a) {
    boolean swapped = true;
    for (int end = a.length - 1; end > 0 && swapped; end--) {
        swapped = false;
        for (int i = 0; i < end; i++)
            if (a[i] > a[i + 1]) {
                int t = a[i];
                a[i] = a[i + 1];
                a[i + 1] = t;
                swapped = true;
            }
    }
}
```

A pass with no swaps means the array is sorted, so a sorted array takes a single pass.

## Recursive bubble sort

**Idea.** One pass puts the largest value at the end. Then sort the first `n - 1` values in the same way.

```java
static void bubbleSort(int[] a) {
    bubble(a, a.length);
}

static void bubble(int[] a, int n) {
    if (n < 2) return;
    boolean swapped = false;
    for (int i = 0; i + 1 < n; i++)
        if (a[i] > a[i + 1]) {
            int t = a[i];
            a[i] = a[i + 1];
            a[i + 1] = t;
            swapped = true;
        }
    if (swapped) bubble(a, n - 1);
}
```

It takes O(n) stack space and gains nothing over the loop. It is only an exercise in recursion.

## Insertion sort

**Idea.** Keep the left part sorted. Take the next value, shift the larger ones right, and drop it into the gap, as you would sort playing cards in your hand.

```java
static void insertionSort(int[] a) {
    for (int i = 1; i < a.length; i++) {
        int value = a[i], j = i - 1;
        while (j >= 0 && a[j] > value) a[j + 1] = a[j--];
        a[j + 1] = value;
    }
}
```

It is fast on small or nearly sorted arrays, so library sorts switch to it for short stretches.

**Common mistake:** writing `a[j] >= value`. The result is still sorted, but the sort is no longer stable.

## Recursive insertion sort

**Idea.** Sort the first `n - 1` values, then insert the last one.

```java
static void insertionSort(int[] a) {
    insert(a, a.length);
}

static void insert(int[] a, int n) {
    if (n < 2) return;
    insert(a, n - 1);
    int value = a[n - 1], j = n - 2;
    while (j >= 0 && a[j] > value) a[j + 1] = a[j--];
    a[j + 1] = value;
}
```

It goes `n` calls deep, so a large array can cause a `StackOverflowError`.

## Merge sort

**Idea.** Split in half, sort each half, then merge the two sorted halves by always taking the smaller front value.

```java
static void mergeSort(int[] a) {
    split(a, new int[a.length], 0, a.length);
}

static void split(int[] a, int[] tmp, int l, int r) {
    if (r - l < 2) return;
    int mid = (l + r) >>> 1;
    split(a, tmp, l, mid);
    split(a, tmp, mid, r);
    for (int i = l, j = mid, k = l; k < r; k++)
        tmp[k] = j == r || i < mid && a[i] <= a[j] ? a[i++] : a[j++];
    System.arraycopy(tmp, l, a, l, r - l);
}
```

**Why O(n log n):** there are about `log n` levels of halving, and each level merges all `n` values once.

One shared `tmp` array avoids creating a new one in every call. The `<=` keeps it stable.

## Quick sort

**Idea.** Pick a pivot, move smaller values to its left and larger ones to its right, then sort both sides.

```java
static void quickSort(int[] a) {
    sort(a, 0, a.length - 1);
}

static void sort(int[] a, int lo, int hi) {
    while (lo < hi) {
        int pivot = a[java.util.concurrent.ThreadLocalRandom.current().nextInt(lo, hi + 1)];
        int l = lo, r = hi;
        while (l <= r) {
            while (a[l] < pivot) l++;
            while (a[r] > pivot) r--;
            if (l <= r) {
                int t = a[l];
                a[l++] = a[r];
                a[r--] = t;
            }
        }
        if (r - lo < hi - l) {
            sort(a, lo, r);
            lo = l;
        } else {
            sort(a, l, hi);
            hi = r;
        }
    }
}
```

Three details matter:

- **A random pivot.** Always taking the first value makes a sorted array the worst case, O(n²).
- **Stopping at values equal to the pivot.** Skipping over them makes an array of equal values O(n²).
- **Recursing into the smaller side only.** The loop handles the larger side, so the stack never goes deeper than O(log n).
