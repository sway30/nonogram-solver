# Nonogram solver

Run `node main.ts` with Node 22. Each subdirectory of `/input` contains a
`puzzle.txt` starting with width and height, followed by one clue per row and
then one per column. A zero denotes an empty line. The solver writes a matching
`solution.txt` under `/output` with one row per line, using `#` and `.`.

To run the public practice set from the unpacked kit:

```sh
MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=/tmp/nonogram-out node main.ts
MAKEFUN_REFERENCE_DIR=practice/reference MAKEFUN_OUTPUT_DIR=/tmp/nonogram-out MAKEFUN_SCORES_DIR=/tmp/nonogram-scores node program/scorer/score.ts
```

Each clue defines a finite automaton. Forward and backward bitset passes remove
cell values that cannot occur on any accepting path. When propagation stalls,
sum-product messages estimate which cells to branch on. Both assignments remain
in the search. For partially resolved grids a conflict-learning SAT solver
searches over ordered run starts. Its per-call conflict limit returns the
remaining work to grid search. The exported `solve(text)` returns one grid or
`null` for contradictory clues. Worst-case search time is exponential.

The entry runs directly from source using Node built-ins. The official practice
data, CLI and harness are local development files excluded from the entry.
