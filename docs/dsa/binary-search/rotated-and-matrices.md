---
title: Rotated arrays, peaks, matrices and two arrays
sidebar_label: 2. Rotated, peaks and matrices
sidebar_position: 2
description: 'Binary search beyond plain sorted arrays in Java: rotations, peaks, matrices and medians.'
---

The data here isn't one sorted list, but one check still rules out part of it. For each problem, the key question is: **what can I be sure of after looking at the middle?**

The code on this page assumes `import java.util.*;`.

## Search in a rotated sorted array

**Problem.** A sorted array of different values was cut in two and the parts were swapped. Return the index of `target`, or `-1`.

**Example.** `[4, 5, 6, 7, 0, 1, 2]` with `0` gives `4`.

### Brute force: scan

```java
static int search(int[] a, int target) {
    for (int i = 0; i < a.length; i++) if (a[i] == target) return i;
    return -1;
}
```

**Cost:** O(n) time.

### Optimal: one half is always sorted

Compare the middle with the left end to learn which half is sorted. A sorted half shows from its two ends whether the target is inside.

```java
static int search(int[] a, int target) {
    int l = 0, r = a.length - 1;
    while (l <= r) {
        int mid = (l + r) >>> 1;
        if (a[mid] == target) return mid;
        if (a[l] <= a[mid]) {
            if (a[l] <= target && target < a[mid]) r = mid - 1;
            else l = mid + 1;
        } else {
            if (a[mid] < target && target <= a[r]) l = mid + 1;
            else r = mid - 1;
        }
    }
    return -1;
}
```

**Cost:** O(log n) time, O(1) space.

**Common mistake:** writing `a[l] < a[mid]`. When two elements are left, `l` and `mid` are the same index.

## Search in a rotated array with repeats

**Problem.** The same with repeated values allowed. Return whether `target` is present.

**Example.** `[2, 5, 6, 0, 0, 1, 2]` with `0` gives `true`.

### Optimal: shrink when the ends say nothing

In `[1, 0, 1, 1, 1]`, the left, middle and right values are all `1`, so either half could be the sorted one. Drop one element from each end and try again.

```java
static boolean contains(int[] a, int target) {
    int l = 0, r = a.length - 1;
    while (l <= r) {
        int mid = (l + r) >>> 1;
        if (a[mid] == target) return true;
        if (a[l] == a[mid] && a[mid] == a[r]) {
            l++;
            r--;
        } else if (a[l] <= a[mid]) {
            if (a[l] <= target && target < a[mid]) r = mid - 1;
            else l = mid + 1;
        } else {
            if (a[mid] < target && target <= a[r]) l = mid + 1;
            else r = mid - 1;
        }
    }
    return false;
}
```

**Cost:** O(log n) time usually, O(n) when nearly all values are equal. No method can avoid that worst case.

## Minimum in a rotated sorted array

**Problem.** Return the smallest value. All values are different.

**Example.** `[4, 5, 6, 7, 0, 1, 2]` gives `0`.

### Optimal: compare with the right end

If the middle is larger than the right end, the drop is to its right. Otherwise the minimum is the middle or something to its left.

```java
static int findMin(int[] a) {
    int l = 0, r = a.length - 1;
    while (l < r) {
        int mid = (l + r) >>> 1;
        if (a[mid] > a[r]) l = mid + 1;
        else r = mid;
    }
    return a[l];
}
```

**Cost:** O(log n) time, O(1) space.

**Common mistake:** comparing with the left end. An array that isn't rotated then gives the wrong direction.

## How many times the array is rotated

**Problem.** A sorted array of different values was rotated right some number of times. Return that number.

**Example.** `[3, 4, 5, 1, 2]` gives `3`.

### Optimal: the index of the minimum

Each right rotation moves the smallest value one place to the right, so its index is the answer.

```java
static int rotations(int[] a) {
    int l = 0, r = a.length - 1;
    while (l < r) {
        int mid = (l + r) >>> 1;
        if (a[mid] > a[r]) l = mid + 1;
        else r = mid;
    }
    return l;
}
```

**Cost:** O(log n) time, O(1) space.

## Find a peak element

**Problem.** A peak is larger than its neighbours, and outside the array counts as minus infinity. Neighbours are never equal. Return the index of any peak.

**Example.** `[1, 2, 1, 3, 5, 6, 4]` can give `1` or `5`.

### Brute force: check the first drop

```java
static int peak(int[] a) {
    for (int i = 0; i + 1 < a.length; i++) if (a[i] > a[i + 1]) return i;
    return a.length - 1;
}
```

**Cost:** O(n) time.

### Optimal: walk uphill

If the next value is larger, there must be a peak on the right: either the values stop rising somewhere, or the last element is the peak.

```java
static int peak(int[] a) {
    int l = 0, r = a.length - 1;
    while (l < r) {
        int mid = (l + r) >>> 1;
        if (a[mid] < a[mid + 1]) l = mid + 1;
        else r = mid;
    }
    return l;
}
```

**Cost:** O(log n) time, O(1) space.

## Find a peak in a matrix

**Problem.** Neighbouring cells are never equal. Return any cell that is larger than its neighbours above, below, left and right.

**Example.** `[[1, 4], [3, 2]]` can give `[0, 1]` or `[1, 0]`.

### Brute force: the largest cell

The largest value in the whole matrix is always a peak.

```java
static int[] peakCell(int[][] m) {
    int[] best = {0, 0};
    for (int r = 0; r < m.length; r++)
        for (int c = 0; c < m[0].length; c++) if (m[r][c] > m[best[0]][best[1]]) best = new int[]{r, c};
    return best;
}
```

**Cost:** O(rows × cols) time.

### Optimal: binary search the columns

Take the largest value in the middle column. If the cell to its right is larger, a peak lies on the right side, because walking uphill from there can never cross back over this column's maximum.

```java
static int[] peakCell(int[][] m) {
    int l = 0, r = m[0].length - 1;
    while (true) {
        int mid = (l + r) >>> 1, top = 0;
        for (int i = 1; i < m.length; i++) if (m[i][mid] > m[top][mid]) top = i;
        if (mid > 0 && m[top][mid - 1] > m[top][mid]) r = mid - 1;
        else if (mid + 1 < m[0].length && m[top][mid + 1] > m[top][mid]) l = mid + 1;
        else return new int[]{top, mid};
    }
}
```

**Cost:** O(rows × log cols) time, O(1) space.

## Search in a 2D matrix

**Problem.** Each row is sorted, and each row starts above the last value of the row before. Is `target` in the matrix?

**Example.** `[[1, 3, 5, 7], [10, 11, 16, 20]]` with `11` gives `true`.

### Brute force: check every cell

```java
static boolean searchMatrix(int[][] m, int target) {
    for (int[] row : m) for (int x : row) if (x == target) return true;
    return false;
}
```

**Cost:** O(rows × cols) time.

### Optimal: treat it as one long array

Position `i` in the long array is row `i / cols`, column `i % cols`.

```java
static boolean searchMatrix(int[][] m, int target) {
    int cols = m[0].length, l = 0, r = m.length * cols - 1;
    while (l <= r) {
        int mid = (l + r) >>> 1, x = m[mid / cols][mid % cols];
        if (x == target) return true;
        if (x < target) l = mid + 1;
        else r = mid - 1;
    }
    return false;
}
```

**Cost:** O(log(rows × cols)) time, O(1) space.

## Search in a 2D matrix II

**Problem.** Every row and every column is sorted, but a row may start below the end of the row before.

**Example.** `[[1, 4, 7], [2, 5, 8], [3, 6, 9]]` with `6` gives `true`.

### Better: binary search each row

```java
static boolean searchSorted(int[][] m, int target) {
    for (int[] row : m) if (Arrays.binarySearch(row, target) >= 0) return true;
    return false;
}
```

**Cost:** O(rows × log cols) time.

### Optimal: start at the top right corner

There, going left makes values smaller and going down makes them larger. Each step rules out a whole row or column.

```java
static boolean searchSorted(int[][] m, int target) {
    int r = 0, c = m[0].length - 1;
    while (r < m.length && c >= 0) {
        if (m[r][c] == target) return true;
        if (m[r][c] > target) c--;
        else r++;
    }
    return false;
}
```

**Cost:** O(rows + cols) time, O(1) space. The top left corner doesn't work, because both directions make values larger.

## Row with the most ones

**Problem.** Every row holds zeros, then ones. Return the index of the row with the most ones, the first one on a tie, or `-1` if there are no ones.

**Example.** `[[0, 0, 1], [0, 1, 1], [0, 1, 1]]` gives `1`.

### Better: find each row's first one

```java
static int mostOnes(int[][] m) {
    int best = 0, answer = -1;
    for (int i = 0; i < m.length; i++) {
        int l = 0, r = m[i].length;
        while (l < r) {
            int mid = (l + r) >>> 1;
            if (m[i][mid] == 1) r = mid;
            else l = mid + 1;
        }
        if (m[i].length - l > best) {
            best = m[i].length - l;
            answer = i;
        }
    }
    return answer;
}
```

**Cost:** O(rows × log cols) time.

### Optimal: move left only when a row does better

```java
static int mostOnes(int[][] m) {
    int c = m[0].length - 1, answer = -1;
    for (int r = 0; r < m.length; r++)
        while (c >= 0 && m[r][c] == 1) {
            c--;
            answer = r;
        }
    return answer;
}
```

**Cost:** O(rows + cols) time, O(1) space.

## Median of a row-wise sorted matrix

**Problem.** Every row is sorted and the number of cells is odd. Return the median of all the values. (takeUforward lists this twice: Matrix Median and Median of a Row Wise Sorted Matrix)

**Example.** `[[1, 4, 9], [2, 5, 6], [3, 7, 8]]` gives `5`.

### Brute force: sort everything

```java
static int median(int[][] m) {
    int cols = m[0].length;
    int[] all = new int[m.length * cols];
    for (int i = 0; i < all.length; i++) all[i] = m[i / cols][i % cols];
    Arrays.sort(all);
    return all[all.length / 2];
}
```

**Cost:** O(N log N) time and O(N) space, for `N` cells.

### Optimal: search on the value

The median is the smallest value with more than half of the cells at or below it. For any guess, each row gives its count with an upper bound.

```java
static int median(int[][] m) {
    int cols = m[0].length, half = m.length * cols / 2;
    long l = Integer.MAX_VALUE, r = Integer.MIN_VALUE;
    for (int[] row : m) {
        l = Math.min(l, row[0]);
        r = Math.max(r, row[cols - 1]);
    }
    while (l < r) {
        long mid = Math.floorDiv(l + r, 2L);
        int count = 0;
        for (int[] row : m) count += upperBound(row, mid);
        if (count > half) r = mid;
        else l = mid + 1;
    }
    return (int) l;
}

static int upperBound(int[] a, long x) {
    int l = 0, r = a.length;
    while (l < r) {
        int mid = (l + r) >>> 1;
        if (a[mid] > x) r = mid;
        else l = mid + 1;
    }
    return l;
}
```

**Cost:** O(32 × rows × log cols) time, O(1) space.

The answer is always a value from the matrix, because the count goes up only at values that exist.

## Median of two sorted arrays

**Problem.** Return the median of all the values in two sorted arrays. With an even count, it is the average of the middle two.

**Example.** `[1, 3]` and `[2]` give `2.0`.

### Brute force: merge

```java
static double median(int[] a, int[] b) {
    int[] all = new int[a.length + b.length];
    for (int i = 0, j = 0, k = 0; k < all.length; k++)
        all[k] = j == b.length || i < a.length && a[i] <= b[j] ? a[i++] : b[j++];
    int n = all.length;
    return n % 2 == 1 ? all[n / 2] : ((double) all[n / 2 - 1] + all[n / 2]) / 2;
}
```

**Cost:** O(n + m) time and space.

### Optimal: find the cut

Split both arrays so that the left sides together hold half of the values. Choosing `i` values from the shorter array fixes how many come from the other. The cut is right when neither left side ends above the other's right side.

```java
static double median(int[] a, int[] b) {
    if (a.length > b.length) return median(b, a);
    int n = a.length + b.length, half = (n + 1) / 2;
    int l = 0, r = a.length;
    while (true) {
        int i = (l + r) >>> 1, j = half - i;
        long aLeft = i == 0 ? Long.MIN_VALUE : a[i - 1], aRight = i == a.length ? Long.MAX_VALUE : a[i];
        long bLeft = j == 0 ? Long.MIN_VALUE : b[j - 1], bRight = j == b.length ? Long.MAX_VALUE : b[j];
        if (aLeft > bRight) r = i - 1;
        else if (bLeft > aRight) l = i + 1;
        else {
            long left = Math.max(aLeft, bLeft);
            return n % 2 == 1 ? left : (left + Math.min(aRight, bRight)) / 2.0;
        }
    }
}
```

**Cost:** O(log(min(n, m))) time, O(1) space.

**Common mistake:** searching the longer array. Then `j` can become negative.

## Kth element of two sorted arrays

**Problem.** Return the `k`-th smallest value of both arrays together, counting from 1.

**Example.** `[2, 3, 6, 7, 9]` and `[1, 4, 8, 10]` with `k = 5` gives `6`.

### Better: merge k steps

```java
static int kth(int[] a, int[] b, int k) {
    int i = 0, j = 0, value = 0;
    while (k-- > 0) value = j == b.length || i < a.length && a[i] <= b[j] ? a[i++] : b[j++];
    return value;
}
```

**Cost:** O(k) time, O(1) space.

### Optimal: the same cut, with k on the left

The shorter array can give between `k - m` and `k` values, within its own length.

```java
static int kth(int[] a, int[] b, int k) {
    if (a.length > b.length) return kth(b, a, k);
    int l = Math.max(0, k - b.length), r = Math.min(k, a.length);
    while (l < r) {
        int i = (l + r) >>> 1, j = k - i;
        if (a[i] < b[j - 1]) l = i + 1;
        else r = i;
    }
    int left = l == 0 ? Integer.MIN_VALUE : a[l - 1];
    return l == k ? left : Math.max(left, b[k - l - 1]);
}
```

**Cost:** O(log(min(n, m))) time, O(1) space.

## Count pairs in two arrays

**Problem.** The arrays have the same length. Count the pairs `i < j` with `a[i] + a[j] > b[i] + b[j]`.

**Example.** `[2, 1, 2, 1]` and `[1, 2, 1, 2]` give `1`.

### Brute force: every pair

```java
static long countPairs(int[] a, int[] b) {
    long count = 0;
    for (int i = 0; i < a.length; i++)
        for (int j = i + 1; j < a.length; j++) if ((long) a[i] + a[j] > (long) b[i] + b[j]) count++;
    return count;
}
```

**Cost:** O(n²) time, O(1) space.

### Optimal: use the differences

With `d[i] = a[i] - b[i]`, the rule becomes `d[i] + d[j] > 0`. The order of the pair doesn't matter any more, so sort and use two pointers.

```java
static long countPairs(int[] a, int[] b) {
    long[] d = new long[a.length];
    for (int i = 0; i < a.length; i++) d[i] = (long) a[i] - b[i];
    Arrays.sort(d);
    long count = 0;
    for (int l = 0, r = d.length - 1; l < r; ) {
        if (d[l] + d[r] > 0) count += r-- - l;
        else l++;
    }
    return count;
}
```

**Cost:** O(n log n) time, O(n) space. A binary search for each element costs the same.

## Smallest rectangle around black pixels

**Problem.** In a grid of `0` and `1`, all the ones form one connected shape, and `(x, y)` is one of them. Return the area of the smallest upright rectangle that holds them all.

**Example.** `[[0, 0, 1, 0], [0, 1, 1, 0], [0, 1, 0, 0]]` with `(0, 2)` gives `6`.

### Brute force: check every cell

```java
static int blackArea(int[][] g, int x, int y) {
    int top = x, bottom = x, left = y, right = y;
    for (int r = 0; r < g.length; r++)
        for (int c = 0; c < g[0].length; c++)
            if (g[r][c] == 1) {
                top = Math.min(top, r);
                bottom = Math.max(bottom, r);
                left = Math.min(left, c);
                right = Math.max(right, c);
            }
    return (bottom - top + 1) * (right - left + 1);
}
```

**Cost:** O(rows × cols) time.

### Optimal: binary search each side

Because the shape is connected, the rows that contain a one have no gaps. Going up from `x`, rows contain a one and then never again, so each edge can be searched.

```java
static int blackArea(int[][] g, int x, int y) {
    int top = edge(g, 0, x, true, true), bottom = edge(g, x + 1, g.length, true, false);
    int left = edge(g, 0, y, false, true), right = edge(g, y + 1, g[0].length, false, false);
    return (bottom - top) * (right - left);
}

static int edge(int[][] g, int l, int r, boolean rows, boolean wantBlack) {
    while (l < r) {
        int mid = (l + r) >>> 1;
        if (hasBlack(g, mid, rows) == wantBlack) r = mid;
        else l = mid + 1;
    }
    return l;
}

static boolean hasBlack(int[][] g, int line, boolean rows) {
    int length = rows ? g[0].length : g.length;
    for (int i = 0; i < length; i++) if ((rows ? g[line][i] : g[i][line]) == 1) return true;
    return false;
}
```

**Cost:** O(rows × log cols + cols × log rows) time, O(1) space.

## Minimum number of increasing subsequences to remove

**Problem.** One move removes a strictly increasing subsequence. Return the fewest moves that empty the array.

**Example.** `[5, 3, 1, 4, 2]` gives `3`.

### Better: longest falling chain, in O(n²)

Two elements where the later one is not larger can never leave together. So a non-increasing subsequence of length `L` needs `L` moves, and `L` moves are always enough (this is Dilworth's theorem).

```java
static int minRemovals(int[] a) {
    int[] len = new int[a.length];
    int best = 0;
    for (int i = 0; i < a.length; i++) {
        len[i] = 1;
        for (int j = 0; j < i; j++) if (a[j] >= a[i]) len[i] = Math.max(len[i], len[j] + 1);
        best = Math.max(best, len[i]);
    }
    return best;
}
```

**Cost:** O(n²) time, O(n) space.

### Optimal: greedy piles

Keep the last value of every subsequence being built. These values stay in falling order. Put each new value on the first subsequence whose end is smaller, or start a new one.

```java
static int minRemovals(int[] a) {
    int[] ends = new int[a.length];
    int count = 0;
    for (int x : a) {
        int l = 0, r = count;
        while (l < r) {
            int mid = (l + r) >>> 1;
            if (ends[mid] < x) r = mid;
            else l = mid + 1;
        }
        ends[l] = x;
        if (l == count) count++;
    }
    return count;
}
```

**Cost:** O(n log n) time, O(n) space.

## Minimum relative loss after buying chocolates

**Problem.** For a query `[k, m]`, Bob picks exactly `m` chocolates. For a price up to `k`, Bob pays all of it. Above `k`, Bob pays `k` and Alice pays the rest. Return the smallest possible value of Bob's total minus Alice's total, for each query.

**Example.** Prices `[2, 8, 15, 12, 6]` with `[10, 3]` gives `13`.

One chocolate changes the result by `price` if it costs at most `k`, and by `k - (price - k) = 2k - price` otherwise. This value rises up to `k` and then falls, so the best picks are the cheapest few plus the most expensive few.

### Brute force: sort by effect

```java
static long[] minLoss(int[] prices, int[][] queries) {
    long[] out = new long[queries.length];
    for (int q = 0; q < out.length; q++) {
        long k = queries[q][0];
        long[] effect = new long[prices.length];
        for (int i = 0; i < prices.length; i++) effect[i] = prices[i] <= k ? prices[i] : 2 * k - prices[i];
        Arrays.sort(effect);
        for (int i = 0; i < queries[q][1]; i++) out[q] += effect[i];
    }
    return out;
}
```

**Cost:** O(n log n) time per query.

### Optimal: binary search the split

Sort once and build prefix sums. Then find how many to take from the cheap end: keep adding cheap ones while the next cheap one is better than the last expensive one it replaces.

```java
static long[] minLoss(int[] prices, int[][] queries) {
    int n = prices.length;
    int[] p = prices.clone();
    Arrays.sort(p);
    long[] sum = new long[n + 1];
    for (int i = 0; i < n; i++) sum[i + 1] = sum[i] + p[i];
    long[] out = new long[queries.length];
    for (int q = 0; q < out.length; q++) {
        long k = queries[q][0];
        int m = queries[q][1], affordable = 0;
        for (int l = 0, r = n; l < r; affordable = l) {
            int mid = (l + r) >>> 1;
            if (p[mid] > k) r = mid;
            else l = mid + 1;
        }
        int l = 0, r = Math.min(m, affordable);
        while (l < r) {
            int mid = (l + r) >>> 1;
            if (p[mid] < 2 * k - p[n - m + mid]) l = mid + 1;
            else r = mid;
        }
        out[q] = sum[l] + 2 * k * (m - l) - (sum[n] - sum[n - m + l]);
    }
    return out;
}
```

**Cost:** O((n + queries) log n) time, O(n) space.

## Maximum number of integers to choose from a range II

**Problem.** Choose different numbers from `1` to `n`, none of them in `banned`, with a sum of at most `maxSum`. Return the most you can choose. `n` can be a billion.

**Example.** `banned = [1, 4, 6]`, `n = 6`, `maxSum = 4` gives `1`.

### Brute force: take the smallest first

```java
static int maxCount(int[] banned, int n, long maxSum) {
    Set<Integer> no = new HashSet<>();
    for (int b : banned) no.add(b);
    int count = 0;
    for (int x = 1; x <= n && x <= maxSum; x++) {
        if (no.contains(x)) continue;
        maxSum -= x;
        count++;
    }
    return count;
}
```

**Cost:** O(n) time.

### Optimal: jump over whole gaps

Between two banned numbers, every value is allowed. Find by binary search how many values of the gap fit in the remaining sum.

```java
static int maxCount(int[] banned, int n, long maxSum) {
    TreeSet<Integer> stops = new TreeSet<>();
    for (int b : banned) if (b <= n) stops.add(b);
    stops.add(n + 1);
    int count = 0, from = 1;
    for (int stop : stops) {
        int l = 0, r = stop - from;
        while (l < r) {
            int mid = l + (r - l + 1) / 2;
            if ((2L * from + mid - 1) * mid / 2 <= maxSum) l = mid;
            else r = mid - 1;
        }
        count += l;
        maxSum -= (2L * from + l - 1) * l / 2;
        if (l < stop - from) break;
        from = stop + 1;
    }
    return count;
}
```

**Cost:** O(b log b + b log n) time, for `b` banned numbers.

**Common mistake:** rounding `mid` down in a "last value that works" search. With `l = mid`, the loop then never ends.
