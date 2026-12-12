// A minimal heads-up hold'em table for the demo: the page plays "nana", the demo's DD checks or calls.
// Shapes follow web/src/poker/Poker.tsx (PokerView). In memory only.
const RANKS = '23456789TJQKA';
const SUITS = 'shdc';
const NAMES = ['高牌', '一对', '两对', '三条', '顺子', '同花', '葫芦', '四条', '同花顺'];
const OTHER = {nana: 'dd', dd: 'nana'};
const START = 2000, SB = 10, BB = 20;
const pick = (xs) => xs[Math.floor(Math.random() * xs.length)];

function score5(cs) {
  const r = cs.map((c) => RANKS.indexOf(c[0])).sort((a, b) => b - a);
  const flush = cs.every((c) => c[1] === cs[0][1]);
  let straight = -1;
  if (new Set(r).size === 5) { if (r[0] - r[4] === 4) straight = r[0]; else if (r[0] === 12 && r[1] === 3) straight = 3; }
  const cnt = new Map();
  for (const x of r) cnt.set(x, (cnt.get(x) ?? 0) + 1);
  const g = [...cnt].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const ranks = g.map((x) => x[0]);
  if (straight >= 0 && flush) return [8, straight];
  if (g[0][1] === 4) return [7, ...ranks];
  if (g[0][1] === 3 && g[1][1] === 2) return [6, ...ranks];
  if (flush) return [5, ...r];
  if (straight >= 0) return [4, straight];
  if (g[0][1] === 3) return [3, ...ranks];
  if (g[0][1] === 2 && g[1][1] === 2) return [2, ...ranks];
  if (g[0][1] === 2) return [1, ...ranks];
  return [0, ...r];
}
const cmp = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] ?? -1) - (b[i] ?? -1); if (d) return d; } return 0; };
/** the best five of seven */
export function bestHand(seven) {
  let top = null;
  for (let i = 0; i < 7; i++) for (let j = i + 1; j < 7; j++) {
    const five = seven.filter((_, k) => k !== i && k !== j), s = score5(five);
    if (!top || cmp(s, top.score) > 0) top = {score: s, cards: five};
  }
  return {...top, name: NAMES[top.score[0]]};
}

export class PokerTable {
  constructor(now = Date.now()) {
    this.version = 1; this.match = null; this.talk = []; this.call = {state: 'idle'}; this.waiters = new Set(); this.timer = null;
    this.past = [
      {id: 'm-demo-1', startedAt: now - 9 * 864e5, endedAt: now - 9 * 864e5 + 50 * 60e3, hands: 60, winner: 'nana', endedEarly: true, stacks: {nana: 2310, dd: 1690}, startStack: START, said: 14},
      {id: 'm-demo-2', startedAt: now - 4 * 864e5, endedAt: now - 4 * 864e5 + 35 * 60e3, hands: 41, winner: 'dd', endedEarly: true, stacks: {nana: 1820, dd: 2180}, startStack: START, said: 9},
    ];
    this.ledger = {matches: 2, nana: 1, dd: 1, nanaNet: 310 - 180};
    this.start('dd');
    this.talk.push({who: 'dd', text: '你先。', at: now, hand: 1});
  }

  // ---- the view the page gets ----
  view() {
    const m = this.match;
    let match = null;
    if (m) {
      const h = m.hand;
      const hand = h && {no: h.no, button: h.button, street: h.street, board: h.board, pot: h.pot, bets: {...h.bets}, toAct: h.result ? null : h.toAct,
        hole: {nana: h.hole.nana, ...(h.shown ? {dd: h.hole.dd} : {})}, log: h.log, result: h.result,
        legal: !h.result && h.toAct === 'nana' ? this.legal('nana') : null};
      match = {matchId: m.matchId, blinds: {sb: SB, bb: BB}, stacks: {...m.stacks}, handNo: m.handNo, over: m.over, winner: m.winner, endedEarly: m.endedEarly,
        startStack: START, startedAt: m.startedAt, startedBy: m.startedBy, hand, results: m.results};
    }
    return {version: this.version, match, talk: this.talk, call: this.call, ledger: this.ledger, past: this.past};
  }
  changed() { this.version++; for (const w of this.waiters) w(); this.waiters.clear(); }
  /** long poll: resolve when the version moves past `since`, or after `ms` */
  wait(since, ms = 25000) {
    if (this.version > since) return Promise.resolve();
    return new Promise((res) => { const t = setTimeout(() => { this.waiters.delete(done); res(); }, ms); const done = () => { clearTimeout(t); res(); }; this.waiters.add(done); });
  }

  // ---- the match ----
  start(by = 'nana') {
    if (this.match && !this.match.over) throw Object.assign(new Error('MATCH_ON'), {status: 409});
    this.match = {matchId: `m-${Date.now().toString(36)}`, stacks: {nana: START, dd: START}, handNo: 0, over: false, winner: null, endedEarly: false,
      startedAt: Date.now(), startedBy: by, hand: null, results: []};
    this.talk = [];
    this.deal();
  }
  deal() {
    const m = this.match;
    if (!m || m.over) throw Object.assign(new Error('NO_MATCH'), {status: 409});
    if (m.hand && !m.hand.result) throw Object.assign(new Error('HAND_ON'), {status: 409});
    const deck = [...RANKS].flatMap((r) => [...SUITS].map((s) => r + s));
    for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    m.handNo++;
    const button = m.handNo % 2 ? 'nana' : 'dd';
    const h = m.hand = {no: m.handNo, button, street: 'preflop', board: [], pot: 0, bets: {nana: 0, dd: 0}, toAct: null,
      hole: {nana: [deck.pop(), deck.pop()], dd: [deck.pop(), deck.pop()]}, log: [], result: null, deck, acted: {nana: false, dd: false},
      contrib: {nana: 0, dd: 0}, lastRaise: BB, shown: false};
    this.put(button, Math.min(SB, m.stacks[button]), 'sb');
    this.put(OTHER[button], Math.min(BB, m.stacks[OTHER[button]]), 'bb');
    this.next(button);
  }
  put(who, n, action, extra = {}) {
    const m = this.match, h = m.hand;
    m.stacks[who] -= n; h.bets[who] += n; h.contrib[who] += n;
    h.log.push({street: h.street, who, action, ...(action !== 'check' && action !== 'fold' ? {amount: extra.to ?? n} : {}), ...(m.stacks[who] === 0 ? {allin: true} : {})});
  }
  needs(p) {
    const m = this.match, h = m.hand, o = OTHER[p], max = Math.max(h.bets.nana, h.bets.dd);
    return m.stacks[p] > 0 && (h.bets[p] < max || (!h.acted[p] && m.stacks[o] > 0));
  }
  legal(p) {
    const m = this.match, h = m.hand, o = OTHER[p], max = Math.max(h.bets.nana, h.bets.dd), toCall = max - h.bets[p];
    const maxTo = Math.min(h.bets[p] + m.stacks[p], h.bets[o] + m.stacks[o]);
    const minTo = Math.min(max + Math.max(h.lastRaise, BB), maxTo);
    return {fold: toCall > 0, check: toCall === 0, call: toCall > 0 ? Math.min(toCall, m.stacks[p]) : null, raise: maxTo > max ? {min: minTo, max: maxTo} : null};
  }
  /** the next to act after `p` moved (or `first` at the start of a round), else the round closes */
  next(first) {
    const h = this.match.hand;
    if (this.needs(first)) h.toAct = first;
    else if (this.needs(OTHER[first])) h.toAct = OTHER[first];
    else return this.closeRound();
    if (h.toAct === 'dd') this.ddSoon();
  }
  closeRound() {
    const m = this.match, h = m.hand;
    h.pot += h.bets.nana + h.bets.dd; h.bets = {nana: 0, dd: 0}; h.acted = {nana: false, dd: false}; h.lastRaise = BB; h.toAct = null;
    if (h.street === 'river') return this.showdown();
    h.street = h.street === 'preflop' ? 'flop' : h.street === 'flop' ? 'turn' : 'river';
    h.board.push(...h.deck.splice(-(h.street === 'flop' ? 3 : 1)));
    if (m.stacks.nana === 0 || m.stacks.dd === 0) return this.closeRound();   // all in: run the board out
    this.next(OTHER[h.button]);
  }
  showdown() {
    const m = this.match, h = m.hand;
    h.street = 'showdown'; h.shown = true;
    const best = {nana: bestHand([...h.hole.nana, ...h.board]), dd: bestHand([...h.hole.dd, ...h.board])};
    const c = cmp(best.nana.score, best.dd.score), winner = c > 0 ? 'nana' : c < 0 ? 'dd' : null;
    const got = winner ? {[winner]: h.pot, [OTHER[winner]]: 0} : {nana: Math.floor(h.pot / 2), dd: h.pot - Math.floor(h.pot / 2)};
    const hands = Object.fromEntries(['nana', 'dd'].map((w) => [w, {name: best[w].name, cards: best[w].cards, holeCards: h.hole[w]}]));
    this.finish({how: 'showdown', winner, won: h.pot, got, hands});
    if (Math.random() < 0.5) this.say('dd', winner === 'dd' ? pick(['看到了。', '这手我的。', '运气。']) : winner === 'nana' ? pick(['你的。', '打得好。', '下一手。']) : '一样大。分了。');
  }
  finish({how, winner, won, got, hands}) {
    const m = this.match, h = m.hand;
    for (const w of ['nana', 'dd']) m.stacks[w] += got[w] ?? 0;
    const net = {nana: (got.nana ?? 0) - h.contrib.nana, dd: (got.dd ?? 0) - h.contrib.dd};
    h.result = {how, winner, won, net, ...(hands ? {hands} : {})};
    h.toAct = null;
    m.results.push({no: h.no, how, winner, won});
    if (m.stacks.nana === 0 || m.stacks.dd === 0) this.end(false);
  }
  end(early = true) {
    const m = this.match;
    if (!m || m.over) return;
    if (early && m.hand && !m.hand.result) throw Object.assign(new Error('HAND_ON'), {status: 409});
    m.over = true; m.endedEarly = early;
    m.winner = m.stacks.nana > m.stacks.dd ? 'nana' : m.stacks.dd > m.stacks.nana ? 'dd' : null;
    this.past.push({id: m.matchId, startedAt: m.startedAt, endedAt: Date.now(), hands: m.handNo, winner: m.winner, endedEarly: early, stacks: {...m.stacks}, startStack: START,
      said: this.talk.length});
    this.ledger = {matches: this.ledger.matches + 1, nana: this.ledger.nana + (m.winner === 'nana' ? 1 : 0), dd: this.ledger.dd + (m.winner === 'dd' ? 1 : 0),
      nanaNet: this.ledger.nanaNet + m.stacks.nana - START};
  }

  // ---- moves ----
  act(p, action, amount) {
    const m = this.match, h = m?.hand;
    if (!h || h.result || m.over || h.toAct !== p) throw Object.assign(new Error('NOT_YOUR_TURN'), {status: 409});
    const L = this.legal(p), o = OTHER[p], max = Math.max(h.bets.nana, h.bets.dd);
    if (action === 'fold') {
      h.log.push({street: h.street, who: p, action: 'fold'});
      return this.finish({how: 'fold', winner: o, won: h.pot + h.bets.nana + h.bets.dd, got: {[o]: h.pot + h.bets.nana + h.bets.dd}});
    }
    if (action === 'check') {
      if (!L.check) throw Object.assign(new Error('CANNOT_CHECK'), {status: 400});
      h.log.push({street: h.street, who: p, action: 'check'});
    } else if (action === 'call') {
      if (L.call === null) throw Object.assign(new Error('NOTHING_TO_CALL'), {status: 400});
      this.put(p, L.call, 'call');
    } else if (action === 'raise' || action === 'bet') {
      const to = Number(amount);
      if (!L.raise || !Number.isFinite(to) || to < L.raise.min || to > L.raise.max) throw Object.assign(new Error('BAD_AMOUNT'), {status: 400});
      h.lastRaise = Math.max(h.lastRaise, to - max);
      this.put(p, to - h.bets[p], max === 0 ? 'bet' : 'raise', {to});
      h.acted[o] = false;
    } else throw Object.assign(new Error('BAD_ACTION'), {status: 400});
    h.acted[p] = true;
    this.next(o);
  }
  /** the demo's DD: thinks a moment, then checks or calls */
  ddSoon() {
    clearTimeout(this.timer);
    this.call = {state: 'calling', at: Date.now()};
    this.timer = setTimeout(() => {
      const h = this.match?.hand;
      this.call = {state: 'idle'};
      if (h && !h.result && h.toAct === 'dd') {
        const L = this.legal('dd');
        this.act('dd', L.check ? 'check' : 'call');
      }
      this.changed();
    }, 1100 + Math.random() * 900);
  }
  say(who, text) {
    const m = this.match;
    this.talk.push({who, text: String(text).slice(0, 300), at: Date.now(), hand: m ? m.handNo : 0});
  }

  /** POST /ui/api/poker/<op> */
  handle(op, body) {
    if (op === 'start') this.start('nana');
    else if (op === 'act') this.act('nana', body.action, body.amount);
    else if (op === 'next') this.deal();
    else if (op === 'end') this.end(true);
    else if (op === 'show') { if (this.match?.hand?.result?.how === 'fold') this.say('dd', pick(['看到了。原来是这个。', '记住了。'])); }
    else if (op === 'retry') { this.call = {state: 'idle'}; if (this.match?.hand && !this.match.hand.result && this.match.hand.toAct === 'dd') this.ddSoon(); }
    else if (op === 'say') {
      const t = String(body.text ?? '').trim();
      if (!t) throw Object.assign(new Error('EMPTY'), {status: 400});
      this.say('nana', t);
      setTimeout(() => { this.say('dd', pick(['嗯。', '专心打牌。', '我看着呢。', '你先出。', '吓不到我。'])); this.changed(); }, 1500);
    } else throw Object.assign(new Error('NOT_FOUND'), {status: 404});
    this.changed();
    return this.view();
  }
}
