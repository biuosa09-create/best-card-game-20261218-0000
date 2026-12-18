// The Gilded Menagerie — a deck-building card duel against Madame Vesper,
// rival keeper of the travelling menagerie. Best of three rounds: draft a
// new card into your deck between rounds, spend energy, build a board of
// thorn / quartz / brass / velvet creatures, and bring the rival keeper's
// life to zero twice. Everything is drawn in canvas paths and synthesised
// in WebAudio; the game loads no images, fonts or network resources.

import { CARDS, CARD_BY_ID, DECK_RECIPE, FACTIONS } from './cards.js';
import { Sound } from './sound.js';

const W = 1280, H = 720;
const canvas = document.getElementById('stage');
const g = canvas.getContext('2d');

function fitCanvas() {
  const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
  canvas.style.width = `${Math.floor(W * scale)}px`;
  canvas.style.height = `${Math.floor(H * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

// ---------- deterministic RNG (mulberry32) ----------
const params = new URLSearchParams(location.search);
let rngState = (parseInt(params.get('seed') || '20261218', 10) >>> 0) || 1;
function rng() {
  rngState |= 0; rngState = (rngState + 0x6d2b79f5) | 0;
  let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const ri = (n) => Math.floor(rng() * n);
const pick = (arr) => arr[ri(arr.length)];
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = ri(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// ---------- persistent record ----------
const store = {
  get best() { try { return JSON.parse(localStorage.getItem('gilded-menagerie') || '{}'); } catch { return {}; } },
  save(v) { try { localStorage.setItem('gilded-menagerie', JSON.stringify(v)); } catch { /* private mode */ } },
};

// ---------- game state ----------
const DIFFICULTIES = {
  apprentice: { label: 'Apprentice', rivalLife: 22, rivalEnergy: 0, blurb: 'Madame Vesper goes gently. 22 rival life.' },
  keeper:     { label: 'Keeper',     rivalLife: 26, rivalEnergy: 0, blurb: 'A fair duel between keepers. 26 rival life.' },
  master:     { label: 'Master',     rivalLife: 30, rivalEnergy: 1, blurb: 'She holds nothing back: 30 life, +1 energy.' },
};
let uid = 1;
const S = {
  screen: 'title',           // title | play | draft | over
  difficulty: 'keeper',
  showHelp: false,
  paused: false,
  round: 1,
  pips: { you: 0, rival: 0 },
  turn: 'you',               // whose turn it is
  turnCount: 1,
  busy: false,               // AI is acting / animations lock input
  roundOver: false,          // set the moment a round is decided
  you: null, rival: null,    // keeper objects
  selectedHand: -1,
  selectedBoard: -1,         // index into your board, attacker chosen
  focusZone: 'hand',         // keyboard focus: hand | board | target
  focusIndex: 0,
  hover: null,               // {zone, index}
  log: [],
  floaters: [],
  particles: [],
  shake: 0,
  banner: null,              // {text, sub, until}
  draftChoices: [],
  stats: null,
  result: null,              // 'win' | 'loss'
  startedAt: 0,
  message: '',
  messageUntil: 0,
};

function makeKeeper(name, life) {
  return {
    name, life, maxLife: life, energy: 0, maxEnergy: 3,
    deck: [], hand: [], board: [], discard: [], playedThisTurn: 0,
  };
}
function makeInstance(defId) {
  const def = CARD_BY_ID[defId];
  return {
    uid: uid++, def, atk: def.atk, hp: def.hp, maxHp: def.hp,
    shield: def.kw.includes('aegis') ? 2 : 0,
    venom: 0, dazed: false, exhausted: true, bornAt: performance.now(),
  };
}
function buildDeck(extra) {
  return shuffle([...DECK_RECIPE, ...extra].map((id) => makeInstance(id)));
}
function logLine(text) {
  S.log.push(text);
  if (S.log.length > 9) S.log.shift();
}
function banner(text, sub = '') {
  S.banner = { text, sub, until: performance.now() + 1600 };
}
function say(text) {
  S.message = text;
  S.messageUntil = performance.now() + 2400;
}
function floater(x, y, text, color = '#ffd76a', size = 26) {
  S.floaters.push({ x, y, text, color, size, bornAt: performance.now() });
}
function burst(x, y, color, n = 16) {
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, sp = 40 + rng() * 160;
    S.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60,
      life: 0.7 + rng() * 0.5, bornAt: performance.now(), color, r: 2 + rng() * 3.5 });
  }
}

// ---------- match flow ----------
const drafted = { you: [], rival: [] };

function startMatch() {
  drafted.you = []; drafted.rival = [];
  S.pips = { you: 0, rival: 0 };
  S.round = 1;
  S.stats = { damageDealt: 0, damageTaken: 0, cardsPlayed: 0, creaturesLost: 0,
    creaturesSlain: 0, combos: 0, turns: 0, biggestHit: 0, tricksCast: 0 };
  S.startedAt = performance.now();
  S.result = null;
  startRound();
  banner('Round 1', 'First keeper to win two rounds takes the menagerie');
}

function startRound() {
  const diff = DIFFICULTIES[S.difficulty];
  S.you = makeKeeper('You, the Keeper', 26);
  S.rival = makeKeeper('Madame Vesper', diff.rivalLife);
  S.you.deck = buildDeck(drafted.you);
  S.rival.deck = buildDeck(drafted.rival);
  S.turnCount = 1;
  S.turn = 'you';
  S.busy = false;
  S.roundOver = false;
  S.selectedHand = -1; S.selectedBoard = -1; S.focusZone = 'hand'; S.focusIndex = 0;
  S.log = [];
  for (let i = 0; i < 4; i++) drawCard(S.you, true);
  for (let i = 0; i < 4; i++) drawCard(S.rival, true);
  S.screen = 'play';
  beginTurn(S.you, true);
  logLine(`Round ${S.round} begins. Your move, Keeper.`);
}

function drawCard(keeper, silent = false) {
  if (keeper.deck.length === 0) {
    // Fatigue: an empty deck bites its keeper.
    keeper.life -= 1;
    logLine(`${keeper.name} has no cards left and takes 1 fatigue.`);
    checkRoundEnd();
    return null;
  }
  const card = keeper.deck.pop();
  if (keeper.hand.length < 9) keeper.hand.push(card);
  else keeper.discard.push(card);
  if (!silent) Sound.draw();
  return card;
}

function factionAura(keeper, inst) {
  const kin = keeper.board.filter((c) => c.def.faction === inst.def.faction).length;
  return kin >= 2 ? 1 : 0;
}
const effAtk = (keeper, inst) => inst.atk + factionAura(keeper, inst);

function beginTurn(keeper, first = false) {
  keeper.maxEnergy = Math.min(3 + S.turnCount - 1, 8) +
    (keeper === S.rival ? DIFFICULTIES[S.difficulty].rivalEnergy : 0);
  keeper.energy = keeper.maxEnergy;
  keeper.playedThisTurn = 0;
  for (const c of keeper.board) {
    if (c.venom > 0) {
      damageCreature(keeper, c, c.venom, 'venom');
    }
  }
  cleanupBoard();
  for (const c of keeper.board) {
    c.exhausted = c.dazed;
    if (c.dazed) { c.dazed = false; logLine(`${c.def.name} shakes off its daze.`); }
  }
  if (!first) drawCard(keeper);
  if (keeper === S.you) { S.stats.turns++; Sound.turn(); }
}

function damageKeeper(keeper, amount, source) {
  if (amount <= 0) return;
  keeper.life -= amount;
  const pos = keeper === S.you ? { x: 116, y: 540 } : { x: 116, y: 80 };
  floater(pos.x, pos.y, `-${amount}`, '#ff7a6b', 32);
  burst(pos.x, pos.y + 20, '#ff7a6b', 14);
  S.shake = Math.max(S.shake, 6);
  if (keeper === S.rival) {
    S.stats.damageDealt += amount;
    S.stats.biggestHit = Math.max(S.stats.biggestHit, amount);
  } else S.stats.damageTaken += amount;
  Sound.hurt();
  logLine(`${source} hits ${keeper.name} for ${amount}.`);
}

function damageCreature(owner, inst, amount, source = '') {
  if (amount <= 0 || inst.hp <= 0) return;
  let left = amount;
  if (inst.shield > 0) {
    const absorbed = Math.min(inst.shield, left);
    inst.shield -= absorbed; left -= absorbed;
    Sound.shield();
    if (absorbed > 0) logLine(`${inst.def.name}'s aegis absorbs ${absorbed}.`);
  }
  inst.hp -= left;
  const pos = boardPos(owner, owner.board.indexOf(inst));
  if (pos) {
    floater(pos.x + 59, pos.y + 30, left > 0 ? `-${left}` : 'AEGIS', left > 0 ? '#ffb3a3' : '#a8e6ff', 24);
    burst(pos.x + 59, pos.y + 70, FACTIONS[inst.def.faction].light, 10);
  }
  if (source === 'venom' && left > 0) logLine(`Venom bites ${inst.def.name} for ${left}.`);
}

function cleanupBoard() {
  for (const keeper of [S.you, S.rival]) {
    const dead = keeper.board.filter((c) => c.hp <= 0);
    for (const c of dead) {
      const pos = boardPos(keeper, keeper.board.indexOf(c));
      if (pos) burst(pos.x + 59, pos.y + 80, FACTIONS[c.def.faction].main, 22);
      logLine(`${c.def.name} leaves the ring.`);
      if (keeper === S.rival) S.stats.creaturesSlain++; else S.stats.creaturesLost++;
      Sound.death();
    }
    keeper.board = keeper.board.filter((c) => c.hp > 0);
    keeper.discard.push(...dead);
  }
  if (S.selectedBoard >= S.you.board.length) S.selectedBoard = -1;
}

// Returns true when the round (and possibly the match) has ended.
function checkRoundEnd() {
  if (S.screen !== 'play' || S.roundOver) return S.roundOver;
  const youDead = S.you.life <= 0, rivalDead = S.rival.life <= 0;
  if (!youDead && !rivalDead) return false;
  S.roundOver = true;
  const winner = rivalDead && !youDead ? 'you' : youDead && !rivalDead ? 'rival'
    : (S.you.life >= S.rival.life ? 'you' : 'rival');
  S.pips[winner]++;
  S.busy = true;
  logLine(winner === 'you' ? 'Madame Vesper yields the round!' : 'You yield the round.');
  if (S.pips[winner] >= 2) {
    endMatch(winner === 'you' ? 'win' : 'loss');
  } else {
    banner(winner === 'you' ? 'Round won!' : 'Round lost',
      `Rounds ${S.pips.you} — ${S.pips.rival}. Draft a card for your deck.`);
    setTimeout(() => openDraft(), 1500);
  }
  return true;
}

function endMatch(result) {
  S.result = result;
  S.screen = 'over';
  S.busy = false;
  const score = computeScore();
  const rec = store.best;
  rec.matches = (rec.matches || 0) + 1;
  if (result === 'win') rec.wins = (rec.wins || 0) + 1;
  rec.bestScore = Math.max(rec.bestScore || 0, score);
  store.save(rec);
  if (result === 'win') { Sound.win(); for (let i = 0; i < 5; i++) burst(340 + i * 150, 220, ['#ffd76a', '#ff9ec4', '#a8e6ff', '#b7e6c2', '#e3ccff'][i], 26); }
  else Sound.lose();
}

function computeScore() {
  const st = S.stats;
  return Math.max(0, st.damageDealt * 40 + st.creaturesSlain * 120 + st.combos * 250 +
    S.pips.you * 800 + (S.result === 'win' ? 2000 : 0) + Math.max(0, S.you.life) * 15);
}

// ---------- playing cards ----------
function canPlay(keeper, inst) {
  if (inst.def.cost > keeper.energy) return 'Not enough energy.';
  if (!inst.def.trick && keeper.board.length >= 5) return 'Your side of the ring is full (5).';
  return null;
}

function playFromHand(keeper, handIndex) {
  const foe = keeper === S.you ? S.rival : S.you;
  const inst = keeper.hand[handIndex];
  if (!inst) return false;
  const problem = canPlay(keeper, inst);
  if (problem) { if (keeper === S.you) { say(problem); Sound.error(); } return false; }
  keeper.hand.splice(handIndex, 1);
  keeper.energy -= inst.def.cost;
  keeper.playedThisTurn++;
  if (keeper === S.you) {
    S.stats.cardsPlayed++;
    if (keeper.playedThisTurn === 3) {
      S.stats.combos++;
      keeper.energy += 1;
      banner('Combo chain!', 'Three cards in a turn: +1 energy, +250 score');
      Sound.combo(3);
      floater(640, 300, 'COMBO x3', '#ffd76a', 36);
    } else if (keeper.playedThisTurn > 3) {
      floater(640, 300, `CHAIN x${keeper.playedThisTurn}`, '#ffd76a', 30);
      Sound.combo(keeper.playedThisTurn);
    }
  }
  if (inst.def.trick) {
    resolveTrick(keeper, foe, inst);
    keeper.discard.push(inst);
    Sound.trick();
  } else {
    inst.exhausted = true; // creatures rest the turn they arrive
    inst.bornAt = performance.now();
    keeper.board.push(inst);
    Sound.play();
    logLine(`${keeper === S.you ? 'You play' : 'Vesper plays'} ${inst.def.name}.`);
    for (const kw of inst.def.kw) {
      if (kw === 'draw') { drawCard(keeper); logLine(`${inst.def.name} draws a card.`); }
      if (kw === 'surge') { keeper.energy += 1; logLine(`${inst.def.name} surges: +1 energy.`); }
      if (kw === 'mend') {
        const amt = inst.def.id === 'duchess-moths' ? 4 : 3;
        keeper.life = Math.min(keeper.maxLife + 6, keeper.life + amt);
        Sound.heal();
        logLine(`${inst.def.name} mends ${keeper.name} for ${amt}.`);
      }
      if (kw === 'daze' && foe.board.length) {
        const target = [...foe.board].sort((a, b) => effAtk(foe, b) - effAtk(foe, a))[0];
        target.dazed = true;
        logLine(`${inst.def.name} dazes ${target.def.name}.`);
        const pos = boardPos(foe, foe.board.indexOf(target));
        if (pos) floater(pos.x + 59, pos.y + 24, 'DAZED', '#e3ccff', 20);
      }
    }
    if (factionAura(keeper, inst) > 0) logLine(`${FACTIONS[inst.def.faction].label} synergy: +1 attack.`);
  }
  cleanupBoard();
  checkRoundEnd();
  return true;
}

function resolveTrick(keeper, foe, inst) {
  if (keeper === S.you) S.stats.tricksCast++;
  logLine(`${keeper === S.you ? 'You cast' : 'Vesper casts'} ${inst.def.name}.`);
  switch (inst.def.trick) {
    case 'ticket':
      drawCard(keeper); keeper.energy += 1; break;
    case 'spot': {
      if (foe.board.length) {
        const target = [...foe.board].sort((a, b) => (effAtk(foe, b) + b.hp) - (effAtk(foe, a) + a.hp))[0];
        damageCreature(foe, target, 3);
      } else damageKeeper(foe, 3, inst.def.name);
      break;
    }
    case 'lash':
      for (const c of [...foe.board]) damageCreature(foe, c, 2);
      break;
    case 'chime':
      keeper.life = Math.min(keeper.maxLife + 6, keeper.life + 6);
      Sound.heal(); drawCard(keeper); break;
    case 'fanfare':
      for (const c of keeper.board) { c.atk += 1; c.hp += 1; c.maxHp += 1; }
      floater(640, keeper === S.you ? 380 : 180, '+1 / +1', '#ffe3a3', 30);
      break;
    case 'finale':
      for (const c of [...foe.board]) damageCreature(foe, c, 4);
      damageKeeper(foe, 2, inst.def.name);
      S.shake = Math.max(S.shake, 10);
      break;
  }
}

// ---------- combat ----------
function legalTargets(attackerKeeper) {
  const foe = attackerKeeper === S.you ? S.rival : S.you;
  const guards = foe.board.filter((c) => c.def.kw.includes('guard'));
  return guards.length ? guards : [...foe.board, 'keeper'];
}

function attack(keeper, attacker, target) {
  const foe = keeper === S.you ? S.rival : S.you;
  if (attacker.exhausted) return false;
  attacker.exhausted = true;
  const power = effAtk(keeper, attacker);
  Sound.hit();
  S.shake = Math.max(S.shake, 4);
  if (target === 'keeper') {
    damageKeeper(foe, power, attacker.def.name);
    if (attacker.def.kw.includes('venom')) logLine('Venom needs a creature to bite; the keeper shrugs it off.');
  } else {
    const retaliation = effAtk(foe, target);
    damageCreature(foe, target, power);
    if (attacker.def.kw.includes('venom') && target.hp > 0) {
      target.venom = Math.max(target.venom, 1);
      logLine(`${target.def.name} is envenomed.`);
    }
    damageCreature(keeper, attacker, retaliation);
    if (target.def.kw.includes('venom') && attacker.hp > 0) attacker.venom = Math.max(attacker.venom, 1);
    logLine(`${attacker.def.name} (${power}) trades with ${target.def.name} (${retaliation}).`);
  }
  cleanupBoard();
  checkRoundEnd();
  return true;
}

function endPlayerTurn() {
  if (S.screen !== 'play' || S.turn !== 'you' || S.busy) return;
  S.selectedHand = -1; S.selectedBoard = -1;
  S.turn = 'rival';
  S.busy = true;
  banner("Madame Vesper's turn", '');
  logLine('You pass the ring to Madame Vesper.');
  setTimeout(() => rivalTurn(), 750);
}

// ---------- rival AI ----------
function rivalTurn() {
  if (S.screen !== 'play' || S.roundOver) { if (!S.roundOver) S.busy = false; return; }
  beginTurn(S.rival);
  if (checkRoundEnd()) return;
  const steps = [];
  // Play cards: best value first while energy lasts.
  steps.push(() => {
    let guard = 0;
    while (guard++ < 8) {
      const options = S.rival.hand
        .map((inst, i) => ({ inst, i, score: cardValue(S.rival, inst) + rng() * (S.difficulty === 'apprentice' ? 6 : 1.5) }))
        .filter((o) => !canPlay(S.rival, o.inst))
        .sort((a, b) => b.score - a.score);
      if (!options.length) break;
      const choice = S.difficulty === 'apprentice' && options.length > 1 && rng() < 0.35
        ? options[ri(options.length)] : options[0];
      if (!playFromHand(S.rival, choice.i)) break;
      if (S.screen !== 'play') return;
    }
  });
  // Attack with everything ready, one at a time for readability.
  steps.push(() => {
    const ready = S.rival.board.filter((c) => !c.exhausted);
    let i = 0;
    const next = () => {
      if (S.screen !== 'play' || S.roundOver || i >= ready.length) { finishRivalTurn(); return; }
      const attacker = ready[i++];
      if (attacker.hp > 0 && !attacker.exhausted && S.rival.board.includes(attacker)) {
        const target = chooseTarget(S.rival, attacker);
        if (target) attack(S.rival, attacker, target);
      }
      if (S.screen === 'play') setTimeout(next, 620);
    };
    next();
  });
  steps[0]();
  if (S.screen === 'play') setTimeout(() => steps[1](), 700);
  else S.busy = false;
}

function cardValue(keeper, inst) {
  const d = inst.def;
  if (d.trick) return { ticket: 4, spot: 6, lash: 6, chime: 6, fanfare: 3 + keeper.board.length * 2, finale: 11 }[d.trick] || 4;
  return d.atk * 1.4 + d.hp + d.kw.length * 1.6 - d.cost * 0.4;
}

function chooseTarget(keeper, attacker) {
  const foe = keeper === S.you ? S.rival : S.you;
  const targets = legalTargets(keeper);
  const power = effAtk(keeper, attacker);
  // Lethal first.
  if (targets.includes('keeper') && power >= foe.life) return 'keeper';
  // Favourable trades: kill without dying, prefer the biggest threat.
  const trades = targets.filter((t) => t !== 'keeper' && power >= t.hp + t.shield)
    .sort((a, b) => effAtk(foe, b) - effAtk(foe, a));
  if (trades.length && (S.difficulty !== 'apprentice' || rng() < 0.7)) {
    const safe = trades.filter((t) => effAtk(foe, t) < attacker.hp + attacker.shield);
    return safe[0] || trades[0];
  }
  // Otherwise press the keeper when allowed; guards must be answered.
  if (targets.includes('keeper')) {
    if (S.difficulty === 'apprentice' && foe.board.length && rng() < 0.4) return pick(foe.board);
    return 'keeper';
  }
  return [...targets].sort((a, b) => a.hp - b.hp)[0] || null;
}

function finishRivalTurn() {
  if (S.screen !== 'play' || S.roundOver) { if (!S.roundOver) S.busy = false; return; }
  S.turnCount++;
  S.turn = 'you';
  S.busy = false;
  beginTurn(S.you);
  if (checkRoundEnd()) return;
  banner('Your turn', `Energy ${S.you.energy}. Play cards, then attack.`);
  logLine(`Turn ${S.turnCount}: your move.`);
}

// ---------- draft between rounds ----------
function openDraft() {
  if (S.screen !== 'play') return;
  const pool = CARDS.filter((c) => c.rarity !== 'common' || rng() < 0.4);
  S.draftChoices = shuffle([...pool]).slice(0, 3);
  // The rival quietly drafts too, so her deck grows with yours.
  drafted.rival.push(pick(CARDS).id);
  S.screen = 'draft';
  S.busy = false;
  Sound.draft();
}
function chooseDraft(index) {
  const def = S.draftChoices[index];
  if (!def) return;
  drafted.you.push(def.id);
  S.round++;
  logLine(`You draft ${def.name} into your deck.`);
  startRound();
  banner(`Round ${S.round}`, `${def.name} joins your deck (${drafted.you.length} drafted)`);
}

// ---------- layout ----------
const BOARD_W = 122, BOARD_H = 156, HAND_W = 138, HAND_H = 192;
function boardPos(keeper, index) {
  if (index < 0) return null;
  const count = Math.max(keeper.board.length, 1);
  const totalW = count * BOARD_W + (count - 1) * 14;
  const x0 = 640 - totalW / 2;
  return { x: x0 + index * (BOARD_W + 14), y: keeper === S.rival ? 108 : 288, w: BOARD_W, h: BOARD_H };
}
function handPos(index, count) {
  const spread = Math.min(112, 760 / Math.max(count, 1));
  const totalW = (count - 1) * spread + HAND_W;
  const x0 = 640 - totalW / 2;
  const mid = (count - 1) / 2;
  const lift = Math.abs(index - mid) * 5;
  return { x: x0 + index * spread, y: 498 + lift, w: HAND_W, h: HAND_H, rot: (index - mid) * 0.045 };
}
function rivalHandPos(index, count) {
  const spread = Math.min(52, 420 / Math.max(count, 1));
  const totalW = (count - 1) * spread + 58;
  return { x: 640 - totalW / 2 + index * spread, y: 14, w: 58, h: 80, rot: (index - (count - 1) / 2) * 0.06 };
}

// ---------- drawing helpers ----------
function rr(x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
function text(str, x, y, size, color, align = 'center', weight = 'bold', font = 'Georgia, "Times New Roman", serif') {
  g.fillStyle = color;
  g.font = `${weight} ${size}px ${font}`;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillText(str, x, y);
}
function wrapText(str, x, y, maxW, lineH, size, color, align = 'center', maxLines = 4) {
  g.font = `${size}px Georgia, "Times New Roman", serif`;
  const words = str.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (g.measureText(trial).width > maxW && line) { lines.push(line); line = word; }
    else line = trial;
  }
  if (line) lines.push(line);
  lines.slice(0, maxLines).forEach((l, i) => text(l, x, y + i * lineH, size, color, align, 'normal'));
  return Math.min(lines.length, maxLines);
}
function ellipse(x, y, rx, ry, color) {
  g.fillStyle = color;
  g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill();
}
function poly(points, color) {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) g.lineTo(points[i][0], points[i][1]);
  g.closePath(); g.fill();
}
function circle(x, y, r, color) { ellipse(x, y, r, r, color); }

// Faction glyphs, drawn (never emoji): leaf, diamond, gear, mask.
function factionGlyph(faction, x, y, s, color) {
  g.save();
  g.translate(x, y);
  g.fillStyle = color; g.strokeStyle = color;
  if (faction === 'thorn') {
    g.beginPath();
    g.moveTo(0, -s); g.quadraticCurveTo(s, -s * 0.2, 0, s);
    g.quadraticCurveTo(-s, -s * 0.2, 0, -s); g.fill();
    g.lineWidth = 1.6; g.beginPath(); g.moveTo(0, -s * 0.8); g.lineTo(0, s * 0.9); g.stroke();
  } else if (faction === 'quartz') {
    poly([[0, -s], [s * 0.72, 0], [0, s], [-s * 0.72, 0]], color);
    poly([[0, -s * 0.45], [s * 0.34, 0], [0, s * 0.45], [-s * 0.34, 0]], 'rgba(255,255,255,0.55)');
  } else if (faction === 'brass') {
    for (let i = 0; i < 8; i++) {
      g.save(); g.rotate((i / 8) * Math.PI * 2);
      g.fillRect(-s * 0.16, -s, s * 0.32, s * 0.42); g.restore();
    }
    circle(0, 0, s * 0.62, color);
    circle(0, 0, s * 0.3, 'rgba(0,0,0,0.35)');
  } else {
    g.beginPath();
    g.moveTo(-s, -s * 0.3);
    g.quadraticCurveTo(0, -s * 1.05, s, -s * 0.3);
    g.quadraticCurveTo(s * 0.7, s * 0.75, 0, s * 0.55);
    g.quadraticCurveTo(-s * 0.7, s * 0.75, -s, -s * 0.3);
    g.fill();
    ellipse(-s * 0.38, -s * 0.12, s * 0.2, s * 0.13, 'rgba(0,0,0,0.55)');
    ellipse(s * 0.38, -s * 0.12, s * 0.2, s * 0.13, 'rgba(0,0,0,0.55)');
  }
  g.restore();
}

// ---------- procedural creature portraits ----------
// Each kind is a small painted silhouette with faction colours, drawn in a
// box centred at (0,0) roughly 90x70 units, scaled by the caller.
function paintCreature(kind, f, t) {
  const bob = Math.sin(t / 480 + kind.length) * 1.6;
  g.save();
  g.translate(0, bob);
  const eye = (x, y, r = 2.6) => { circle(x, y, r + 1.4, '#fff8e7'); circle(x, y, r, '#1c1026'); };
  switch (kind) {
    case 'cub': case 'badger': case 'mole': case 'ferret': {
      ellipse(0, 12, 34, 22, f.main);
      circle(-24, -8, 17, f.main);
      poly([[-38, -18], [-30, -32], [-22, -18]], f.dark);
      poly([[-20, -20], [-12, -32], [-6, -18]], f.dark);
      ellipse(-34, 0, 10, 7, f.light);
      circle(-42, -2, 3.4, f.ink);
      eye(-26, -12);
      if (kind === 'badger') poly([[-40, -20], [-30, -22], [-34, 4], [-42, 2]], '#fff8e7');
      if (kind === 'ferret') { ellipse(-25, -13, 15, 7, f.ink); eye(-29, -13, 2.2); eye(-19, -13, 2.2); }
      if (kind === 'mole') { ellipse(-40, 2, 7, 5, '#e8a0b4'); }
      g.strokeStyle = f.dark; g.lineWidth = 7; g.lineCap = 'round';
      g.beginPath(); g.moveTo(30, 16); g.quadraticCurveTo(48, 8, 44, -10); g.stroke();
      break;
    }
    case 'tortoise': case 'rhino': {
      ellipse(2, 10, 38, 24, f.main);
      g.strokeStyle = f.dark; g.lineWidth = 2.4;
      for (let i = -1; i <= 1; i++) { g.beginPath(); g.arc(2 + i * 18, 10, 13, 0, Math.PI * 2); g.stroke(); }
      circle(-38, 4, 11, f.light); eye(-41, 1);
      if (kind === 'rhino') poly([[-50, -2], [-38, -26], [-32, -2]], '#fff3d6');
      ellipse(-22, 32, 9, 6, f.dark); ellipse(26, 32, 9, 6, f.dark);
      break;
    }
    case 'sprite': case 'duchess': {
      ellipse(-26, -8, 24, 12, f.light); ellipse(26, -8, 24, 12, f.light);
      ellipse(-20, 14, 17, 9, f.main); ellipse(20, 14, 17, 9, f.main);
      ellipse(0, 8, 10, 24, f.dark);
      circle(0, -20, 11, f.light);
      eye(-4, -21, 2); eye(4, -21, 2);
      g.strokeStyle = f.dark; g.lineWidth = 2.4;
      g.beginPath(); g.moveTo(-4, -29); g.quadraticCurveTo(-16, -42, -22, -38); g.stroke();
      g.beginPath(); g.moveTo(4, -29); g.quadraticCurveTo(16, -42, 22, -38); g.stroke();
      circle(-22, -38, 3.4, f.main); circle(22, -38, 3.4, f.main);
      if (kind === 'duchess') poly([[-12, -32], [-6, -44], [0, -34], [6, -44], [12, -32]], '#e8b64c');
      break;
    }
    case 'moth': case 'bat': {
      const flap = Math.sin(t / 160) * 7;
      ellipse(-28, -6 - flap, 27, 13, f.main); ellipse(28, -6 - flap, 27, 13, f.main);
      ellipse(-22, 14, 18, 9, f.dark); ellipse(22, 14, 18, 9, f.dark);
      circle(-30, -8 - flap, 5, f.light); circle(30, -8 - flap, 5, f.light);
      ellipse(0, 4, 9, 20, f.ink);
      circle(0, -16, 9, f.dark); eye(-3.4, -17, 1.9); eye(3.4, -17, 1.9);
      if (kind === 'bat') { poly([[-8, -22], [-5, -34], [-1, -23]], f.dark); poly([[8, -22], [5, -34], [1, -23]], f.dark); }
      break;
    }
    case 'fern': {
      g.strokeStyle = f.main; g.lineWidth = 5; g.lineCap = 'round';
      for (let i = -3; i <= 3; i++) {
        g.beginPath(); g.moveTo(0, 34);
        g.quadraticCurveTo(i * 12, 2, i * 17, -26 - Math.abs(3 - Math.abs(i)) * 6); g.stroke();
        g.lineWidth = 2.6;
        for (let j = 1; j <= 4; j++) {
          const px = i * 17 * (j / 5), py = 30 - j * 14;
          g.beginPath(); g.moveTo(px, py); g.lineTo(px - 10, py - 5); g.stroke();
          g.beginPath(); g.moveTo(px, py); g.lineTo(px + 10, py - 5); g.stroke();
        }
        g.lineWidth = 5;
      }
      eye(-5, 18, 2.4); eye(5, 18, 2.4);
      break;
    }
    case 'stag': case 'orrery': {
      ellipse(0, 14, 34, 20, f.main);
      g.strokeStyle = f.dark; g.lineWidth = 6; g.lineCap = 'round';
      g.beginPath(); g.moveTo(-24, 2); g.lineTo(-34, -16); g.stroke();
      ellipse(-38, -20, 13, 10, f.main);
      eye(-42, -22, 2.2);
      g.lineWidth = 3.4; g.strokeStyle = kind === 'orrery' ? '#e8b64c' : f.dark;
      for (const s of [-1, 1]) {
        g.beginPath(); g.moveTo(-38 + s * 4, -28);
        g.quadraticCurveTo(-38 + s * 18, -44, -38 + s * 26, -52); g.stroke();
        g.beginPath(); g.moveTo(-38 + s * 12, -38); g.lineTo(-38 + s * 20, -46); g.stroke();
      }
      if (kind === 'orrery') {
        circle(-64, -52, 6, '#e3ccff'); circle(-12, -52, 4.6, '#a8e6ff');
        g.strokeStyle = 'rgba(232,182,76,0.6)'; g.lineWidth = 1.6;
        g.beginPath(); g.ellipse(-38, -46, 34, 10, -0.3, 0, Math.PI * 2); g.stroke();
      }
      g.lineWidth = 6; g.strokeStyle = f.dark;
      g.beginPath(); g.moveTo(-20, 30); g.lineTo(-20, 42); g.stroke();
      g.beginPath(); g.moveTo(22, 30); g.lineTo(22, 42); g.stroke();
      break;
    }
    case 'crab': case 'beetle': case 'spider': {
      ellipse(0, 8, 30, 21, f.main);
      g.strokeStyle = f.dark; g.lineWidth = 2.2;
      g.beginPath(); g.moveTo(-28, 0); g.quadraticCurveTo(0, -14, 28, 0); g.stroke();
      g.lineWidth = 4; g.lineCap = 'round';
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
        g.beginPath(); g.moveTo(s * 24, 12 + i * 7);
        g.quadraticCurveTo(s * 44, 8 + i * 10, s * 48, 26 + i * 6); g.stroke();
      }
      if (kind === 'crab') { circle(-40, -12, 12, f.main); circle(40, -12, 12, f.main);
        poly([[-40, -12], [-52, -24], [-34, -24]], f.dark); poly([[40, -12], [52, -24], [34, -24]], f.dark); }
      if (kind === 'beetle') { circle(0, -14, 12, f.dark);
        g.strokeStyle = '#e8b64c'; g.lineWidth = 3;
        g.beginPath(); g.arc(0, 6, 15, 0, Math.PI * 2); g.stroke();
        g.beginPath(); g.moveTo(0, -9); g.lineTo(0, 21); g.stroke(); }
      eye(-8, -4); eye(8, -4);
      break;
    }
    case 'fox': case 'panther': {
      ellipse(2, 14, 33, 19, f.main);
      circle(-28, -6, 16, f.main);
      poly([[-42, -14], [-38, -34], [-28, -18]], f.dark);
      poly([[-24, -18], [-16, -34], [-10, -16]], f.dark);
      poly([[-44, 2], [-28, -4], [-26, 10]], f.light);
      circle(-43, 1, 3, f.ink); eye(-30, -9);
      g.strokeStyle = f.main; g.lineWidth = 11; g.lineCap = 'round';
      g.beginPath(); g.moveTo(32, 16); g.quadraticCurveTo(54, 4, 48, -22); g.stroke();
      g.strokeStyle = f.light; g.lineWidth = 8;
      g.beginPath(); g.moveTo(50, -12); g.quadraticCurveTo(48, -20, 48, -22); g.stroke();
      break;
    }
    case 'bird': case 'owl': case 'peacock': {
      if (kind === 'peacock') {
        for (let i = -3; i <= 3; i++) {
          g.strokeStyle = f.main; g.lineWidth = 5; g.lineCap = 'round';
          g.beginPath(); g.moveTo(14, 24); g.quadraticCurveTo(14 + i * 12, -8, 14 + i * 16, -34); g.stroke();
          circle(14 + i * 16, -36, 6, f.light); circle(14 + i * 16, -36, 3, f.dark);
        }
      }
      ellipse(-6, 12, 24, 27, f.main);
      ellipse(-14, 14, 13, 19, f.dark);
      circle(-8, -20, 14, f.main);
      if (kind === 'owl') {
        circle(-14, -21, 7, '#fff8e7'); circle(-2, -21, 7, '#fff8e7');
        circle(-14, -21, 3.2, f.ink); circle(-2, -21, 3.2, f.ink);
        poly([[-11, -14], [-5, -14], [-8, -8]], '#e8b64c');
        poly([[-20, -30], [-16, -42], [-10, -31]], f.dark);
        poly([[0, -31], [4, -42], [6, -29]], f.dark);
      } else {
        poly([[-24, -18], [-38, -13], [-23, -9]], '#e8b64c');
        eye(-11, -23);
        g.strokeStyle = f.dark; g.lineWidth = 3;
        g.beginPath(); g.moveTo(-10, -33); g.quadraticCurveTo(-6, -44, 0, -46); g.stroke();
        circle(1, -46, 3.4, f.light);
      }
      break;
    }
    case 'serpent': {
      g.strokeStyle = f.main; g.lineWidth = 15; g.lineCap = 'round';
      g.beginPath(); g.moveTo(-42, 28);
      g.bezierCurveTo(-14, 34, -20, 2, 4, 4);
      g.bezierCurveTo(26, 6, 18, -22, 34, -28); g.stroke();
      g.strokeStyle = f.light; g.lineWidth = 4;
      g.beginPath(); g.moveTo(-40, 24); g.bezierCurveTo(-14, 29, -18, 0, 4, 0); g.stroke();
      ellipse(38, -29, 12, 9, f.main);
      eye(41, -32, 2.2);
      g.strokeStyle = '#e4572e'; g.lineWidth = 2.4;
      g.beginPath(); g.moveTo(49, -27); g.lineTo(58, -24); g.stroke();
      g.beginPath(); g.moveTo(58, -24); g.lineTo(62, -28); g.stroke();
      g.beginPath(); g.moveTo(58, -24); g.lineTo(63, -21); g.stroke();
      break;
    }
    case 'golem': {
      poly([[-26, 38], [-32, -6], [-14, -30], [16, -32], [32, -4], [26, 38]], f.main);
      poly([[-14, -30], [0, -12], [-26, 10], [-32, -6]], f.light);
      poly([[16, -32], [32, -4], [10, 14], [0, -12]], f.dark);
      circle(-8, -14, 4, '#a8e6ff'); circle(9, -14, 4, '#a8e6ff');
      g.strokeStyle = f.ink; g.lineWidth = 3;
      g.beginPath(); g.moveTo(-9, 4); g.lineTo(10, 4); g.stroke();
      circle(0, 22, 7, f.light); circle(0, 22, 3.6, '#a8e6ff');
      break;
    }
    case 'ticket': {
      g.save(); g.rotate(-0.16);
      rr(-42, -20, 84, 42, 7); g.fillStyle = f.light; g.fill();
      g.strokeStyle = f.dark; g.lineWidth = 2.4; g.stroke();
      g.setLineDash([4, 4]); g.beginPath(); g.moveTo(18, -20); g.lineTo(18, 22); g.stroke(); g.setLineDash([]);
      text('ADMIT', -13, -6, 13, f.ink); text('ONE', -13, 10, 13, f.ink);
      factionGlyph('brass', 30, 1, 9, f.dark);
      g.restore();
      break;
    }
    case 'spot': {
      poly([[-8, -40], [8, -40], [34, 38], [-34, 38]], 'rgba(255,231,160,0.75)');
      ellipse(0, 38, 34, 8, 'rgba(255,231,160,0.9)');
      circle(0, 26, 9, f.main); eye(-3, 24, 1.8); eye(3, 24, 1.8);
      break;
    }
    case 'lash': {
      g.strokeStyle = f.main; g.lineWidth = 6; g.lineCap = 'round';
      g.beginPath(); g.moveTo(-44, 30); g.bezierCurveTo(-10, -34, 26, 26, 46, -30); g.stroke();
      for (let i = 0; i < 7; i++) {
        const x = -38 + i * 13, y = 22 - Math.sin(i * 1.1) * 24;
        poly([[x, y], [x + 4, y - 13], [x + 9, y]], f.dark);
      }
      break;
    }
    case 'chime': {
      g.strokeStyle = f.dark; g.lineWidth = 3;
      g.beginPath(); g.moveTo(-34, -34); g.lineTo(34, -34); g.stroke();
      for (let i = -2; i <= 2; i++) {
        const len = 34 + (2 - Math.abs(i)) * 9;
        g.beginPath(); g.moveTo(i * 15, -34); g.lineTo(i * 15, -34 + len); g.stroke();
        poly([[i * 15, -34 + len], [i * 15 + 7, -18 + len], [i * 15, -4 + len], [i * 15 - 7, -18 + len]], f.main);
      }
      break;
    }
    case 'fanfare': {
      poly([[-40, -6], [26, -22], [26, 22], [-40, 8]], f.main);
      ellipse(28, 0, 8, 24, f.light);
      g.fillStyle = f.dark; g.fillRect(-46, -4, 10, 12);
      circle(-16, -14, 5, f.dark); circle(-2, -16, 5, f.dark); circle(12, -18, 5, f.dark);
      g.strokeStyle = f.light; g.lineWidth = 3;
      for (const dy of [-26, 0, 26]) { g.beginPath(); g.arc(44, dy * 0.6, 10, -0.9, 0.9); g.stroke(); }
      break;
    }
    case 'finale': {
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        g.strokeStyle = ['#ffd76a', '#ff9ec4', '#a8e6ff'][i % 3];
        g.lineWidth = 3.4; g.lineCap = 'round';
        g.beginPath(); g.moveTo(Math.cos(a) * 12, Math.sin(a) * 12);
        g.lineTo(Math.cos(a) * 42, Math.sin(a) * 42); g.stroke();
        circle(Math.cos(a) * 46, Math.sin(a) * 46, 3.2, g.strokeStyle);
      }
      circle(0, 0, 9, '#fff3d6');
      break;
    }
    default: {
      ellipse(0, 8, 30, 24, f.main); eye(-9, -2); eye(9, -2);
    }
  }
  g.restore();
}

// Keeper portraits: you (young keeper, brass key) and Madame Vesper (mask).
function paintKeeper(who, x, y, s, t) {
  g.save();
  g.translate(x, y); g.scale(s, s);
  const bob = Math.sin(t / 620 + (who === 'rival' ? 2 : 0)) * 1.4;
  g.translate(0, bob);
  if (who === 'rival') {
    poly([[-30, 52], [-20, 6], [20, 6], [30, 52]], '#4a1e5c');       // gown
    poly([[-20, 6], [0, 30], [20, 6], [12, -2], [-12, -2]], '#7d2447');
    circle(0, -22, 19, '#f2c9a4');                                    // face
    g.fillStyle = '#2c1450';                                          // hair
    g.beginPath(); g.arc(0, -26, 21, Math.PI * 0.95, Math.PI * 2.05); g.fill();
    ellipse(-20, -8, 7, 20, '#2c1450'); ellipse(20, -8, 7, 20, '#2c1450');
    circle(0, -48, 8, '#2c1450');
    factionGlyph('velvet', 0, -24, 15, '#e8b64c');                    // mask
    g.strokeStyle = '#8a2b4a'; g.lineWidth = 2.4;                     // lips
    g.beginPath(); g.arc(0, -9, 5, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
    circle(-17, -14, 3, '#e8b64c'); circle(17, -14, 3, '#e8b64c');    // earrings
  } else {
    poly([[-30, 52], [-20, 6], [20, 6], [30, 52]], '#1d5c31');       // coat
    poly([[-20, 6], [0, 30], [20, 6], [12, -2], [-12, -2]], '#e8b64c');
    circle(0, -22, 19, '#e8b088');
    g.fillStyle = '#5b3a1e';
    g.beginPath(); g.arc(0, -27, 20, Math.PI * 1.02, Math.PI * 1.98); g.fill();
    ellipse(0, -40, 27, 6, '#2f6b3a');                                // hat brim
    rr(-16, -58, 32, 20, 5); g.fillStyle = '#2f6b3a'; g.fill();
    g.fillStyle = '#e8b64c'; g.fillRect(-16, -44, 32, 5);
    circle(-7, -22, 2.6, '#1c1026'); circle(7, -22, 2.6, '#1c1026');
    g.strokeStyle = '#7a4a2b'; g.lineWidth = 2.4;
    g.beginPath(); g.arc(0, -14, 6, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
    // the brass menagerie key on a cord
    g.strokeStyle = '#3d2703'; g.lineWidth = 1.8;
    g.beginPath(); g.moveTo(-8, 2); g.quadraticCurveTo(0, 16, 8, 2); g.stroke();
    circle(0, 20, 5, 'none');
    g.strokeStyle = '#e8b64c'; g.lineWidth = 3;
    g.beginPath(); g.arc(0, 20, 5, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(0, 25); g.lineTo(0, 36); g.stroke();
    g.beginPath(); g.moveTo(0, 32); g.lineTo(6, 32); g.stroke();
  }
  g.restore();
}

// ---------- card rendering ----------
const RARITY_FRAME = { common: '#b8a88a', rare: '#7fb2e5', epic: '#c792ff', legendary: '#ffd76a' };

function drawCardFace(x, y, w, h, inst, opts = {}) {
  const def = inst.def || inst;
  const f = FACTIONS[def.faction];
  const t = performance.now();
  g.save();
  if (opts.rot) { g.translate(x + w / 2, y + h / 2); g.rotate(opts.rot); g.translate(-w / 2, -h / 2); x = 0; y = 0; }
  // shadow + frame
  g.shadowColor = 'rgba(0,0,0,0.55)'; g.shadowBlur = opts.glow ? 22 : 10; g.shadowOffsetY = 5;
  rr(x, y, w, h, 12);
  const grad = g.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, f.dark); grad.addColorStop(1, f.ink);
  g.fillStyle = grad; g.fill();
  g.shadowBlur = 0; g.shadowOffsetY = 0;
  g.lineWidth = opts.glow ? 4 : 2.6;
  g.strokeStyle = opts.glow ? '#ffd76a' : RARITY_FRAME[def.rarity];
  rr(x + 1.5, y + 1.5, w - 3, h - 3, 11); g.stroke();
  g.lineWidth = 1.2; g.strokeStyle = 'rgba(255,243,214,0.35)';
  rr(x + 6, y + 6, w - 12, h - 12, 8); g.stroke();
  // name banner
  let nameSize = w > 150 ? 16 : w > 125 ? 13.5 : 11.5;
  g.font = `bold ${nameSize}px Georgia, "Times New Roman", serif`;
  while (g.measureText(def.name).width > w - 46 && nameSize > 8.5) {
    nameSize -= 0.5;
    g.font = `bold ${nameSize}px Georgia, "Times New Roman", serif`;
  }
  rr(x + 7, y + 7, w - 14, nameSize + 11, 6);
  g.fillStyle = 'rgba(16,8,28,0.72)'; g.fill();
  text(def.name, x + w / 2 + 11, y + 8 + (nameSize + 11) / 2, nameSize, '#fff3d6');
  // cost gem
  circle(x + 17, y + 19, 13, '#2a7fd4');
  circle(x + 13, y + 15, 4.5, 'rgba(255,255,255,0.65)');
  g.lineWidth = 2; g.strokeStyle = '#bfe0ff';
  g.beginPath(); g.arc(x + 17, y + 19, 13, 0, Math.PI * 2); g.stroke();
  text(String(def.cost), x + 17, y + 20, 16, '#ffffff');
  // art window
  const ax = x + 9, ay = y + nameSize + 24, aw = w - 18, ah = h * (h < 135 ? 0.52 : 0.37);
  rr(ax, ay, aw, ah, 7);
  const sky = g.createLinearGradient(ax, ay, ax, ay + ah);
  sky.addColorStop(0, f.light); sky.addColorStop(0.65, f.main); sky.addColorStop(1, f.dark);
  g.fillStyle = sky; g.fill();
  g.save();
  rr(ax, ay, aw, ah, 7); g.clip();
  // arch + floor in the art window
  g.fillStyle = 'rgba(255,255,255,0.16)';
  g.beginPath(); g.ellipse(ax + aw / 2, ay + ah * 0.42, aw * 0.36, ah * 0.44, 0, 0, Math.PI * 2); g.fill();
  ellipse(ax + aw / 2, ay + ah + 6, aw * 0.55, ah * 0.22, 'rgba(0,0,0,0.28)');
  for (let i = 0; i < 5; i++) circle(ax + 12 + i * (aw - 24) / 4, ay + 10 + (i % 2) * 5, 2.2, 'rgba(255,243,214,0.85)');
  g.translate(ax + aw / 2, ay + ah / 2 + 4);
  const cs = Math.min(aw, ah) / 118;
  g.scale(cs, cs);
  paintCreature(def.kind, f, t + (inst.uid || 0) * 137);
  g.restore();
  g.lineWidth = 1.6; g.strokeStyle = 'rgba(16,8,28,0.6)';
  rr(ax, ay, aw, ah, 7); g.stroke();
  // faction + rarity line
  const ly = ay + ah + 12;
  if (h >= 135) {
    factionGlyph(def.faction, x + 18, ly, 8, f.light);
    text(`${f.label} · ${def.rarity}${def.trick ? ' trick' : ''}`, x + 30, ly, 11, f.light, 'left', 'normal');
    // rules text, kept clear of the attack/health badges
    const textSize = w > 150 ? 12.5 : 10.5;
    wrapText(def.text, x + w / 2, ly + 14, w - 20, textSize + 3, textSize, '#f5ead2', 'center', h > 200 ? 4 : 3);
  }
  // attack / health badges (creatures) or trick star
  if (!def.trick) {
    const atk = opts.atk ?? def.atk;
    const hp = opts.hp ?? def.hp;
    poly([[x + 8, y + h - 30], [x + 34, y + h - 30], [x + 29, y + h - 6], [x + 13, y + h - 6]], '#c0392b');
    text(String(atk), x + 21, y + h - 17, 17, '#ffffff');
    text('ATK', x + 21, y + h - 33, 8, '#ffb3a3');
    const hurt = hp < def.hp;
    poly([[x + w - 34, y + h - 30], [x + w - 8, y + h - 30], [x + w - 13, y + h - 6], [x + w - 29, y + h - 6]], hurt ? '#8e2f1d' : '#27713c');
    text(String(hp), x + w - 21, y + h - 17, 17, hurt ? '#ffd0c2' : '#ffffff');
    text('HP', x + w - 21, y + h - 33, 8, '#b7e6c2');
  } else {
    text('TRICK', x + w / 2, y + h - 16, 12, '#ffd76a');
  }
  // status ribbons
  if (opts.status) {
    let sx = x + w - 10;
    for (const [label, color] of opts.status) {
      g.font = 'bold 10px Georgia, serif';
      const tw = g.measureText(label).width + 12;
      sx -= tw;
      rr(sx, y + nameSize + 26, tw, 16, 8);
      g.fillStyle = color; g.fill();
      text(label, sx + tw / 2, y + nameSize + 34.5, 10, '#160a24');
      sx -= 4;
    }
  }
  if (opts.dim) { rr(x, y, w, h, 12); g.fillStyle = 'rgba(10,4,20,0.45)'; g.fill(); }
  if (opts.ready) {
    g.lineWidth = 3; g.strokeStyle = `rgba(140,255,170,${0.65 + Math.sin(t / 220) * 0.3})`;
    rr(x - 3, y - 3, w + 6, h + 6, 14); g.stroke();
  }
  if (opts.targetable) {
    g.lineWidth = 3.4; g.strokeStyle = `rgba(255,122,107,${0.7 + Math.sin(t / 180) * 0.3})`;
    rr(x - 4, y - 4, w + 8, h + 8, 14); g.stroke();
  }
  g.restore();
}

function drawCardBack(x, y, w, h, rot = 0) {
  g.save();
  g.translate(x + w / 2, y + h / 2); g.rotate(rot); g.translate(-w / 2, -h / 2);
  g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 8; g.shadowOffsetY = 4;
  rr(0, 0, w, h, 9);
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#4a1e5c'); grad.addColorStop(1, '#24103a');
  g.fillStyle = grad; g.fill();
  g.shadowBlur = 0; g.shadowOffsetY = 0;
  g.lineWidth = 2.4; g.strokeStyle = '#e8b64c';
  rr(2, 2, w - 4, h - 4, 8); g.stroke();
  g.lineWidth = 1.2; g.strokeStyle = 'rgba(232,182,76,0.5)';
  rr(7, 7, w - 14, h - 14, 6); g.stroke();
  // gilded diamond + keyhole motif
  poly([[w / 2, h * 0.2], [w * 0.72, h / 2], [w / 2, h * 0.8], [w * 0.28, h / 2]], 'rgba(232,182,76,0.22)');
  g.strokeStyle = '#e8b64c'; g.lineWidth = 2;
  g.beginPath();
  g.moveTo(w / 2, h * 0.2); g.lineTo(w * 0.72, h / 2); g.lineTo(w / 2, h * 0.8); g.lineTo(w * 0.28, h / 2);
  g.closePath(); g.stroke();
  circle(w / 2, h / 2 - 4, 5, '#e8b64c');
  g.fillStyle = '#e8b64c'; g.fillRect(w / 2 - 2, h / 2, 4, 10);
  g.restore();
}

// ---------- background: the menagerie ring ----------
function drawBackground(t) {
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#24103a'); grad.addColorStop(0.55, '#33164a'); grad.addColorStop(1, '#180b28');
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  // grand arch
  g.strokeStyle = 'rgba(232,182,76,0.35)'; g.lineWidth = 5;
  g.beginPath(); g.ellipse(640, 760, 560, 700, 0, Math.PI, Math.PI * 2); g.stroke();
  g.strokeStyle = 'rgba(232,182,76,0.16)'; g.lineWidth = 2.4;
  g.beginPath(); g.ellipse(640, 760, 520, 655, 0, Math.PI, Math.PI * 2); g.stroke();
  // curtains
  for (const side of [0, 1]) {
    const x0 = side ? W : 0, dir = side ? -1 : 1;
    for (let i = 0; i < 5; i++) {
      g.fillStyle = i % 2 ? '#5c1a38' : '#7d2447';
      g.beginPath();
      g.moveTo(x0 + dir * i * 17, 0);
      g.quadraticCurveTo(x0 + dir * (i * 17 + 26), H * 0.45, x0 + dir * (i * 17 + 8), H);
      g.lineTo(x0 + dir * (i * 17 + 26), H);
      g.quadraticCurveTo(x0 + dir * (i * 17 + 40), H * 0.45, x0 + dir * (i * 17 + 17), 0);
      g.closePath(); g.fill();
    }
    g.fillStyle = '#e8b64c'; g.fillRect(side ? W - 92 : 84, 0, 8, H);
  }
  // bunting + string lights
  for (let row = 0; row < 2; row++) {
    const yBase = 26 + row * 44;
    g.strokeStyle = 'rgba(255,243,214,0.35)'; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(110, yBase);
    g.quadraticCurveTo(640, yBase + 74, 1170, yBase); g.stroke();
    for (let i = 0; i <= 16; i++) {
      const u = i / 16;
      const x = 110 + u * 1060;
      const y = yBase + Math.sin(u * Math.PI) * 38;
      const colors = ['#ffd76a', '#ff9ec4', '#a8e6ff', '#b7e6c2'];
      const tw = 0.65 + Math.sin(t / 300 + i * 1.7 + row * 3) * 0.35;
      circle(x, y + 7, 4.6, colors[(i + row) % 4]);
      g.globalAlpha = 0.25 * tw;
      circle(x, y + 7, 10, colors[(i + row) % 4]);
      g.globalAlpha = 1;
    }
  }
  // the ring carpet
  ellipse(640, 400, 430, 300, 'rgba(70,32,92,0.55)');
  ellipse(640, 400, 395, 268, 'rgba(92,42,112,0.5)');
  g.strokeStyle = 'rgba(232,182,76,0.4)'; g.lineWidth = 3;
  g.beginPath(); g.ellipse(640, 400, 430, 300, 0, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = 'rgba(232,182,76,0.18)'; g.lineWidth = 1.6;
  g.beginPath(); g.ellipse(640, 400, 360, 238, 0, 0, Math.PI * 2); g.stroke();
  // divider rope between the two boards (not on the title screen)
  if (S.screen !== 'title') {
    g.strokeStyle = 'rgba(232,182,76,0.55)'; g.lineWidth = 2.4; g.setLineDash([9, 7]);
    g.beginPath(); g.moveTo(300, 276); g.lineTo(980, 276); g.stroke(); g.setLineDash([]);
    text('THE RING', 640, 276, 12, 'rgba(255,231,160,0.85)');
  }
  // drifting motes
  for (let i = 0; i < 26; i++) {
    const x = (i * 197 + Math.sin(t / 900 + i) * 22) % W;
    const y = (i * 131 + (t / 40 + i * 37) % H) % H;
    g.globalAlpha = 0.12 + (i % 5) * 0.03;
    circle(x, y, 2 + (i % 3), '#ffe7a0');
  }
  g.globalAlpha = 1;
}

// ---------- buttons ----------
let buttons = [];
function button(x, y, w, h, label, action, opts = {}) {
  buttons.push({ x, y, w, h, action });
  const hovered = mouse.x >= x && mouse.x <= x + w && mouse.y >= y && mouse.y <= y + h;
  g.save();
  if (opts.disabled) g.globalAlpha = 0.45;
  g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 8; g.shadowOffsetY = 3;
  rr(x, y, w, h, 12);
  const grad = g.createLinearGradient(x, y, x, y + h);
  if (opts.primary) { grad.addColorStop(0, hovered ? '#f2c95c' : '#e8b64c'); grad.addColorStop(1, '#b57f1e'); }
  else { grad.addColorStop(0, hovered ? '#5c2a72' : '#47205c'); grad.addColorStop(1, '#2c1440'); }
  g.fillStyle = grad; g.fill();
  g.shadowBlur = 0; g.shadowOffsetY = 0;
  g.lineWidth = 2; g.strokeStyle = opts.primary ? '#ffe7a0' : 'rgba(232,182,76,0.65)';
  rr(x + 1, y + 1, w - 2, h - 2, 11); g.stroke();
  text(label, x + w / 2, y + h / 2 + 1, opts.size || 17, opts.primary ? '#2c1a03' : '#fff3d6');
  g.restore();
  return hovered;
}
function panel(x, y, w, h, fill = 'rgba(24,11,40,0.82)') {
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 14; g.shadowOffsetY = 5;
  rr(x, y, w, h, 16); g.fillStyle = fill; g.fill();
  g.shadowBlur = 0; g.shadowOffsetY = 0;
  g.lineWidth = 2; g.strokeStyle = 'rgba(232,182,76,0.55)';
  rr(x + 1, y + 1, w - 2, h - 2, 15); g.stroke();
  g.restore();
}

// ---------- play screen ----------
function statusList(inst) {
  const out = [];
  if (inst.shield > 0) out.push([`AEGIS ${inst.shield}`, '#a8e6ff']);
  if (inst.venom > 0) out.push(['VENOM', '#b7e6c2']);
  if (inst.dazed) out.push(['DAZED', '#e3ccff']);
  if (inst.def.kw.includes('guard')) out.push(['GUARD', '#ffe3a3']);
  return out;
}

function drawKeeperPlate(keeper, who, x, y, t) {
  const active = S.turn === who && S.screen === 'play';
  panel(x, y, 204, 118, active ? 'rgba(58,30,20,0.9)' : 'rgba(24,11,40,0.85)');
  if (active) {
    g.lineWidth = 2.6; g.strokeStyle = `rgba(255,215,106,${0.6 + Math.sin(t / 240) * 0.35})`;
    rr(x - 2, y - 2, 208, 122, 17); g.stroke();
  }
  paintKeeper(who, x + 46, y + 62, 0.92, t);
  text(who === 'rival' ? 'Madame Vesper' : 'You, the Keeper', x + 128, y + 22, 16.5, '#fff3d6');
  text(who === 'rival' ? 'rival keeper' : DIFFICULTIES[S.difficulty].label + ' duel', x + 128, y + 42, 12, '#cbb8e8', 'center', 'normal');
  // life heart + bar
  const lx = x + 92, ly = y + 66;
  g.fillStyle = '#e4572e';
  g.beginPath();
  g.moveTo(lx, ly + 10);
  g.bezierCurveTo(lx - 16, ly - 4, lx - 8, ly - 16, lx, ly - 7);
  g.bezierCurveTo(lx + 8, ly - 16, lx + 16, ly - 4, lx, ly + 10);
  g.fill();
  text(`${Math.max(0, keeper.life)}`, lx, ly - 1, 15, '#ffffff');
  const bw = 74;
  rr(lx + 18, ly - 8, bw, 13, 6); g.fillStyle = 'rgba(0,0,0,0.55)'; g.fill();
  const frac = Math.max(0, Math.min(1, keeper.life / keeper.maxLife));
  if (frac > 0) { rr(lx + 19, ly - 7, (bw - 2) * frac, 11, 5); g.fillStyle = frac > 0.35 ? '#5fc46a' : '#e4572e'; g.fill(); }
  text(`life / ${keeper.maxLife}`, lx + 18 + bw / 2, ly + 15, 10.5, '#cbb8e8', 'center', 'normal');
  // energy gems + deck count
  for (let i = 0; i < keeper.maxEnergy; i++) {
    const gx = x + 88 + i * 12, gy = y + 102;
    poly([[gx, gy - 6], [gx + 5, gy], [gx, gy + 6], [gx - 5, gy]], i < keeper.energy ? '#57b6ff' : 'rgba(120,140,180,0.35)');
  }
  text(`deck ${keeper.deck.length}`, x + 178, y + 102, 11.5, '#cbb8e8', 'center', 'normal');
}

function drawPlay(t) {
  drawKeeperPlate(S.rival, 'rival', 104, 16, t);
  drawKeeperPlate(S.you, 'you', 104, 586, t);

  // rival hand, face down
  S.rival.hand.forEach((inst, i) => {
    const p = rivalHandPos(i, S.rival.hand.length);
    drawCardBack(p.x, p.y, p.w, p.h, p.rot);
  });
  text(`Vesper's hand · ${S.rival.hand.length}`, 862, 54, 12.5, 'rgba(255,243,214,0.85)');

  // boards
  const attackerChosen = S.selectedBoard >= 0 && S.turn === 'you' && !S.busy;
  const targets = attackerChosen ? legalTargets(S.you) : [];
  S.rival.board.forEach((inst, i) => {
    const p = boardPos(S.rival, i);
    const age = Math.min(1, (t - inst.bornAt) / 320);
    const lift = (1 - age) * -26;
    drawCardFace(p.x, p.y + lift, p.w, p.h, inst, {
      atk: effAtk(S.rival, inst), hp: inst.hp, status: statusList(inst),
      targetable: targets.includes(inst),
      dim: inst.exhausted && S.turn === 'rival',
    });
  });
  if (!S.rival.board.length) text('— her side of the ring is empty —', 640, 185, 15, 'rgba(255,243,214,0.55)', 'center', 'normal');
  S.you.board.forEach((inst, i) => {
    const p = boardPos(S.you, i);
    const age = Math.min(1, (t - inst.bornAt) / 320);
    const lift = (1 - age) * 26 + (S.selectedBoard === i ? -12 : 0);
    drawCardFace(p.x, p.y + lift, p.w, p.h, inst, {
      atk: effAtk(S.you, inst), hp: inst.hp, status: statusList(inst),
      glow: S.selectedBoard === i,
      ready: S.turn === 'you' && !S.busy && !inst.exhausted,
      dim: inst.exhausted && S.turn === 'you',
    });
  });
  if (!S.you.board.length) text('— play a creature from your hand to fill your side —', 640, 373, 15, 'rgba(255,243,214,0.55)', 'center', 'normal');
  if (attackerChosen && targets.includes('keeper')) {
    text('Click Madame Vesper herself to strike her directly', 640, 272, 14, '#ffb3a3');
  }

  // your hand, fanned
  S.you.hand.forEach((inst, i) => {
    const p = handPos(i, S.you.hand.length);
    const hovered = S.hover && S.hover.zone === 'hand' && S.hover.index === i;
    const selected = S.selectedHand === i || (S.focusZone === 'hand' && S.focusIndex === i && S.turn === 'you');
    const affordable = !canPlay(S.you, inst);
    const raise = hovered ? 34 : selected ? 20 : 0;
    drawCardFace(p.x, p.y - raise, p.w, p.h, inst, {
      rot: hovered || selected ? 0 : p.rot,
      glow: selected || hovered,
      dim: !affordable && S.turn === 'you',
    });
    text(String(i + 1), p.x + p.w / 2, p.y - raise - 12, 12, 'rgba(255,231,160,0.9)');
  });

  // left rail: match log
  panel(104, 150, 204, 402);
  text('Ring Log', 206, 172, 16, '#ffd76a');
  g.strokeStyle = 'rgba(232,182,76,0.4)'; g.lineWidth = 1.4;
  g.beginPath(); g.moveTo(122, 188); g.lineTo(290, 188); g.stroke();
  S.log.slice(-9).forEach((line, i) => {
    wrapText(line, 118, 204 + i * 27, 178, 13, 11.5, i === S.log.length - 1 ? '#fff3d6' : '#cbb8e8', 'left', 2);
  });
  // faction synergy reminder under the log
  const kin = {};
  for (const c of S.you.board) kin[c.def.faction] = (kin[c.def.faction] || 0) + 1;
  const syn = Object.entries(kin).filter(([, n]) => n >= 2).map(([f]) => FACTIONS[f].label);
  text(syn.length ? `Synergy: ${syn.join(', ')} (+1 ATK)` : 'Two of a faction: +1 ATK', 206, 492, 12, syn.length ? '#b7e6c2' : '#9a86bd', 'center', 'normal');
  text(`Combo chain: ${S.you.playedThisTurn} played`, 206, 514, 12, '#9a86bd', 'center', 'normal');
  text(`Drafted into deck: ${drafted.you.length}`, 206, 536, 12, '#9a86bd', 'center', 'normal');

  // right rail: score, rounds, controls
  panel(972, 16, 204, 150);
  text(`Round ${S.round} of 3`, 1074, 40, 17, '#ffd76a');
  for (let i = 0; i < 2; i++) {
    circle(1036 + i * 30, 68, 10, i < S.pips.you ? '#ffd76a' : 'rgba(255,243,214,0.18)');
    circle(1112 + i * 30, 68, 10, i < S.pips.rival ? '#ff7a6b' : 'rgba(255,243,214,0.18)');
  }
  text('you', 1051, 88, 11, '#cbb8e8', 'center', 'normal');
  text('Vesper', 1127, 88, 11, '#cbb8e8', 'center', 'normal');
  text(`Score ${computeScore().toLocaleString('en-US')}`, 1074, 112, 17, '#fff3d6');
  text(`Turn ${S.turnCount} · ${S.turn === 'you' ? 'your move' : "Vesper's move"}`, 1074, 136, 12.5, '#cbb8e8', 'center', 'normal');

  const myTurn = S.turn === 'you' && !S.busy && S.screen === 'play';
  button(972, 182, 204, 58, myTurn ? 'End Turn  (E)' : S.screen === 'over' ? 'Match over' : S.screen === 'draft' ? 'Draft a card' : 'Vesper is playing…', () => endPlayerTurn(),
    { primary: myTurn, disabled: !myTurn, size: 18 });
  button(972, 252, 98, 42, 'Help (H)', () => { S.showHelp = true; Sound.click(); }, { size: 15 });
  button(1078, 252, 98, 42, Sound.muted ? 'Unmute (M)' : 'Mute (M)', () => { Sound.toggleMute(); }, { size: 15 });
  button(972, 302, 98, 42, 'Pause (P)', () => { S.paused = true; }, { size: 15 });
  button(1078, 302, 98, 42, 'Restart (R)', () => { startMatch(); }, { size: 15 });

  // hover / selection preview, enlarged
  const preview = previewCard();
  if (preview) {
    panel(972, 360, 204, 344);
    text('Card in focus', 1074, 382, 14, '#ffd76a');
    drawCardFace(984, 398, 180, 250, preview, {
      atk: preview.def && !preview.def.trick ? (preview.atk ?? preview.def.atk) : undefined,
      hp: preview.hp,
      status: preview.def ? statusList(preview) : [],
    });
    wrapText(preview.def.text, 1074, 664, 188, 15, 12, '#cbb8e8', 'center', 2);
  } else {
    panel(972, 360, 204, 344);
    text('How a turn flows', 1074, 386, 15, '#ffd76a');
    const lines = [
      '1. Click a hand card to play it (energy gems refill each turn).',
      '2. Click a ready creature, then an enemy — or Vesper herself.',
      '3. Guards must be answered first. Venom bites next turn.',
      '4. Three cards in one turn triggers a combo: +1 energy.',
      '5. Win two rounds. Draft a new card between rounds.',
    ];
    lines.forEach((l, i) => wrapText(l, 990, 420 + i * 52, 172, 16, 13, '#e8dcf5', 'left', 3));
    text('Keys: 1-9 · arrows · Enter', 1074, 676, 12, '#9a86bd', 'center', 'normal');
  }

  if (S.message && t < S.messageUntil) {
    panel(440, 470, 400, 40, 'rgba(90,26,26,0.92)');
    text(S.message, 640, 491, 16, '#ffe0d6');
  }
}

function previewCard() {
  if (S.hover) {
    if (S.hover.zone === 'hand') return S.you.hand[S.hover.index] || null;
    if (S.hover.zone === 'board') return S.you.board[S.hover.index] || null;
    if (S.hover.zone === 'rivalBoard') return S.rival.board[S.hover.index] || null;
  }
  if (S.selectedHand >= 0) return S.you.hand[S.selectedHand] || null;
  if (S.selectedBoard >= 0) return S.you.board[S.selectedBoard] || null;
  return null;
}

// ---------- title screen ----------
function drawTitle(t) {
  // a parade of creatures along the bottom
  const parade = ['prism-fox', 'crystal-crab', 'amethyst-moth', 'duchess-moths', 'clockwork-beetle', 'curtain-panther'];
  parade.forEach((id, i) => {
    const x = 185 + i * 182, y = 656 + Math.sin(t / 500 + i * 1.3) * 4;
    ellipse(x, y + 40, 54, 11, 'rgba(0,0,0,0.4)');
    g.save(); g.translate(x, y); g.scale(0.95, 0.95);
    paintCreature(CARD_BY_ID[id].kind, FACTIONS[CARD_BY_ID[id].faction], t + i * 400);
    g.restore();
  });
  // spotlights
  for (const sx of [300, 640, 980]) {
    const grad = g.createLinearGradient(sx, 0, sx, 660);
    grad.addColorStop(0, 'rgba(255,231,160,0.20)'); grad.addColorStop(1, 'rgba(255,231,160,0)');
    g.fillStyle = grad;
    poly([[sx - 26, 0], [sx + 26, 0], [sx + 150, 660], [sx - 150, 660]], grad);
  }
  text('THE', 640, 92, 30, '#e8b64c');
  g.save();
  g.shadowColor = 'rgba(232,182,76,0.55)'; g.shadowBlur = 26;
  text('Gilded Menagerie', 640, 152, 76, '#fff3d6');
  g.restore();
  text('A deck-building card duel against Madame Vesper, rival keeper', 640, 204, 20, '#e8dcf5', 'center', 'normal');
  // gilded rule with diamond
  g.strokeStyle = '#e8b64c'; g.lineWidth = 2.4;
  g.beginPath(); g.moveTo(390, 232); g.lineTo(600, 232); g.stroke();
  g.beginPath(); g.moveTo(680, 232); g.lineTo(890, 232); g.stroke();
  poly([[640, 218], [656, 232], [640, 246], [624, 232]], '#e8b64c');

  const features = [
    '30 original creatures & tricks across four factions',
    'Energy, guards, aegis shields, venom, daze & combo chains',
    'Best of three rounds — draft a new card between rounds',
  ];
  features.forEach((line, i) => text(line, 640, 272 + i * 30, 17, '#cbb8e8', 'center', 'normal'));

  // difficulty select
  text('Choose your duel', 640, 378, 16, '#ffd76a');
  Object.entries(DIFFICULTIES).forEach(([key, d], i) => {
    const x = 372 + i * 190;
    button(x, 396, 176, 52, d.label, () => { S.difficulty = key; Sound.click(); },
      { primary: S.difficulty === key, size: 18 });
  });
  text(DIFFICULTIES[S.difficulty].blurb, 640, 468, 15, '#e8dcf5', 'center', 'normal');
  button(500, 492, 280, 64, 'Begin the Duel', () => { Sound.unlock(); startMatch(); }, { primary: true, size: 24 });
  button(500, 562, 280, 42, 'How to Play  (H)', () => { S.showHelp = true; Sound.click(); }, { size: 16 });
  const rec = store.best;
  if (rec.matches) {
    text(`Your record: ${rec.wins || 0} wins in ${rec.matches} matches · best score ${(rec.bestScore || 0).toLocaleString('en-US')}`,
      640, 622, 13.5, '#9a86bd', 'center', 'normal');
  }
}

// ---------- draft screen ----------
function drawDraft(t) {
  panel(190, 84, 900, 540);
  text(S.pips.you > S.pips.rival ? 'The round is yours!' : 'Vesper takes the round', 640, 140, 40, '#fff3d6');
  text(`Rounds ${S.pips.you} — ${S.pips.rival}. Choose one card to draft into your deck for round ${S.round + 1}.`,
    640, 182, 18, '#e8dcf5', 'center', 'normal');
  text('Madame Vesper drafts in secret, too — her deck grows with yours.', 640, 210, 15, '#9a86bd', 'center', 'normal');
  S.draftChoices.forEach((def, i) => {
    const x = 290 + i * 250, y = 244 + Math.sin(t / 520 + i * 2) * 4;
    const hovered = mouse.x >= x && mouse.x <= x + 210 && mouse.y >= y && mouse.y <= y + 292;
    drawCardFace(x, y - (hovered ? 14 : 0), 210, 292, { def, uid: 900 + i }, { glow: hovered });
    buttons.push({ x, y: y - 14, w: 210, h: 306, action: () => chooseDraft(i) });
    text(`Press ${i + 1}`, x + 105, y + 318, 14, '#ffd76a');
  });
}

// ---------- win / loss screen ----------
function drawOver(t) {
  const win = S.result === 'win';
  // final boards stay visible behind a veil
  g.fillStyle = 'rgba(14,6,26,0.62)';
  g.fillRect(0, 0, W, H);
  panel(290, 42, 700, 624, win ? 'rgba(46,32,10,0.94)' : 'rgba(26,12,44,0.94)');
  if (win) {
    g.save(); g.shadowColor = 'rgba(255,215,106,0.7)'; g.shadowBlur = 30;
    text('THE MENAGERIE IS YOURS', 640, 104, 44, '#ffd76a');
    g.restore();
    text('Madame Vesper bows, applauds once, and hands you the brass key.', 640, 144, 18, '#fff3d6', 'center', 'normal');
  } else {
    text('VESPER KEEPS THE KEYS', 640, 104, 44, '#e3ccff');
    text('“A spirited duel, Keeper. The cages stay mine — this season.”', 640, 144, 18, '#e8dcf5', 'center', 'normal');
  }
  text(`Rounds ${S.pips.you} — ${S.pips.rival} · ${DIFFICULTIES[S.difficulty].label} duel · score ${computeScore().toLocaleString('en-US')}`,
    640, 178, 17, '#ffd76a');
  // stats table
  const st = S.stats;
  const secs = Math.max(1, Math.round((performance.now() - S.startedAt) / 1000));
  const rows = [
    ['Damage dealt to Vesper', st.damageDealt],
    ['Damage taken', st.damageTaken],
    ['Cards played', st.cardsPlayed],
    ['Tricks cast', st.tricksCast],
    ['Creatures slain', st.creaturesSlain],
    ['Creatures lost', st.creaturesLost],
    ['Combo chains', st.combos],
    ['Biggest single hit', st.biggestHit],
    ['Cards drafted', drafted.you.length],
    ['Match time', `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`],
  ];
  rows.forEach(([label, value], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 360 + col * 330, y = 222 + row * 40;
    if (row % 2 === 0) { rr(x - 14, y - 17, 310, 36, 8); g.fillStyle = 'rgba(255,243,214,0.06)'; g.fill(); }
    text(label, x, y, 15.5, '#cbb8e8', 'left', 'normal');
    text(String(value), x + 282, y, 17, '#fff3d6', 'right');
  });
  // surviving creatures parade
  const survivors = win ? S.you.board : S.rival.board;
  if (survivors.length) {
    text(win ? 'Your surviving company takes a bow:' : 'Her surviving company takes a bow:', 640, 438, 15, '#cbb8e8', 'center', 'normal');
    survivors.slice(0, 5).forEach((inst, i) => {
      const x = 640 + (i - (Math.min(survivors.length, 5) - 1) / 2) * 128;
      drawCardFace(x - 44, 456, 88, 122, inst, { atk: inst.atk, hp: inst.hp });
    });
  }
  const rec = store.best;
  text(`Record: ${rec.wins || 0} wins / ${rec.matches || 0} matches · best score ${(rec.bestScore || 0).toLocaleString('en-US')}`,
    640, 592, 14, '#9a86bd', 'center', 'normal');
  button(430, 606, 200, 48, 'Rematch (R)', () => startMatch(), { primary: true, size: 19 });
  button(650, 606, 200, 48, 'Title Screen', () => { S.screen = 'title'; }, { size: 19 });
}

// ---------- overlays ----------
function drawHelp() {
  g.fillStyle = 'rgba(10,4,20,0.72)'; g.fillRect(0, 0, W, H);
  panel(300, 70, 680, 580);
  text('How to Play', 640, 116, 36, '#ffd76a');
  const lines = [
    ['The duel', 'Best of three rounds. Each round, bring Madame Vesper\'s life to zero before she does the same to you. Between rounds you draft one of three cards into your deck — she drafts too.'],
    ['Energy', 'The blue gems are energy. You gain a fuller purse each turn (up to 8). A card\'s cost is the blue gem on its corner.'],
    ['Playing cards', 'Click a card in your hand (or press its number, then Enter). Creatures rest the turn they arrive, then may attack. Tricks resolve at once.'],
    ['Attacking', 'Click one of your ready creatures (green ring), then an enemy creature — or Vesper\'s portrait when no Guard stands. Both creatures deal their attack to each other.'],
    ['Keywords', 'Guard must be attacked first. Aegis is a shield that absorbs damage. Venom bites for 1 at the start of its keeper\'s turn. Daze stops a creature attacking for a turn.'],
    ['Synergy & combos', 'Two creatures of one faction on your side each gain +1 attack. Playing three cards in one turn triggers a combo chain: +1 energy and bonus score.'],
    ['Keys', '1–9 select a hand card · ←/→ move focus · Enter play or attack · E end turn · H help · P pause · M mute · R restart.'],
  ];
  let y = 158;
  for (const [head, body] of lines) {
    text(head, 348, y, 17, '#ffd76a', 'left');
    const used = wrapText(body, 348, y + 24, 584, 20, 15, '#e8dcf5', 'left', 3);
    y += 30 + used * 20 + 10;
  }
  button(540, 588, 200, 46, 'Close  (H)', () => { S.showHelp = false; }, { primary: true, size: 17 });
}

function drawPaused() {
  g.fillStyle = 'rgba(10,4,20,0.66)'; g.fillRect(0, 0, W, H);
  panel(470, 230, 340, 260);
  text('Paused', 640, 292, 40, '#ffd76a');
  text('The menagerie holds its breath.', 640, 332, 16, '#e8dcf5', 'center', 'normal');
  button(540, 362, 200, 50, 'Resume (P)', () => { S.paused = false; }, { primary: true, size: 18 });
  button(540, 424, 200, 46, 'Restart Match', () => { S.paused = false; startMatch(); }, { size: 16 });
}

// ---------- input ----------
const mouse = { x: -99, y: -99 };
function toGame(ev) {
  const rect = canvas.getBoundingClientRect();
  return { x: (ev.clientX - rect.left) * (W / rect.width), y: (ev.clientY - rect.top) * (H / rect.height) };
}
const inside = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

function computeHover(p) {
  if (S.screen !== 'play') return null;
  for (let i = S.you.hand.length - 1; i >= 0; i--) {
    const r = handPos(i, S.you.hand.length);
    if (inside(p, { x: r.x, y: r.y - 36, w: r.w, h: r.h + 36 })) return { zone: 'hand', index: i };
  }
  for (let i = 0; i < S.you.board.length; i++) if (inside(p, boardPos(S.you, i))) return { zone: 'board', index: i };
  for (let i = 0; i < S.rival.board.length; i++) if (inside(p, boardPos(S.rival, i))) return { zone: 'rivalBoard', index: i };
  return null;
}

canvas.addEventListener('pointermove', (ev) => {
  Object.assign(mouse, toGame(ev));
  S.hover = computeHover(mouse);
});
canvas.addEventListener('pointerdown', (ev) => {
  Sound.unlock();
  const p = toGame(ev);
  Object.assign(mouse, p);
  // buttons first (registered during the last frame)
  for (let i = buttons.length - 1; i >= 0; i--) {
    if (inside(p, buttons[i])) { buttons[i].action(); return; }
  }
  if (S.screen !== 'play' || S.paused || S.showHelp) return;
  if (S.turn !== 'you' || S.busy) return;
  const hover = computeHover(p);
  // Attacking: an attacker is chosen and a legal target was clicked.
  if (S.selectedBoard >= 0) {
    const attacker = S.you.board[S.selectedBoard];
    const targets = legalTargets(S.you);
    if (hover && hover.zone === 'rivalBoard') {
      const target = S.rival.board[hover.index];
      if (targets.includes(target)) {
        attack(S.you, attacker, target);
        S.selectedBoard = -1;
        return;
      }
      say('A Guard stands in the way — answer it first.');
      Sound.error();
      return;
    }
    if (inside(p, { x: 104, y: 16, w: 204, h: 118 })) {
      if (targets.includes('keeper')) {
        attack(S.you, attacker, 'keeper');
        S.selectedBoard = -1;
      } else { say('A Guard stands in the way — answer it first.'); Sound.error(); }
      return;
    }
  }
  if (!hover) { S.selectedBoard = -1; S.selectedHand = -1; return; }
  if (hover.zone === 'hand') {
    // First click selects and previews; clicking the same card again plays
    // it — unless it was already focused, which plays immediately.
    if (S.selectedHand === hover.index) {
      if (playFromHand(S.you, hover.index)) S.selectedHand = -1;
    } else {
      S.selectedHand = hover.index;
      S.focusZone = 'hand'; S.focusIndex = hover.index;
      Sound.click();
      const inst = S.you.hand[hover.index];
      const problem = canPlay(S.you, inst);
      if (problem) say(`${inst.def.name}: ${problem} Click again when ready.`);
      else say(`${inst.def.name} — click again (or Enter) to play for ${inst.def.cost} energy.`);
    }
    return;
  }
  if (hover.zone === 'board') {
    const inst = S.you.board[hover.index];
    if (inst.exhausted) {
      say(inst.dazed ? `${inst.def.name} is dazed.` : `${inst.def.name} is resting this turn.`);
      Sound.error();
      return;
    }
    S.selectedBoard = hover.index;
    S.focusZone = 'board'; S.focusIndex = hover.index;
    Sound.click();
    say(`${inst.def.name} ready — choose an enemy to attack.`);
  }
});

window.addEventListener('keydown', (ev) => {
  const key = ev.key.toLowerCase();
  Sound.unlock();
  if (key === 'm') { Sound.toggleMute(); return; }
  if (key === 'h') { S.showHelp = !S.showHelp; return; }
  if (key === 'p' && (S.screen === 'play' || S.screen === 'draft')) { S.paused = !S.paused; return; }
  if (S.showHelp || S.paused) { if (key === 'escape') { S.showHelp = false; S.paused = false; } return; }
  if (key === 'r' && S.screen !== 'title') { startMatch(); return; }
  if (S.screen === 'title') {
    if (key === 'enter' || key === ' ') startMatch();
    return;
  }
  if (S.screen === 'draft') {
    const n = parseInt(key, 10);
    if (n >= 1 && n <= 3) chooseDraft(n - 1);
    return;
  }
  if (S.screen === 'over') {
    if (key === 'enter') startMatch();
    return;
  }
  if (S.screen !== 'play' || S.turn !== 'you' || S.busy) return;
  if (key === 'e') { endPlayerTurn(); return; }
  const num = parseInt(key, 10);
  if (num >= 1 && num <= 9 && num <= S.you.hand.length) {
    S.focusZone = 'hand'; S.focusIndex = num - 1; S.selectedHand = num - 1;
    return;
  }
  if (key === 'tab') {
    ev.preventDefault();
    S.focusZone = S.focusZone === 'hand' ? 'board' : 'hand';
    S.focusIndex = 0;
    return;
  }
  if (key === 'arrowleft' || key === 'arrowright') {
    const delta = key === 'arrowright' ? 1 : -1;
    if (S.focusZone === 'target') {
      const targets = legalTargets(S.you);
      S.focusIndex = (S.focusIndex + delta + targets.length) % targets.length;
      const t = targets[S.focusIndex];
      say(t === 'keeper' ? 'Target: Madame Vesper. Enter to strike.' : `Target: ${t.def.name}. Enter to attack.`);
    } else {
      const len = S.focusZone === 'hand' ? S.you.hand.length : S.you.board.length;
      if (len) S.focusIndex = (S.focusIndex + delta + len) % len;
      if (S.focusZone === 'hand') S.selectedHand = S.focusIndex;
    }
    return;
  }
  if (key === 'arrowup' || key === 'arrowdown') {
    S.focusZone = key === 'arrowup' ? 'board' : 'hand';
    S.focusIndex = 0;
    if (S.focusZone === 'hand' && S.you.hand.length) S.selectedHand = 0;
    return;
  }
  if (key === 'enter' || key === ' ') {
    ev.preventDefault();
    if (S.focusZone === 'hand') {
      const i = Math.min(S.focusIndex, S.you.hand.length - 1);
      if (i >= 0 && playFromHand(S.you, i)) {
        S.selectedHand = -1;
        S.focusIndex = Math.max(0, Math.min(S.focusIndex, S.you.hand.length - 1));
      }
    } else if (S.focusZone === 'board') {
      const inst = S.you.board[S.focusIndex];
      if (inst && !inst.exhausted) {
        S.selectedBoard = S.focusIndex;
        S.focusZone = 'target'; S.focusIndex = 0;
        const targets = legalTargets(S.you);
        const t = targets[0];
        say(t === 'keeper' ? 'Target: Madame Vesper. Arrows choose, Enter strikes.'
          : `Target: ${t.def.name}. Arrows choose, Enter attacks.`);
      } else if (inst) { say(`${inst.def.name} is resting this turn.`); Sound.error(); }
    } else if (S.focusZone === 'target') {
      const attacker = S.you.board[S.selectedBoard];
      const targets = legalTargets(S.you);
      const target = targets[Math.min(S.focusIndex, targets.length - 1)];
      if (attacker && target) attack(S.you, attacker, target);
      S.selectedBoard = -1;
      S.focusZone = 'board'; S.focusIndex = 0;
    }
  }
  if (key === 'escape') { S.selectedBoard = -1; S.selectedHand = -1; S.focusZone = 'hand'; }
});

// ---------- frame ----------
function drawFx(t) {
  S.particles = S.particles.filter((p) => (t - p.bornAt) / 1000 < p.life);
  for (const p of S.particles) {
    const age = (t - p.bornAt) / 1000;
    const x = p.x + p.vx * age, y = p.y + p.vy * age + 130 * age * age;
    g.globalAlpha = Math.max(0, 1 - age / p.life);
    circle(x, y, p.r, p.color);
  }
  g.globalAlpha = 1;
  S.floaters = S.floaters.filter((f) => t - f.bornAt < 1250);
  for (const f of S.floaters) {
    const age = (t - f.bornAt) / 1250;
    g.save();
    g.globalAlpha = 1 - age * age;
    g.shadowColor = 'rgba(0,0,0,0.7)'; g.shadowBlur = 6;
    text(f.text, f.x, f.y - age * 56, f.size, f.color);
    g.restore();
  }
  if (S.banner && t < S.banner.until && (S.screen === 'play')) {
    const age = 1 - (S.banner.until - t) / 1600;
    const alpha = age < 0.15 ? age / 0.15 : age > 0.8 ? (1 - age) / 0.2 : 1;
    g.save(); g.globalAlpha = alpha;
    panel(440, 118, 400, S.banner.sub ? 84 : 62, 'rgba(24,11,40,0.88)');
    text(S.banner.text, 640, S.banner.sub ? 146 : 150, 30, '#ffd76a');
    if (S.banner.sub) wrapText(S.banner.sub, 640, 178, 380, 17, 14, '#e8dcf5', 'center', 2);
    g.restore();
  }
}

function frame() {
  const t = performance.now();
  buttons = [];
  g.save();
  if (S.shake > 0.2) {
    g.translate((rng() - 0.5) * S.shake, (rng() - 0.5) * S.shake);
    S.shake *= 0.86;
  }
  drawBackground(t);
  if (S.screen === 'title') drawTitle(t);
  else if (S.screen === 'draft') { drawPlay(t); drawDraft(t); }
  else if (S.screen === 'over') { drawPlay(t); drawOver(t); }
  else drawPlay(t);
  if (S.showHelp) drawHelp();
  if (S.paused) drawPaused();
  drawFx(t);
  g.restore();
  requestAnimationFrame(frame);
}

// ---------- screenshot staging (?shot=) ----------
// Deterministic staged states so screenshots show the real game at its best:
// title, a mid-duel table, the win screen and the loss screen.
function stageShot(name) {
  S.difficulty = 'keeper';
  if (name === 'start') { S.screen = 'title'; return; }
  startMatch();
  S.banner = null;
  // Build a rich mid-duel: both boards populated, statuses showing.
  const give = (keeper, ids, ready) => {
    keeper.board = ids.map((id) => {
      const inst = makeInstance(id);
      inst.exhausted = !ready;
      inst.bornAt = performance.now() - 2000;
      return inst;
    });
  };
  give(S.rival, ['mossback', 'shard-serpent', 'masked-ferret', 'crystal-crab'], false);
  give(S.you, ['prism-fox', 'gilded-peacock', 'thornvine', 'opera-owl'], true);
  S.rival.board[1].hp = 3; S.rival.board[1].venom = 1;
  S.rival.board[2].dazed = true;
  S.you.board[0].hp = 2;
  S.you.hand = ['briarhart', 'velvet-spotlight', 'amethyst-moth', 'curtain-panther', 'gilded-ticket']
    .map((id) => makeInstance(id));
  S.rival.hand = ['boiler-badger', 'stagehand-spider', 'quartz-chime', 'velvet-mole']
    .map((id) => makeInstance(id));
  S.you.life = 21; S.rival.life = 17;
  S.you.energy = 5; S.you.maxEnergy = 6;
  S.rival.energy = 2; S.rival.maxEnergy = 6;
  S.you.playedThisTurn = 2;
  S.turnCount = 4; S.round = 2; S.pips = { you: 1, rival: 0 };
  drafted.you = ['briarhart'];
  S.stats = { damageDealt: 23, damageTaken: 11, cardsPlayed: 14, creaturesLost: 3,
    creaturesSlain: 6, combos: 2, turns: 9, biggestHit: 6, tricksCast: 3 };
  S.log = [
    'Round 2 begins. Your move, Keeper.',
    'You play Prism Fox.',
    'Thornvine Sprite envenoms Shard Serpent.',
    'Vesper plays Masked Ferret.',
    'Masked Ferret dazes Opera Owl.',
    'Combo chain! Three cards in a turn.',
    'Prism Fox trades with Crystal Crab.',
    'Turn 4: your move.',
  ];
  S.selectedBoard = 0;
  S.hover = { zone: 'hand', index: 0 };
  S.selectedHand = 0;
  floater(640, 250, 'COMBO x3', '#ffd76a', 34);
  if (name === 'play') { S.screen = 'play'; return; }
  // End screens: settle the match with full stats.
  S.selectedBoard = -1; S.hover = null; S.selectedHand = -1;
  S.floaters = [];
  S.startedAt = performance.now() - 214000;
  if (name === 'win') {
    S.pips = { you: 2, rival: 1 };
    S.rival.life = 0; S.you.life = 14;
    S.stats.damageDealt = 52; S.stats.creaturesSlain = 11;
    endMatch('win');
  } else if (name === 'loss' || name === 'end') {
    S.pips = { you: 1, rival: 2 };
    S.you.life = 0; S.rival.life = 9;
    S.stats.damageTaken = 47; S.stats.creaturesLost = 10;
    endMatch('loss');
  }
}

const shot = params.get('shot');
if (shot) stageShot(shot);
requestAnimationFrame(frame);

// Handle for automated playtests (also handy in a dev console).
window.__game = {
  state: S,
  startMatch, endPlayerTurn, playFromHand, attack, legalTargets, chooseDraft, checkRoundEnd,
  forceWin() { S.rival.life = 0; if (S.screen !== 'play') startMatch(), S.rival.life = 0; S.pips.you = 1; checkRoundEnd(); },
  forceLoss() { if (S.screen !== 'play') startMatch(); S.you.life = 0; S.pips.rival = 1; checkRoundEnd(); },
};
