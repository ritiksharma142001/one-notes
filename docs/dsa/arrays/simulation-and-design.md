---
title: Simulation, design and one-pass tricks
sidebar_label: 8. Simulation and design
sidebar_position: 8
description: 'Pouring water, cleaning robots, faulty sensors and other follow-the-rules problems in Java.'
---

In these problems the hard part is reading the rules carefully. Write the simple simulation first, then ask what it repeats or stores without needing to.

The code on this page assumes `import java.util.*;`.

## Sum of the first and last element

**Problem.** Return the first element plus the last one. With one element, it counts as both.

**Example.** `[2, 3, 7, 1]` gives `3`.

### Optimal: read both ends

```java
static int firstPlusLast(int[] a) {
    return a[0] + a[a.length - 1];
}
```

**Cost:** O(1) time and space.

## Maximum product of three numbers

**Problem.** Return the largest product of any three elements.

**Example.** `[-10, -10, 5, 2]` gives `500`.

### Brute force: every triplet

```java
static long maxProductOfThree(int[] a) {
    long best = Long.MIN_VALUE;
    for (int i = 0; i < a.length; i++)
        for (int j = i + 1; j < a.length; j++)
            for (int k = j + 1; k < a.length; k++) best = Math.max(best, (long) a[i] * a[j] * a[k]);
    return best;
}
```

**Cost:** O(n³) time, O(1) space.

### Better: sort

Two negatives make a positive, so the answer is either the three largest, or the two smallest and the largest.

```java
static long maxProductOfThree(int[] a) {
    int[] s = a.clone();
    Arrays.sort(s);
    int n = s.length;
    return Math.max((long) s[n - 1] * s[n - 2] * s[n - 3], (long) s[0] * s[1] * s[n - 1]);
}
```

**Cost:** O(n log n) time, O(n) space.

### Optimal: keep five values

```java
static long maxProductOfThree(int[] a) {
    long max1 = Long.MIN_VALUE, max2 = max1, max3 = max1;
    long min1 = Long.MAX_VALUE, min2 = min1;
    for (int x : a) {
        if (x > max1) { max3 = max2; max2 = max1; max1 = x; }
        else if (x > max2) { max3 = max2; max2 = x; }
        else if (x > max3) max3 = x;
        if (x < min1) { min2 = min1; min1 = x; }
        else if (x < min2) min2 = x;
    }
    return Math.max(max1 * max2 * max3, min1 * min2 * max1);
}
```

**Cost:** O(n) time, O(1) space.

## Student replacements

**Problem.** Students arrive in order, and a lower rank is better. The first is selected. Each student with a strictly better rank than the selected one replaces them. Count the replacements.

**Example.** `[4, 1, 2]` gives `1`.

### Optimal: count new minimums

```java
static int replacements(int[] ranks) {
    int best = ranks[0], count = 0;
    for (int x : ranks) {
        if (x < best) {
            best = x;
            count++;
        }
    }
    return count;
}
```

**Cost:** O(n) time, O(1) space.

## Minimum total operations

**Problem.** One operation adds any number, possibly negative, to every element of a prefix. Return the fewest operations that make all elements equal.

**Example.** `[1, 4, 2]` gives `2`.

### Optimal: count unequal neighbours

A prefix operation changes the difference between exactly one pair of neighbours: the pair at its end. Every unequal pair therefore needs its own operation, and one is enough to fix it.

```java
static int minOperations(int[] a) {
    int count = 0;
    for (int i = 1; i < a.length; i++) if (a[i] != a[i - 1]) count++;
    return count;
}
```

**Cost:** O(n) time, O(1) space.

## Shortest word distance

**Problem.** Return the smallest gap between an occurrence of `w1` and one of `w2`. The words are different and both are in the list.

**Example.** `["a", "x", "b", "a"]` with `a` and `b` gives `1`.

### Brute force: every pair

```java
static int shortest(String[] words, String w1, String w2) {
    int best = words.length;
    for (int i = 0; i < words.length; i++)
        for (int j = 0; j < words.length; j++)
            if (words[i].equals(w1) && words[j].equals(w2)) best = Math.min(best, Math.abs(i - j));
    return best;
}
```

**Cost:** O(n²) comparisons, O(1) space.

### Optimal: remember the last position of each

The closest partner on the left of any occurrence is always the most recent one.

```java
static int shortest(String[] words, String w1, String w2) {
    int p1 = -1, p2 = -1, best = words.length;
    for (int i = 0; i < words.length; i++) {
        if (words[i].equals(w1)) p1 = i;
        else if (words[i].equals(w2)) p2 = i;
        else continue;
        if (p1 >= 0 && p2 >= 0) best = Math.min(best, Math.abs(p1 - p2));
    }
    return best;
}
```

**Cost:** O(n) comparisons, O(1) space.

## Shortest word distance when the words can be equal

**Problem.** The same, but `w1` and `w2` may be the same word. Then you need two different positions. (takeUforward: Shortest Word Distance III)

**Example.** `["a", "x", "a"]` with `a` and `a` gives `2`.

### Brute force: every pair of positions

```java
static int shortestAny(String[] words, String w1, String w2) {
    int best = words.length;
    for (int i = 0; i < words.length; i++)
        for (int j = 0; j < words.length; j++)
            if (i != j && words[i].equals(w1) && words[j].equals(w2)) best = Math.min(best, Math.abs(i - j));
    return best;
}
```

**Cost:** O(n²) comparisons, O(1) space.

### Optimal: one last position

Remember only the last match of either word. A pair counts when the two words differ, or when only one word was asked for.

```java
static int shortestAny(String[] words, String w1, String w2) {
    boolean same = w1.equals(w2);
    int last = -1, best = words.length;
    for (int i = 0; i < words.length; i++) {
        if (!words[i].equals(w1) && !words[i].equals(w2)) continue;
        if (last >= 0 && (same || !words[i].equals(words[last]))) best = Math.min(best, i - last);
        last = i;
    }
    return best;
}
```

**Cost:** O(n) comparisons, O(1) space.

## Array transformation

**Problem.** Every day, all at once: an element smaller than both neighbours goes up by 1, and one larger than both goes down by 1. The ends never change. Return the array once it stops changing.

**Example.** `[6, 2, 3, 4]` gives `[6, 3, 3, 4]`.

### Optimal: simulate with a copy

```java
static List<Integer> transform(int[] a) {
    int[] now = a.clone();
    boolean changed = true;
    while (changed) {
        changed = false;
        int[] old = now.clone();
        for (int i = 1; i + 1 < old.length; i++) {
            if (old[i] < old[i - 1] && old[i] < old[i + 1]) now[i]++;
            else if (old[i] > old[i - 1] && old[i] > old[i + 1]) now[i]--;
            else continue;
            changed = true;
        }
    }
    List<Integer> out = new ArrayList<>();
    for (int x : now) out.add(x);
    return out;
}
```

**Cost:** O(n × days) time, O(n) space.

**Common mistake:** changing the array while reading it. The changes happen at the same moment, so compare yesterday's values.

## Elements after removing and replacing

**Problem.** Each minute the leftmost element is removed until the array is empty. Then the removed elements come back one per minute, in the same order, at the right end. This repeats forever. For each query `[time, index]`, return the element at that index, or `-1` if there is none.

**Example.** `[0, 1, 2]` with queries `[0, 2]`, `[2, 0]`, `[3, 2]`, `[5, 0]` gives `[2, 2, -1, 0]`.

### Brute force: simulate each query

```java
static int[] elementsAt(int[] a, int[][] queries) {
    int[] out = new int[queries.length];
    for (int q = 0; q < out.length; q++) {
        Deque<Integer> now = new ArrayDeque<>(), removed = new ArrayDeque<>();
        for (int x : a) now.add(x);
        boolean removing = true;
        for (int t = 0; t < queries[q][0]; t++) {
            if (removing) removed.add(now.poll()); else now.add(removed.poll());
            if (now.isEmpty()) removing = false;
            if (removed.isEmpty()) removing = true;
        }
        List<Integer> list = new ArrayList<>(now);
        out[q] = queries[q][1] < list.size() ? list.get(queries[q][1]) : -1;
    }
    return out;
}
```

**Cost:** O(time) per query.

### Optimal: work out the moment in the cycle

A full cycle takes `2n` minutes. In the first half, `t` elements are missing from the left. In the second half, the first `t - n` elements are back.

```java
static int[] elementsAt(int[] a, int[][] queries) {
    int n = a.length;
    int[] out = new int[queries.length];
    for (int q = 0; q < out.length; q++) {
        int t = queries[q][0] % (2 * n), i = queries[q][1];
        if (t < n) out[q] = t + i < n ? a[t + i] : -1;
        else out[q] = i < t - n ? a[i] : -1;
    }
    return out;
}
```

**Cost:** O(1) per query.

## Pour water

**Problem.** `heights` is a terrain with solid walls beyond both ends. `volume` drops fall at index `k`, one at a time. Each drop moves left if it can end up lower there, otherwise right if it can end up lower there, otherwise it stays at `k`. It rests at the lowest point it reaches. Return the final heights.

**Example.** `[2, 1, 1, 2, 1, 2, 2]` with `volume = 4`, `k = 3` gives `[2, 2, 2, 3, 2, 2, 2]`.

### Optimal: walk each drop

`best` moves only when the ground gets strictly lower, so a flat stretch keeps the drop at its near edge. The walk stops as soon as the ground rises.

```java
static int[] pourWater(int[] heights, int volume, int k) {
    int[] h = heights.clone();
    while (volume-- > 0) {
        int best = k;
        for (int i = k; i > 0 && h[i - 1] <= h[i]; i--) if (h[i - 1] < h[best]) best = i - 1;
        if (best == k)
            for (int i = k; i + 1 < h.length && h[i + 1] <= h[i]; i++) if (h[i + 1] < h[best]) best = i + 1;
        h[best]++;
    }
    return h;
}
```

**Cost:** O(volume × n) time, O(1) extra space.

## Spaces cleaned by a robot

**Problem.** A robot starts at the top left of a room, facing right. `1` is an object and `0` is a space, which gets cleaned when visited. The robot goes straight until it meets an object or a wall, then turns 90 degrees clockwise and goes on. Count the cleaned spaces.

**Example.** `[[0, 0, 0], [1, 1, 0], [0, 0, 0]]` gives `7`.

### Better: run long enough

There are only `4 × rows × cols` combinations of cell and direction, so that many steps show everything.

```java
static int cleaned(int[][] room) {
    int rows = room.length, cols = room[0].length, r = 0, c = 0, d = 0;
    int[] dr = {0, 1, 0, -1}, dc = {1, 0, -1, 0};
    Set<Integer> clean = new HashSet<>();
    for (int step = 0; step <= 4 * rows * cols; step++) {
        clean.add(r * cols + c);
        int nr = r + dr[d], nc = c + dc[d];
        if (nr < 0 || nr == rows || nc < 0 || nc == cols || room[nr][nc] == 1) d = (d + 1) % 4;
        else { r = nr; c = nc; }
    }
    return clean.size();
}
```

**Cost:** O(rows × cols) time and space, but it always runs the full number of steps.

### Optimal: stop when a state repeats

The same cell with the same direction means the robot is in a loop. Four bits per cell remember the directions seen.

```java
static int cleaned(int[][] room) {
    int rows = room.length, cols = room[0].length, r = 0, c = 0, d = 0, count = 0;
    int[] dr = {0, 1, 0, -1}, dc = {1, 0, -1, 0};
    int[][] seen = new int[rows][cols];
    while ((seen[r][c] >> d & 1) == 0) {
        if (seen[r][c] == 0) count++;
        seen[r][c] |= 1 << d;
        int nr = r + dr[d], nc = c + dc[d];
        if (nr < 0 || nr == rows || nc < 0 || nc == cols || room[nr][nc] == 1) d = (d + 1) % 4;
        else { r = nr; c = nc; }
    }
    return count;
}
```

**Cost:** O(rows × cols) time and space.

**Common mistake:** stopping at the first cell that was already cleaned. The robot may cross it in a new direction and reach more spaces.

## Furthest empty plot from buildings

**Problem.** In a square grid, `0` is an empty plot and `1` is a building. Distance is counted in steps up, down, left and right. Return the largest distance from an empty plot to its nearest building, or `-1` if the grid has no buildings or no empty plots.

**Example.** `[[0, 1, 0], [0, 0, 0], [1, 0, 0]]` gives `2`.

### Brute force: measure to every building

```java
static int furthestPlot(int[][] g) {
    int n = g.length, best = -1;
    for (int r = 0; r < n; r++)
        for (int c = 0; c < n; c++) {
            if (g[r][c] == 1) continue;
            int near = Integer.MAX_VALUE;
            for (int i = 0; i < n; i++)
                for (int j = 0; j < n; j++)
                    if (g[i][j] == 1) near = Math.min(near, Math.abs(i - r) + Math.abs(j - c));
            if (near < Integer.MAX_VALUE) best = Math.max(best, near);
        }
    return best;
}
```

**Cost:** O(n⁴) time, O(1) space.

### Optimal: spread out from all buildings at once

Start a breadth-first search with every building in the queue. Each plot is reached first by its nearest building, so the last plot reached is the answer.

```java
static int furthestPlot(int[][] g) {
    int n = g.length;
    int[][] dist = new int[n][n];
    Deque<int[]> queue = new ArrayDeque<>();
    for (int r = 0; r < n; r++)
        for (int c = 0; c < n; c++) {
            dist[r][c] = g[r][c] == 1 ? 0 : -1;
            if (g[r][c] == 1) queue.add(new int[]{r, c});
        }
    int best = 0;
    int[] dr = {0, 1, 0, -1}, dc = {1, 0, -1, 0};
    while (!queue.isEmpty()) {
        int[] p = queue.poll();
        best = dist[p[0]][p[1]];
        for (int d = 0; d < 4; d++) {
            int r = p[0] + dr[d], c = p[1] + dc[d];
            if (r < 0 || r == n || c < 0 || c == n || dist[r][c] >= 0) continue;
            dist[r][c] = best + 1;
            queue.add(new int[]{r, c});
        }
    }
    return best == 0 ? -1 : best;
}
```

**Cost:** O(n²) time and space.

## Count collisions

**Problem.** Cars stand in a row. `L` drives left, `R` drives right and `S` stands still, all at the same speed. Two cars meeting head-on add 2 to the count, and a moving car hitting a still one adds 1. After a collision the cars stay where they are. Return the total.

**Example.** `"RLLRS"` gives `4`.

### Better: a stack of cars

```java
static int collisions(String cars) {
    Deque<Character> stack = new ArrayDeque<>();
    int count = 0;
    for (char c : cars.toCharArray()) {
        if (c == 'L') {
            if (stack.isEmpty()) continue;
            count++;
            c = 'S';
        }
        if (c == 'S')
            while (!stack.isEmpty() && stack.peek() == 'R') {
                stack.pop();
                count++;
            }
        stack.push(c);
    }
    return count;
}
```

**Cost:** O(n) time, O(n) space.

### Optimal: who gets away?

Cars going left at the far left, and cars going right at the far right, never hit anything. Every other moving car is stopped in the end and adds exactly 1.

```java
static int collisions(String cars) {
    int l = 0, r = cars.length() - 1, count = 0;
    while (l <= r && cars.charAt(l) == 'L') l++;
    while (l <= r && cars.charAt(r) == 'R') r--;
    for (int i = l; i <= r; i++) if (cars.charAt(i) != 'S') count++;
    return count;
}
```

**Cost:** O(n) time, O(1) space.

## Faulty sensor

**Problem.** Two sensors should record the same data. A faulty one drops a single value, shifts the rest one place left, and fills the last place with a random value different from the dropped one. At most one sensor is faulty. Return `1` or `2`, or `-1` if there is no fault or you can't tell.

**Example.** `[2, 3, 4, 5]` and `[2, 1, 3, 4]` gives `1`: sensor 1 dropped the `1`.

### Optimal: go to the first difference

After the first difference at `i`, a faulty sensor 1 has `s1[j] == s2[j + 1]` all the way. Test this for both sensors. If both fit, there is no way to tell.

```java
static int faultySensor(int[] s1, int[] s2) {
    int n = s1.length, i = 0;
    while (i < n && s1[i] == s2[i]) i++;
    if (i >= n - 1) return -1;
    boolean first = dropped(s1, s2, i), second = dropped(s2, s1, i);
    if (first == second) return -1;
    return first ? 1 : 2;
}

static boolean dropped(int[] bad, int[] good, int i) {
    for (; i + 1 < good.length; i++) if (bad[i] != good[i + 1]) return false;
    return true;
}
```

**Cost:** O(n) time, O(1) space. If only the last value differs, either sensor could be the faulty one, so the answer is `-1`.

## Read N characters given Read4

**Problem.** `read4(buf)` reads the next 4 characters of a file into `buf` and returns how many it read, which is less than 4 only at the end. Use it to write `read(buf, n)`, which reads up to `n` characters and returns the number read.

**Example.** For the file `"abcde"`, `read(buf, 6)` returns `5`.

### Optimal: copy at most what is still needed

```java
interface File4 {
    int read4(char[] buf);
}

static int read(File4 file, char[] buf, int n) {
    char[] part = new char[4];
    int total = 0;
    while (total < n) {
        int got = file.read4(part);
        for (int i = 0; i < got && total < n; i++) buf[total++] = part[i];
        if (got < 4) break;
    }
    return total;
}
```

**Cost:** O(n) time, O(1) extra space.

**Common mistake:** copying all 4 characters every time. With `n = 5`, the second call would write past position 5.

## Count houses in a circular street

**Problem.** You stand in front of a house on a circular street and don't know how many houses there are, only that there are at most `k`. Some doors are open. You can open or close the door in front of you, check it, and move one house left or right. Return the number of houses.

### Optimal: close every door, then leave a mark

Walk `k` steps closing doors, which is enough to pass every house. Then open one door and walk until you see an open one: you are back.

```java
interface Street {
    void openDoor();
    void closeDoor();
    boolean isDoorOpen();
    void moveRight();
}

static int houseCount(Street street, int k) {
    for (int i = 0; i < k; i++) {
        street.closeDoor();
        street.moveRight();
    }
    street.openDoor();
    int count = 1;
    street.moveRight();
    while (!street.isDoorOpen()) {
        street.moveRight();
        count++;
    }
    return count;
}
```

**Cost:** O(k) moves, O(1) space.

## Count houses in a circular street II

**Problem.** The same street, but doors can only be closed, never opened. At least one door is open. You can move only to the right.

### Optimal: the last open door you find is your own

Walk to an open door and start there, leaving it open. Then take `k` steps, closing each open door you meet and noting the step number. The last open door you can meet is the one you started from, since you see all the others before it, and by then it has taken exactly as many steps as there are houses.

```java
interface ClosingStreet {
    void closeDoor();
    boolean isDoorOpen();
    void moveRight();
}

static int houseCount(ClosingStreet street, int k) {
    while (!street.isDoorOpen()) street.moveRight();
    int answer = 0;
    for (int step = 1; step <= k; step++) {
        street.moveRight();
        if (street.isDoorOpen()) {
            answer = step;
            street.closeDoor();
        }
    }
    return answer;
}
```

**Cost:** O(k) moves, O(1) space.

## Design array modifier

**Problem.** Build a class that starts with some numbers and can insert a value at the beginning, at the end, or at position `pos`, counted from 1. `getArray()` returns the current values.

**Example.** Start with `[1, 2, 3]`, insert `8` at position 2: `[1, 8, 2, 3]`.

### Better: use ArrayList

`list.add(pos - 1, value)` does all the work. In real code, this is the right answer.

### Optimal: do the growing yourself

Interviewers usually want to see how a dynamic array works. Doubling the space when it is full makes adding at the end O(1) on average. Inserting elsewhere shifts everything after it.

```java
static class ArrayModifier {
    private int[] data;
    private int size;

    ArrayModifier(int[] nums) {
        data = nums.clone();
        size = nums.length;
    }

    void insertAtBeginning(int val) {
        insertAtPosition(val, 1);
    }

    void insertAtEnd(int val) {
        insertAtPosition(val, size + 1);
    }

    void insertAtPosition(int val, int pos) {
        if (pos < 1 || pos > size + 1) throw new IndexOutOfBoundsException("position " + pos);
        if (size == data.length) data = Arrays.copyOf(data, Math.max(4, 2 * size));
        System.arraycopy(data, pos - 1, data, pos, size - pos + 1);
        data[pos - 1] = val;
        size++;
    }

    int[] getArray() {
        return Arrays.copyOf(data, size);
    }
}
```

**Cost:** O(1) on average at the end, O(n) anywhere else.
