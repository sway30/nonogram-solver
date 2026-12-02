import { chmodSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { Formula } from "./sat.mjs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Each state permits at most one transition per symbol. State zero is the
// leading gap. A completed run needs one empty cell before another can start.
function lineModel(runs, cells) {
  const empty = [0],
    filled = [-1],
    runStates = [];
  let end = 0;
  for (const length of runs) {
    if (end) {
      empty[end] = ++end;
      empty[end] = end;
      filled[end] = -1;
    }
    runStates.push(end);
    for (let i = 0; i < length; i++) {
      filled[end] = ++end;
      empty[end] = filled[end] = -1;
    }
  }
  empty[end] = end;
  const states = end + 1;
  const words = Math.ceil(states / 32);
  const masks = Array.from({ length: 4 }, () => new Uint32Array(words));
  for (let s = 0; s < states; s++)
    for (const [symbol, target] of [
      [0, empty[s]],
      [2, filled[s]],
    ]) {
      if (target >= 0)
        masks[symbol + Number(target !== s)][s >>> 5] |= 1 << (s & 31);
    }
  return {
    cells,
    runs,
    runStates,
    empty,
    filled,
    end,
    states,
    words,
    masks,
    forward: new Uint32Array((cells.length + 1) * words),
  };
}

function filter(line, grid, changed) {
  const {
    cells,
    words,
    masks: [eStay, eMove, fStay, fMove],
    forward,
    end,
  } = line;
  forward[0] = 1;
  let offset = 0;
  for (const cell of cells) {
    const mask = grid[cell];
    let carry = 0;
    for (let j = 0; j < words; j++) {
      const active = forward[offset + j];
      const stay = (mask & 1 ? eStay[j] : 0) | (mask & 2 ? fStay[j] : 0);
      const move =
        active & ((mask & 1 ? eMove[j] : 0) | (mask & 2 ? fMove[j] : 0));
      forward[offset + words + j] = (active & stay) | (move << 1) | carry;
      carry = move >>> 31;
    }
    offset += words;
  }
  if (!(forward[offset + (end >>> 5)] & (1 << (end & 31)))) return false;
  const back = new Uint32Array(words + 1);
  back[end >>> 5] = 1 << (end & 31);
  for (let i = cells.length - 1; i >= 0; i--) {
    offset -= words;
    const cell = cells[i],
      mask = grid[cell];
    let allowed = 0;
    for (let j = 0; j < words; j++) {
      const stay = back[j],
        move = (stay >>> 1) | (back[j + 1] << 31);
      const e = mask & 1 ? (stay & eStay[j]) | (move & eMove[j]) : 0;
      const f = mask & 2 ? (stay & fStay[j]) | (move & fMove[j]) : 0;
      const active = forward[offset + j];
      if (active & e) allowed |= 1;
      if (active & f) allowed |= 2;
      back[j] = e | f;
    }
    if (mask !== allowed) {
      grid[cell] = allowed;
      changed(i);
    }
  }
  return true;
}

export function solve(text) {
  const [header, ...clues] = text.trim().split(/\r?\n/);
  const dimensions = header.trim().split(/\s+/).map(Number);
  const [w, h] = dimensions;
  if (
    dimensions.length !== 2 ||
    ![w, h].every((n) => Number.isSafeInteger(n) && n > 0) ||
    clues.length !== w + h
  )
    throw Error("Invalid dimensions or number of clues");
  const lines = [];
  for (let id = 0; id < clues.length; id++) {
    const row = id < h,
      length = row ? w : h;
    const value = clues[id].trim();
    const runs = value === "0" ? [] : value.split(/\s+/).map(Number);
    if (!runs.every((n) => Number.isSafeInteger(n) && n > 0))
      throw Error("Invalid run length");
    if (runs.reduce((a, b) => a + b, 0) + runs.length - 1 > length) return null;
    lines.push(
      lineModel(
        runs,
        Array.from({ length }, (_, i) => (row ? id * w + i : i * w + id - h)),
      ),
    );
  }
  function propagate(grid, queue) {
    const pending = new Uint8Array(lines.length);
    for (const id of queue) pending[id] = 1;
    let valid = true;
    for (let j = 0; valid && j < queue.length; j++) {
      const id = queue[j];
      pending[id] = 0;
      valid = filter(lines[id], grid, (i) => {
        const other = id < h ? h + i : i;
        if (!pending[other]) {
          pending[other] = 1;
          queue.push(other);
        }
      });
    }
    return valid;
  }
  const initial = new Uint8Array(w * h).fill(3);
  if (
    !propagate(
      initial,
      lines.map((_, i) => i),
    )
  )
    return null;
  // Encode the remaining line placements as ordered Boolean thresholds.
  // A conflict budget returns control to exhaustive grid search.
  function finish(initial) {
    const formula = new Formula();
    formula.variables = w * h;

    for (let i = 0; i < initial.length; i++) {
      if (initial[i] !== 3) formula.add(initial[i] === 2 ? i + 1 : -(i + 1));
    }
    // A run chooses exactly one start. For successive runs a monotone
    // threshold variable represents "starts at or after position j".
    for (let id = 0; id < lines.length; id++) {
      const cells = lines[id].cells;
      const lengths = lines[id].runs;

      const line = lines[id],
        stride = line.states;
      filter(line, initial, () => {});
      const suffix = new Uint8Array((cells.length + 1) * stride);
      suffix[cells.length * stride + line.end] = 1;
      for (let x = cells.length - 1; x >= 0; x--)
        for (let s = 0; s < stride; s++) {
          const next = (x + 1) * stride,
            mask = initial[cells[x]];
          suffix[x * stride + s] = Number(
            Boolean(
              (mask & 1 &&
                line.empty[s] >= 0 &&
                suffix[next + line.empty[s]]) ||
                (mask & 2 &&
                  line.filled[s] >= 0 &&
                  suffix[next + line.filled[s]]),
            ),
          );
        }
      let previous = null,
        prevLength = 0,
        run = 0;
      for (const length of lengths) {
        const starts = [],
          thresholds = [];
        const state = line.runStates[run++];
        for (let j = 0; j + length <= cells.length; j++) {
          if (
            !(
              line.forward[j * line.words + (state >>> 5)] &
              (1 << (state & 31))
            ) ||
            !suffix[(j + 1) * stride + state + 1]
          )
            continue;
          if (initial[cells[j - 1]] === 2 || initial[cells[j + length]] === 2)
            continue;
          if (cells.slice(j, j + length).some((cell) => initial[cell] === 1))
            continue;
          const threshold = formula.variable();
          if (thresholds.length) formula.add(-threshold, thresholds.at(-1));
          else formula.add(threshold);
          starts.push(j);
          thresholds.push(threshold);
        }
        if (!starts.length) return null;
        if (previous)
          for (let k = 0; k < previous.starts.length; k++) {
            const after = starts.findIndex(
              (j) => j >= previous.starts[k] + prevLength + 1,
            );
            if (after < 0) formula.add(-previous.thresholds[k]);
            else formula.add(-previous.thresholds[k], thresholds[after]);
          }
        for (let x = 0; x < cells.length; x++) {
          const from = starts.findIndex((j) => j >= x - length + 1);
          const past = starts.findIndex((j) => j > x);
          if (from >= 0 && from !== past) {
            const bounds = [-thresholds[from], cells[x] + 1];
            if (past >= 0) bounds.push(thresholds[past]);
            formula.add(...bounds);
          }
          // A cell in the gap before this run must be empty.
          if (past >= 0) {
            const gap = [-thresholds[past], -(cells[x] + 1)];
            const earlier = previous?.starts.findIndex(
              (j) => j + prevLength > x,
            );
            if (earlier >= 0) gap.push(previous.thresholds[earlier]);
            formula.add(...gap);
          }
          if (run === lengths.length && from !== 0) {
            const tail = [-(cells[x] + 1)];
            if (from >= 0) tail.push(thresholds[from]);
            formula.add(...tail);
          }
        }
        previous = { starts, thresholds };
        prevLength = length;
      }
    }
    const model = formula.solve(w * h, 800);
    if (!model) return model;
    return (
      lines
        .slice(0, h)
        .map(({ cells }) =>
          cells.map((i) => (model[i + 1] > 0 ? "#" : ".")).join(""),
        )
        .join("\n") + "\n"
    );
  }
  const size = w * h;
  function choose(grid, messages) {
    // Sum-product messages rank branches by estimated cell probability.
    const active = lines.map((line) => line.cells.some((i) => grid[i] === 3));
    const odds = new Float64Array(size);
    for (let sweep = 0; sweep < 15; sweep++) {
      let change = 0;
      for (let id = 0; id < lines.length; id++) {
        if (!active[id]) continue;
        const { cells, states, filled, empty, end } = lines[id];
        const incoming = messages[id < h ? 1 : 0],
          outgoing = messages[id < h ? 0 : 1];
        const prefix = new Float64Array((cells.length + 1) * states);
        const weights = new Float64Array(cells.length);
        prefix[0] = 1;
        let scale = 0;
        for (let i = 0; i < cells.length; i++) {
          const cell = cells[i],
            mask = grid[cell];
          const f = (weights[i] =
            mask === 3
              ? 1 / (1 + Math.exp(-incoming[cell]))
              : mask === 2
                ? 1
                : 0);
          const j = i * states,
            k = j + states;
          scale = 0;
          for (let s = 0; s < states; s++) {
            const p = prefix[j + s];
            if (!p) continue;
            if (empty[s] >= 0) {
              const q = p * (1 - f);
              prefix[k + empty[s]] += q;
              scale += q;
            }
            if (filled[s] >= 0) {
              const q = p * f;
              prefix[k + filled[s]] += q;
              scale += q;
            }
          }
          if (scale) for (let s = 0; s < states; s++) prefix[k + s] /= scale;
        }
        let back = new Float64Array(states),
          prev = new Float64Array(states);
        back[end] = 1;
        for (let i = cells.length - 1; i >= 0; i--) {
          const cell = cells[i],
            j = i * states,
            f = weights[i];
          let pe = 0,
            pf = 0,
            total = 0;
          for (let s = 0; s < states; s++) {
            const e = empty[s] >= 0 ? back[empty[s]] : 0;
            const b = filled[s] >= 0 ? back[filled[s]] : 0;
            pe += prefix[j + s] * e;
            pf += prefix[j + s] * b;
            total += prev[s] = (1 - f) * e + f * b;
          }
          if (grid[cell] === 3) {
            const msg = Math.max(
              -12,
              Math.min(12, Math.log((pf + 1e-100) / (pe + 1e-100))),
            );
            const delta = (msg - outgoing[cell]) * 0.5;
            outgoing[cell] += delta;
            change = Math.max(change, Math.abs(delta));
          }
          if (total) for (let s = 0; s < states; s++) prev[s] /= total;
          [back, prev] = [prev, back];
        }
      }
      if (change < 0.02) break;
    }
    for (let i = 0; i < size; i++)
      if (grid[i] === 3) {
        odds[i] = messages[0][i] + messages[1][i];
      }
    return odds;
  }
  const messages = [new Float64Array(size), new Float64Array(size)];
  const stack = [initial];
  while (stack.length) {
    const grid = stack.pop();
    if (!grid.includes(3))
      return (
        lines
          .slice(0, h)
          .map(({ cells }) =>
            cells.map((i) => (grid[i] === 2 ? "#" : ".")).join(""),
          )
          .join("\n") + "\n"
      );
    const unknown = grid.reduce((n, v) => n + (v === 3), 0);
    if (unknown < 0.48 * size) {
      const answer = finish(grid);
      if (answer === null) continue;
      if (answer !== undefined) return answer;
    }
    const odds = choose(grid, messages);

    // Partition high-confidence guesses into disjoint alternatives, retaining
    // each opposite branch so the search remains exhaustive.
    const ranked = Array.from(grid.keys())
      .filter((i) => grid[i] === 3)
      .sort((a, b) => Math.abs(odds[b]) - Math.abs(odds[a]));
    let valid = true;
    for (const cell of ranked.slice(0, 32)) {
      if (grid[cell] !== 3) continue;
      if (cell !== ranked[0] && Math.abs(odds[cell]) < 4) break;
      const bit = odds[cell] > 0 ? 2 : 1;
      const other = grid.slice();
      other[cell] = 3 - bit;
      if (propagate(other, [Math.floor(cell / w), h + (cell % w)]))
        stack.push(other);
      grid[cell] = bit;
      valid = propagate(grid, [Math.floor(cell / w), h + (cell % w)]);
      if (!valid) break;
    }
    if (valid) stack.push(grid);
  }
  return null;
}

if (import.meta.main || process.argv[1] === fileURLToPath(import.meta.url)) {
  const input = process.env.MAKEFUN_INPUT_DIR ?? "/input";
  const output = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  for (const id of readdirSync(input).sort()) {
    const result = solve(readFileSync(join(input, id, "puzzle.txt"), "utf8"));
    if (result === null) throw Error("Unsatisfiable puzzle " + id);
    const directory = join(output, id);
    mkdirSync(directory, { recursive: true });
    const solution = join(directory, "solution.txt");
    chmodSync(directory, 0o755);
    writeFileSync(solution, result);
    chmodSync(solution, 0o644);
  }
}
