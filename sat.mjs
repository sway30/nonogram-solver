// Watched literals, first-UIP conflict analysis, activity-based branching.
export class Formula {
  clauses = [];
  variables = 0;
  variable() {
    return ++this.variables;
  }
  add(...literals) {
    this.clauses.push(literals);
  }

  solve(preferred, limit = Infinity) {
    const n = this.variables,
      clauses = this.clauses;
    const value = new Int8Array(n + 1),
      phase = new Int8Array(n + 1).fill(-1);
    const level = new Int32Array(n + 1),
      reason = new Int32Array(n + 1);
    const activity = new Float64Array(n + 1),
      seen = new Uint8Array(n + 1);
    const binary = Array.from({ length: 2 * n + 2 }, () => []);
    const watches = Array.from({ length: 2 * n + 2 }, () => []);
    const trail = [],
      levels = [];
    // Branch by activity, discarding assigned variables when they reach the top.
    const heap = [0],
      pos = new Int32Array(n + 1);
    function move(i, v) {
      heap[i] = v;
      pos[v] = i;
    }
    function rise(v) {
      let i = pos[v];
      while (i > 1 && activity[heap[i >> 1]] < activity[v]) {
        move(i, heap[i >> 1]);
        i >>= 1;
      }
      move(i, v);
    }
    function insert(v) {
      pos[v] = heap.length;
      heap.push(v);
      rise(v);
    }
    function top() {
      const v = heap[1],
        last = heap.pop();
      if (heap.length > 1) {
        let i = 1;
        while (i * 2 < heap.length) {
          let j = i * 2;
          if (j + 1 < heap.length && activity[heap[j + 1]] > activity[heap[j]])
            j++;
          if (activity[last] >= activity[heap[j]]) break;
          move(i, heap[j]);
          i = j;
        }
        move(i, last);
      }
      pos[v] = 0;
      return v;
    }
    for (let v = 1; v <= n; v++) {
      activity[v] = v <= preferred ? 1 : 0;
      insert(v);
    }
    let head = 0,
      increment = 1,
      conflicts = 0,
      restart = 100;
    function assign(lit, why) {
      const v = Math.abs(lit);
      value[v] = phase[v] = Math.sign(lit);
      reason[v] = why;
      level[v] = levels.length;
      trail.push(lit);
    }
    const val = (lit) => (lit > 0 ? value[lit] : -value[-lit]);
    function attach(id) {
      const c = clauses[id];
      if (c.length === 2) {
        binary[n + c[0]].push(c[1], id);
        binary[n + c[1]].push(c[0], id);
        return;
      }
      watches[n + c[0]].push(id);
      watches[n + c[1]].push(id);
    }
    for (let i = 0; i < clauses.length; i++) {
      const c = clauses[i];
      if (!c.length) return null;
      if (c.length > 1) attach(i);
      else if (val(c[0]) < 0) return null;
      else if (!val(c[0])) assign(c[0], i);
    }
    function propagate() {
      while (head < trail.length) {
        const falseLit = -trail[head++],
          list = watches[n + falseLit];
        const edges = binary[n + falseLit];
        for (let k = 0; k < edges.length; k += 2) {
          const implied = edges[k],
            status = val(implied);
          if (status < 0) return edges[k + 1];
          if (!status) assign(implied, edges[k + 1]);
        }
        for (let i = 0; i < list.length; ) {
          const id = list[i],
            c = clauses[id];
          if (c[0] === falseLit) [c[0], c[1]] = [c[1], c[0]];
          if (val(c[0]) > 0) {
            i++;
            continue;
          }
          let j = 2;
          while (j < c.length && val(c[j]) < 0) j++;
          if (j < c.length) {
            c[1] = c[j];
            c[j] = falseLit;
            watches[n + c[1]].push(id);
            list[i] = list[list.length - 1];
            list.pop();
            continue;
          }
          if (val(c[0]) < 0) return id;
          assign(c[0], id);
          i++;
        }
      }
      return -1;
    }
    function rewind(target) {
      while (levels.length > target) {
        const mark = levels.pop();
        while (trail.length > mark) {
          const v = Math.abs(trail.pop());
          value[v] = 0;
          if (!pos[v]) insert(v);
        }
      }
      head = trail.length;
    }
    while (true) {
      let id = propagate();
      if (id >= 0) {
        if (!levels.length) return null;
        if (++conflicts > limit) return undefined;
        let unresolved = 0,
          i = trail.length,
          pivot = 0;
        const learned = [0],
          touched = [];
        do {
          for (const lit of clauses[id]) {
            const v = Math.abs(lit);
            if (v === Math.abs(pivot) || seen[v] || !level[v]) continue;
            seen[v] = 1;
            touched.push(v);
            activity[v] += increment;
            if (pos[v]) rise(v);
            if (level[v] === levels.length) unresolved++;
            else learned.push(lit);
          }
          do {
            pivot = trail[--i];
          } while (!seen[Math.abs(pivot)]);
          id = reason[Math.abs(pivot)];
        } while (--unresolved);
        for (const v of touched) seen[v] = 0;
        learned[0] = -pivot;
        let target = 0;
        for (let j = 1; j < learned.length; j++)
          if (level[Math.abs(learned[j])] > target) {
            target = level[Math.abs(learned[j])];
            [learned[1], learned[j]] = [learned[j], learned[1]];
          }
        rewind(target);
        const why = clauses.push(learned) - 1;
        if (learned.length > 1) attach(why);
        assign(learned[0], why);
        increment /= 0.95;
        if (increment > 1e80) {
          for (let v = 1; v <= n; v++) activity[v] *= 1e-80;
          increment *= 1e-80;
        }
      } else {
        if (conflicts >= restart && levels.length) {
          rewind(0);
          restart = conflicts + 100 + Math.floor(Math.sqrt(conflicts));
          continue;
        }
        let v = 0;
        while (heap.length > 1 && !v) {
          const candidate = top();
          if (!value[candidate]) v = candidate;
        }
        if (!v) return value;
        levels.push(trail.length);
        assign(v * phase[v], -1);
      }
    }
  }
}
