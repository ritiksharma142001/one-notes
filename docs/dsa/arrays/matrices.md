---
title: Matrix problems
sidebar_label: 5. Matrices
sidebar_position: 5
description: 'Rotating, spiral order, Pascal''s triangle, sparse matrices and grid games in Java.'
---

A matrix is an array of rows, so `m[r][c]` is row `r`, column `c`. Most in-place answers here use the matrix's own cells to remember something, instead of a second matrix.

The code on this page assumes `import java.util.*;`.

## Set matrix zeroes

**Problem.** If a cell is `0`, set its whole row and column to `0`, in place.

**Example.** `[[1, 1, 1], [1, 0, 1], [1, 1, 1]]` becomes `[[1, 0, 1], [0, 0, 0], [1, 0, 1]]`.

### Brute force: read from a copy

Without the copy, a new zero would look like an original one and spread everywhere.

```java
static void setZeroes(int[][] m) {
    int[][] old = new int[m.length][];
    for (int r = 0; r < m.length; r++) old[r] = m[r].clone();
    for (int r = 0; r < m.length; r++)
        for (int c = 0; c < m[0].length; c++)
            if (old[r][c] == 0) {
                for (int i = 0; i < m.length; i++) m[i][c] = 0;
                for (int j = 0; j < m[0].length; j++) m[r][j] = 0;
            }
}
```

**Cost:** O(rows × cols × (rows + cols)) time, O(rows × cols) space.

### Better: mark rows and columns

```java
static void setZeroes(int[][] m) {
    boolean[] row = new boolean[m.length], col = new boolean[m[0].length];
    for (int r = 0; r < m.length; r++)
        for (int c = 0; c < m[0].length; c++)
            if (m[r][c] == 0) row[r] = col[c] = true;
    for (int r = 0; r < m.length; r++)
        for (int c = 0; c < m[0].length; c++)
            if (row[r] || col[c]) m[r][c] = 0;
}
```

**Cost:** O(rows × cols) time, O(rows + cols) space.

### Optimal: keep the marks in the matrix

Use the first cell of each row and column as its mark. `m[0][0]` can't serve both the first row and the first column, so the first column gets its own flag.

```java
static void setZeroes(int[][] m) {
    boolean firstCol = false;
    for (int r = 0; r < m.length; r++) {
        if (m[r][0] == 0) firstCol = true;
        for (int c = 1; c < m[0].length; c++)
            if (m[r][c] == 0) m[r][0] = m[0][c] = 0;
    }
    for (int r = m.length - 1; r >= 0; r--) {
        for (int c = m[0].length - 1; c >= 1; c--)
            if (m[r][0] == 0 || m[0][c] == 0) m[r][c] = 0;
        if (firstCol) m[r][0] = 0;
    }
}
```

**Cost:** O(rows × cols) time, O(1) space.

**Common mistake:** filling from the top left. That overwrites the marks before they are used, so the second pass goes from the bottom right.

## Rotate matrix by 90 degrees

**Problem.** Turn a square matrix 90 degrees clockwise, in place.

**Example.** `[[1, 2], [3, 4]]` becomes `[[3, 1], [4, 2]]`.

### Brute force: place each cell in a new matrix

Row `r` becomes column `n - 1 - r`.

```java
static void rotate(int[][] m) {
    int n = m.length;
    int[][] out = new int[n][n];
    for (int r = 0; r < n; r++)
        for (int c = 0; c < n; c++) out[c][n - 1 - r] = m[r][c];
    for (int r = 0; r < n; r++) m[r] = out[r];
}
```

**Cost:** O(n²) time, O(n²) space.

### Optimal: transpose, then reverse each row

Swapping across the diagonal turns rows into columns. Reversing each row then puts them in clockwise order.

```java
static void rotate(int[][] m) {
    int n = m.length;
    for (int r = 0; r < n; r++)
        for (int c = r + 1; c < n; c++) {
            int t = m[r][c];
            m[r][c] = m[c][r];
            m[c][r] = t;
        }
    for (int[] row : m)
        for (int l = 0, r = n - 1; l < r; l++, r--) {
            int t = row[l];
            row[l] = row[r];
            row[r] = t;
        }
}
```

**Cost:** O(n²) time, O(1) space.

**Common mistake:** starting `c` at `0` in the transpose. Every pair is then swapped twice and nothing changes.

## Spiral order

**Problem.** Return the cells in spiral order: right along the top, down the right side, left along the bottom, up the left side, then inward.

**Example.** `[[1, 2, 3], [4, 5, 6], [7, 8, 9]]` gives `[1, 2, 3, 6, 9, 8, 7, 4, 5]`.

### Better: walk and turn

Walk forward and turn right whenever the next cell is outside or already visited.

```java
static List<Integer> spiral(int[][] m) {
    int rows = m.length, cols = m[0].length;
    boolean[][] seen = new boolean[rows][cols];
    int[] dr = {0, 1, 0, -1}, dc = {1, 0, -1, 0};
    List<Integer> out = new ArrayList<>();
    int r = 0, c = 0, d = 0;
    for (int i = 0; i < rows * cols; i++) {
        out.add(m[r][c]);
        seen[r][c] = true;
        int nr = r + dr[d], nc = c + dc[d];
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols || seen[nr][nc]) d = (d + 1) % 4;
        r += dr[d];
        c += dc[d];
    }
    return out;
}
```

**Cost:** O(rows × cols) time, O(rows × cols) space.

### Optimal: four borders that close in

```java
static List<Integer> spiral(int[][] m) {
    int top = 0, bottom = m.length - 1, left = 0, right = m[0].length - 1;
    List<Integer> out = new ArrayList<>();
    while (top <= bottom && left <= right) {
        for (int c = left; c <= right; c++) out.add(m[top][c]);
        top++;
        for (int r = top; r <= bottom; r++) out.add(m[r][right]);
        right--;
        if (top <= bottom) {
            for (int c = right; c >= left; c--) out.add(m[bottom][c]);
            bottom--;
        }
        if (left <= right) {
            for (int r = bottom; r >= top; r--) out.add(m[r][left]);
            left++;
        }
    }
    return out;
}
```

**Cost:** O(rows × cols) time, O(1) extra space.

**Common mistake:** leaving out the two `if` checks. A last single row or column is then read twice.

## Pascal's triangle: one value

**Problem.** Each number in Pascal's triangle is the sum of the two above it. Return the value at row `r`, column `c`, both counted from 1. (takeUforward: Pascal's Triangle I)

**Example.** Row 5 is `1 4 6 4 1`, so row 5, column 3 gives `6`.

### Brute force: follow the definition

```java
static long pascalValue(int r, int c) {
    if (c == 1 || c == r) return 1;
    return pascalValue(r - 1, c - 1) + pascalValue(r - 1, c);
}
```

**Cost:** exponential time, because the same cells are worked out again and again.

### Optimal: a combination

The value is "`r - 1` choose `c - 1`". Multiply and divide step by step to keep the numbers small.

```java
static long pascalValue(int r, int c) {
    long value = 1;
    int n = r - 1, k = Math.min(c - 1, r - c);
    for (int i = 1; i <= k; i++) value = value * (n - i + 1) / i;
    return value;
}
```

**Cost:** O(min(c, r − c)) time, O(1) space. The division is always exact, because after step `i` the value is itself a combination.

## Pascal's triangle: one row

**Problem.** Return the whole row `r`, counted from 1. (takeUforward: Pascal's Triangle II)

**Example.** Row 4 is `[1, 3, 3, 1]`.

### Better: build each row from the last

```java
static List<Long> pascalRow(int r) {
    List<Long> row = new ArrayList<>(List.of(1L));
    for (int i = 1; i < r; i++) {
        for (int j = row.size() - 1; j > 0; j--) row.set(j, row.get(j) + row.get(j - 1));
        row.add(1L);
    }
    return row;
}
```

**Cost:** O(r²) time, O(r) space.

### Optimal: each value from the one before

```java
static List<Long> pascalRow(int r) {
    List<Long> row = new ArrayList<>();
    long value = 1;
    row.add(value);
    for (int c = 1; c < r; c++) {
        value = value * (r - c) / c;
        row.add(value);
    }
    return row;
}
```

**Cost:** O(r) time, O(1) extra space.

## Pascal's triangle: the whole triangle

**Problem.** Return the first `n` rows. (takeUforward: Pascal's Triangle III)

**Example.** `n = 3` gives `[[1], [1, 1], [1, 2, 1]]`.

### Optimal: add the two values above

The triangle has about `n² / 2` numbers, so no method can beat O(n²).

```java
static List<List<Long>> pascal(int n) {
    List<List<Long>> out = new ArrayList<>();
    for (int r = 0; r < n; r++) {
        List<Long> row = new ArrayList<>();
        for (int c = 0; c <= r; c++)
            row.add(c == 0 || c == r ? 1L : out.get(r - 1).get(c - 1) + out.get(r - 1).get(c));
        out.add(row);
    }
    return out;
}
```

**Cost:** O(n²) time, O(1) extra space.

## Valid word square

**Problem.** Words are written one per line. Return `true` if row `i` and column `i` read the same for every `i`. The words can have different lengths.

**Example.** `["abcd", "bnrt", "crm", "dt"]` is valid. `["ball", "area", "read", "lady"]` is not.

### Optimal: compare each letter with its mirror

Every letter at row `r`, column `c` needs the same letter at row `c`, column `r`.

```java
static boolean validWordSquare(List<String> words) {
    for (int r = 0; r < words.size(); r++)
        for (int c = 0; c < words.get(r).length(); c++) {
            if (c >= words.size() || r >= words.get(c).length()) return false;
            if (words.get(r).charAt(c) != words.get(c).charAt(r)) return false;
        }
    return true;
}
```

**Cost:** O(total letters) time, O(1) space.

## Sparse matrix multiplication

**Problem.** Multiply matrices `a` and `b`, where most values are `0`.

**Example.** `[[1, 0, 0], [-1, 0, 3]]` times `[[7, 0, 0], [0, 0, 0], [0, 0, 1]]` gives `[[7, 0, 0], [-7, 0, 3]]`.

### Brute force: row times column

```java
static int[][] multiply(int[][] a, int[][] b) {
    int[][] out = new int[a.length][b[0].length];
    for (int r = 0; r < a.length; r++)
        for (int c = 0; c < b[0].length; c++)
            for (int k = 0; k < b.length; k++) out[r][c] += a[r][k] * b[k][c];
    return out;
}
```

**Cost:** O(rows of a × cols of b × shared size) time.

### Optimal: skip the zeros

A zero in `a` adds nothing, so skip its whole inner loop. Store only the non-zero cells of each row of `b`.

```java
static int[][] multiply(int[][] a, int[][] b) {
    List<List<int[]>> rows = new ArrayList<>();
    for (int[] row : b) {
        List<int[]> cells = new ArrayList<>();
        for (int c = 0; c < row.length; c++) if (row[c] != 0) cells.add(new int[]{c, row[c]});
        rows.add(cells);
    }
    int[][] out = new int[a.length][b[0].length];
    for (int r = 0; r < a.length; r++)
        for (int k = 0; k < b.length; k++)
            if (a[r][k] != 0)
                for (int[] cell : rows.get(k)) out[r][cell[0]] += a[r][k] * cell[1];
    return out;
}
```

**Cost:** the size of both matrices, plus one step for each pair of non-zero values that meet.

## Number of corner rectangles

**Problem.** In a grid of `0` and `1`, count the rectangles whose four corners are all `1`. Sides follow the grid lines, and only the corners matter.

**Example.** `[[1, 1, 1], [1, 1, 1], [1, 1, 1]]` gives `9`.

### Brute force: pick two rows and two columns

```java
static int cornerRectangles(int[][] g) {
    int count = 0, rows = g.length, cols = g[0].length;
    for (int r1 = 0; r1 < rows; r1++)
        for (int r2 = r1 + 1; r2 < rows; r2++)
            for (int c1 = 0; c1 < cols; c1++)
                for (int c2 = c1 + 1; c2 < cols; c2++)
                    if (g[r1][c1] + g[r1][c2] + g[r2][c1] + g[r2][c2] == 4) count++;
    return count;
}
```

**Cost:** O(rows² × cols²) time, O(1) space.

### Optimal: count shared columns per pair of rows

If two rows both have a `1` in `k` columns, any two of those columns make a rectangle: `k(k - 1) / 2`.

```java
static int cornerRectangles(int[][] g) {
    int count = 0;
    for (int r1 = 0; r1 < g.length; r1++)
        for (int r2 = r1 + 1; r2 < g.length; r2++) {
            int shared = 0;
            for (int c = 0; c < g[0].length; c++) shared += g[r1][c] & g[r2][c];
            count += shared * (shared - 1) / 2;
        }
    return count;
}
```

**Cost:** O(rows² × cols) time, O(1) space.

## Remove all ones with row and column flips

**Problem.** A move flips every value in one row or one column. Return `true` if some moves can turn the whole grid to `0`.

**Example.** `[[0, 1, 0], [1, 0, 1], [0, 1, 0]]` gives `true`. `[[1, 1, 0], [0, 0, 0], [0, 0, 0]]` gives `false`.

### Brute force: try every set of row flips

After choosing the rows, a column can be fixed only if all its values are now equal.

```java
static boolean removeOnes(int[][] g) {
    int rows = g.length, cols = g[0].length;
    for (int mask = 0; mask < 1 << rows; mask++) {
        boolean ok = true;
        for (int c = 0; c < cols; c++)
            for (int r = 1; r < rows; r++)
                if ((g[r][c] ^ mask >> r & 1) != (g[0][c] ^ mask & 1)) ok = false;
        if (ok) return true;
    }
    return false;
}
```

**Cost:** O(2^rows × rows × cols) time, O(1) space.

### Optimal: compare each row with the first

A column flip changes every row in the same way, and a row flip only inverts a row. So the grid can be cleared exactly when every row equals the first row or its exact opposite.

```java
static boolean removeOnes(int[][] g) {
    for (int[] row : g)
        for (int c = 1; c < row.length; c++)
            if ((row[c] ^ row[0]) != (g[0][c] ^ g[0][0])) return false;
    return true;
}
```

**Cost:** O(rows × cols) time, O(1) space.

## Candy Crush

**Problem.** Positive numbers are candies and `0` is empty. Whenever three or more equal candies are in a line, across or down, crush all such candies at once. Candies above then fall. Repeat until nothing changes and return the board.

**Example.** `[[1, 2], [3, 3], [1, 2], [1, 2], [1, 2]]` first crushes the three `1`s and the three `2`s at the bottom, which leaves `[[0, 0], [0, 0], [0, 0], [1, 2], [3, 3]]`.

### Optimal: mark, crush, drop

Mark a candy by making it negative, so it still matches its neighbours while the rest of the board is checked. Then move the unmarked candies in each column down with a write pointer.

```java
static int[][] candyCrush(int[][] b) {
    int rows = b.length, cols = b[0].length;
    boolean found = true;
    while (found) {
        found = false;
        for (int r = 0; r < rows; r++)
            for (int c = 0; c < cols; c++) {
                int v = Math.abs(b[r][c]);
                if (v == 0) continue;
                if (c + 2 < cols && v == Math.abs(b[r][c + 1]) && v == Math.abs(b[r][c + 2])) {
                    b[r][c] = b[r][c + 1] = b[r][c + 2] = -v;
                    found = true;
                }
                if (r + 2 < rows && v == Math.abs(b[r + 1][c]) && v == Math.abs(b[r + 2][c])) {
                    b[r][c] = b[r + 1][c] = b[r + 2][c] = -v;
                    found = true;
                }
            }
        for (int c = 0; c < cols; c++) {
            int write = rows - 1;
            for (int r = rows - 1; r >= 0; r--) if (b[r][c] > 0) b[write--][c] = b[r][c];
            while (write >= 0) b[write--][c] = 0;
        }
    }
    return b;
}
```

**Cost:** O(rows × cols) per round. Each round crushes at least three candies, so the worst case is O((rows × cols)²).

**Common mistake:** crushing as soon as a line is found. In an L or T shape, the shared candy is gone before the second line is checked.

## Design Tic-Tac-Toe

**Problem.** Players 1 and 2 take turns on an `n × n` board. `move(row, col, player)` returns the winner's number, or `0` if nobody has won yet. Every move is valid.

### Brute force: check the lines after each move

Store the board. After a move, scan its row, its column and both diagonals. That is O(n) per move and O(n²) space.

### Optimal: one counter per line

Player 1 adds `1` and player 2 subtracts `1`. A line is won when its counter reaches `n` or `-n`, because only one player's marks can get it there.

```java
static class TicTacToe {
    private final int n;
    private final int[] rows, cols;
    private int diagonal, antiDiagonal;

    TicTacToe(int n) {
        this.n = n;
        rows = new int[n];
        cols = new int[n];
    }

    int move(int row, int col, int player) {
        int d = player == 1 ? 1 : -1;
        rows[row] += d;
        cols[col] += d;
        if (row == col) diagonal += d;
        if (row + col == n - 1) antiDiagonal += d;
        boolean won = rows[row] == d * n || cols[col] == d * n || diagonal == d * n || antiDiagonal == d * n;
        return won ? player : 0;
    }
}
```

**Cost:** O(1) time per move, O(n) space.

## Flatten 2D vector

**Problem.** Build an iterator over a 2D array with `next()` and `hasNext()`. Rows can be empty.

**Example.** `[[1, 2], [], [3]]` gives `1`, `2`, `3`.

### Brute force: copy everything first

Put all the values in one list and walk through it. It is simple, but uses O(n) extra space even if only a few values are read.

### Optimal: two indexes

`hasNext()` skips finished and empty rows. Calling it many times in a row changes nothing, and `next()` calls it first.

```java
static class Vector2D {
    private final int[][] v;
    private int row = 0, col = 0;

    Vector2D(int[][] v) {
        this.v = v;
    }

    boolean hasNext() {
        while (row < v.length && col == v[row].length) {
            row++;
            col = 0;
        }
        return row < v.length;
    }

    int next() {
        if (!hasNext()) throw new NoSuchElementException();
        return v[row][col++];
    }
}
```

**Cost:** O(1) time per call on average, O(1) extra space.
