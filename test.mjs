// test.mjs — Node test harness for BotArena's engine.
// Extracts the classic <script> block from game/index.html (the one with no `document`
// in scope, i.e. engine-only logic) and runs it in a vm context with `module` defined but
// `document` undefined, so only the engine half executes (UI half is guarded by
// `if (typeof document !== 'undefined')` inside index.html).
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

function extractScript(html) {
  // Find the classic <script> tag (exactly "<script>", no attributes) that opens the
  // engine+UI block, not any textual mention of "<script>" inside comments/strings.
  // Search starts after </style> so prose inside the architecture comment (which names
  // "<script>" literally) can never be mistaken for the real tag.
  const styleCloseIdx = html.indexOf('</style>');
  const searchFrom = styleCloseIdx === -1 ? 0 : styleCloseIdx + '</style>'.length;
  const openTag = '<script>';
  const openIdx = html.indexOf(openTag, searchFrom);
  if (openIdx === -1) throw new Error('No <script> tag found in game/index.html');
  const closeIdx = html.indexOf('</script>', openIdx);
  if (closeIdx === -1) throw new Error('No matching </script> tag found');
  return html.slice(openIdx + openTag.length, closeIdx);
}

const html = readFileSync(new URL('./game/index.html', import.meta.url), 'utf8');

// Guard: exactly one classic <script> tag (no src, no type=module) — per spec, single file.
// Strip <style>...</style> first: the architecture comment inside it mentions "<script>" in
// prose, which would otherwise be miscounted as a second tag.
const htmlOutsideStyle = html.replace(/<style[\s\S]*?<\/style>/, '');
const scriptTagCount = (htmlOutsideStyle.match(/<script(?:\s[^>]*)?>/g) || []).length;
assert.equal(scriptTagCount, 1, 'index.html must have exactly one <script> tag');

const code = extractScript(html);

const sandbox = { module: { exports: {} }, console };
vm.createContext(sandbox);
vm.runInContext(code, sandbox, { filename: 'game/index.html (extracted script)' });

const engine = sandbox.module.exports;
assert.ok(engine && typeof engine === 'object', 'engine did not export via module.exports (document must be undefined in vm; check UI guard)');

const {
  createOrders, BOTS, BOT_NAMES, runDuel, duelLogHash, playOnePlaying,
  runLeaderboard, runVersionComparison, ORDERS_TOTAL, START_CAPACITY, UNIT_COST,
} = engine;

let passed = 0, failed = 0;
function test(name, fn) {
  try {
    fn();
    console.log('  ok -', name);
    passed++;
  } catch (e) {
    console.log('  FAIL -', name, '\n      ', e.message);
    failed++;
  }
}

console.log('BotArena engine tests');
console.log('======================');

// ---- 30 orders, correct ranges ----
test('createOrders returns exactly 30 orders', () => {
  const orders = createOrders(1);
  assert.equal(orders.length, ORDERS_TOTAL);
  assert.equal(orders.length, 30);
});

test('order sizes are 1..5 and ceilings are 8..28', () => {
  for (const seed of [1, 2, 3, 42, 424242, 999999]) {
    const orders = createOrders(seed);
    for (const o of orders) {
      assert.ok(Number.isInteger(o.size) && o.size >= 1 && o.size <= 5, `size ${o.size} out of range`);
      assert.ok(Number.isInteger(o.ceiling) && o.ceiling >= 8 && o.ceiling <= 28, `ceiling ${o.ceiling} out of range`);
      assert.equal(o.cost, UNIT_COST * o.size);
    }
  }
});

// ---- determinism ----
test('same seed -> identical hash (determinism)', () => {
  const log1 = runDuel(BOTS['Sprint'], BOTS['Marge'], 777, 'Sprint', 'Marge');
  const log2 = runDuel(BOTS['Sprint'], BOTS['Marge'], 777, 'Sprint', 'Marge');
  assert.equal(duelLogHash(log1), duelLogHash(log2));
  assert.deepEqual(log1.orders, log2.orders);
});

test('different seed -> different hash (usually)', () => {
  const log1 = runDuel(BOTS['Sprint'], BOTS['Marge'], 1, 'Sprint', 'Marge');
  const log2 = runDuel(BOTS['Sprint'], BOTS['Marge'], 2, 'Sprint', 'Marge');
  assert.notEqual(duelLogHash(log1), duelLogHash(log2));
});

test('different bot pair, same seed -> different hash', () => {
  const log1 = runDuel(BOTS['Sprint'], BOTS['Marge'], 5, 'Sprint', 'Marge');
  const log2 = runDuel(BOTS['Taktik v1'], BOTS['Zufall-fix'], 5, 'Taktik v1', 'Zufall-fix');
  assert.notEqual(duelLogHash(log1), duelLogHash(log2));
});

// ---- capacity never negative ----
test('capacity never goes negative across all bots x many seeds', () => {
  for (const nameA of BOT_NAMES) {
    for (const nameB of BOT_NAMES) {
      if (nameA === nameB) continue;
      for (const seed of [1, 2, 3, 4, 5, 100, 424242]) {
        const log = runDuel(BOTS[nameA], BOTS[nameB], seed, nameA, nameB);
        for (const p of [log.playing1, log.playing2]) {
          for (const r of p.rows) {
            assert.ok(r.capA >= 0, `capA negative in ${nameA} vs ${nameB} seed ${seed}`);
            assert.ok(r.capB >= 0, `capB negative in ${nameA} vs ${nameB} seed ${seed}`);
          }
        }
      }
    }
  }
});

// ---- bid validity rule ----
test('a winning bid is always > cost, <= ceiling, and capacity sufficed', () => {
  for (const nameA of BOT_NAMES) {
    for (const nameB of BOT_NAMES) {
      if (nameA === nameB) continue;
      const log = runDuel(BOTS[nameA], BOTS[nameB], 42, nameA, nameB);
      for (const p of [log.playing1, log.playing2]) {
        let capA = START_CAPACITY, capB = START_CAPACITY;
        for (const r of p.rows) {
          if (r.winner === 'A') {
            assert.ok(r.bidA > r.cost, 'winning bidA must be > cost');
            assert.ok(r.bidA <= r.ceiling, 'winning bidA must be <= ceiling');
            assert.ok(capA >= r.size, 'capA must have sufficed');
            capA -= r.size;
          } else if (r.winner === 'B') {
            assert.ok(r.bidB > r.cost, 'winning bidB must be > cost');
            assert.ok(r.bidB <= r.ceiling, 'winning bidB must be <= ceiling');
            assert.ok(capB >= r.size, 'capB must have sufficed');
            capB -= r.size;
          }
        }
      }
    }
  }
});

// ---- winner earns bid - cost ----
test('winner profit equals bid - cost; score deltas match', () => {
  const log = runDuel(BOTS['Sprint'], BOTS['Marge'], 10, 'Sprint', 'Marge');
  for (const p of [log.playing1, log.playing2]) {
    let prevScoreA = 0, prevScoreB = 0;
    for (const r of p.rows) {
      if (r.winner === 'A') {
        assert.equal(r.profit, r.bidA - r.cost);
        assert.equal(r.scoreA, prevScoreA + r.profit);
        assert.equal(r.scoreB, prevScoreB);
      } else if (r.winner === 'B') {
        assert.equal(r.profit, r.bidB - r.cost);
        assert.equal(r.scoreB, prevScoreB + r.profit);
        assert.equal(r.scoreA, prevScoreA);
      } else {
        assert.equal(r.profit, 0);
        assert.equal(r.scoreA, prevScoreA);
        assert.equal(r.scoreB, prevScoreB);
      }
      prevScoreA = r.scoreA; prevScoreB = r.scoreB;
    }
  }
});

// ---- tie -> seat A wins ----
test('equal valid bids -> seat A wins the tie', () => {
  // Construct a synthetic scenario directly via playOnePlaying with two bots that always
  // bid the same fixed valid value.
  const orders = createOrders(1);
  const fixedBid = (state) => (state.capacityLeft >= state.size ? state.cost + 1 : null);
  const result = playOnePlaying(orders, fixedBid, fixedBid, 1, 1);
  let sawTie = false;
  for (const r of result.rows) {
    if (r.bidA !== null && r.bidB !== null && r.validA && r.validB && r.bidA === r.bidB) {
      sawTie = true;
      assert.equal(r.winner, 'A', 'tie must resolve to seat A');
    }
  }
  assert.ok(sawTie, 'expected at least one tie in this synthetic scenario');
});

// ---- two playings, seats swapped ----
test('the same 30-order sequence is replayed with seats swapped', () => {
  const log = runDuel(BOTS['Sprint'], BOTS['Taktik v1'], 99, 'Sprint', 'Taktik v1');
  // playing1 and playing2 must use the SAME underlying order sequence (same seed -> same orders).
  for (let i = 0; i < ORDERS_TOTAL; i++) {
    assert.equal(log.playing1.rows[i].size, log.playing2.rows[i].size);
    assert.equal(log.playing1.rows[i].ceiling, log.playing2.rows[i].ceiling);
    assert.equal(log.playing1.rows[i].cost, log.playing2.rows[i].cost);
  }
  // Playing 1: botA(Sprint) is seat A; Playing 2: botB(Taktik v1) is seat A (seats swapped).
  // We verify this indirectly: totalA sums p1.scoreA (Sprint as seat A) + p2.scoreB (Sprint as seat B).
  assert.equal(log.totalA, log.playing1.scoreA + log.playing2.scoreB);
  assert.equal(log.totalB, log.playing1.scoreB + log.playing2.scoreA);
});

test('higher total score wins the duel; equal totals draw', () => {
  const log = runDuel(BOTS['Sprint'], BOTS['Marge'], 123, 'Sprint', 'Marge');
  if (log.totalA > log.totalB) assert.equal(log.result, 'A');
  else if (log.totalB > log.totalA) assert.equal(log.result, 'B');
  else assert.equal(log.result, 'draw');

  // Mirror-image duel: same bot vs itself must always draw (symmetric by construction).
  const mirror = runDuel(BOTS['Sprint'], BOTS['Sprint'], 55, 'Sprint', 'Sprint');
  assert.equal(mirror.totalA, mirror.totalB);
  assert.equal(mirror.result, 'draw');
});

// ---- unfilled orders ----
test('no valid bid -> unfilled, nobody scores, nobody spends capacity', () => {
  const alwaysPass = () => null;
  const orders = createOrders(7);
  const result = playOnePlaying(orders, alwaysPass, alwaysPass, 7, 1);
  for (const r of result.rows) {
    assert.equal(r.winner, null);
    assert.equal(r.profit, 0);
  }
  assert.equal(result.capLeftA, START_CAPACITY);
  assert.equal(result.capLeftB, START_CAPACITY);
  assert.equal(result.scoreA, 0);
  assert.equal(result.scoreB, 0);
});

// ---- leaderboard totals consistent ----
test('leaderboard totals are internally consistent', () => {
  const rows = runLeaderboard(['Sprint', 'Marge', 'Taktik v1']);
  for (const r of rows) {
    assert.equal(r.points, r.w * 3 + r.d * 1);
    assert.ok(r.duels > 0);
    assert.ok(Math.abs(r.avgScore - r.totalScore / r.duels) < 1e-9);
  }
});

// ---- version comparison sanity ----
test('version comparison produces rows and changed-order diffs', () => {
  const { rows, changedOrders } = runVersionComparison('Taktik v1', 'Taktik v2');
  assert.ok(rows.length > 0);
  for (const r of rows) {
    assert.equal(r.diff, r.scoreY - r.scoreX);
  }
  assert.ok(Array.isArray(changedOrders));
});

console.log('======================');
console.log(`${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
