/* =====================================================================
   Leo the Explorer – Mission Stars
   A playable canvas adventure game for young children.
   All art is drawn in code (2D cartoon). No external assets needed.
   ===================================================================== */
(function () {
  'use strict';

  /* ----------------------------- helpers ----------------------------- */
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const dist2 = (ax, ay, bx, by) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);
  const $ = (id) => document.getElementById(id);
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    r = clamp(Math.round(r + amt), 0, 255);
    g = clamp(Math.round(g + amt), 0, 255);
    b = clamp(Math.round(b + amt), 0, 255);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  /* ------------------------------ save ------------------------------- */
  const SAVE_KEY = 'leo_mission_stars_v1';
  let save = loadSave();
  function loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const s = JSON.parse(raw);
        if (s && s.v === 1) { s.missions = s.missions || {}; return s; }
      }
    } catch (e) { /* private mode or corrupt data */ }
    return { v: 1, unlocked: 1, missions: {}, sound: true };
  }
  function persist() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {}
  }
  function missionSave(id) {
    if (!save.missions[id]) save.missions[id] = { stars: 0, done: false, steps: {} };
    const m = save.missions[id];
    m.steps = m.steps || {};
    return m;
  }
  function totalStars() {
    let t = 0;
    for (const k in save.missions) t += save.missions[k].stars || 0;
    return t;
  }

  /* ------------------------------ audio ------------------------------ */
  const Sound = {
    ctx: null, master: null, musicGain: null, muted: !save.sound,
    musicOn: false, theme: null, nextNote: 0, step: 0,
    init() {
      if (this.ctx) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.9;
        this.master.connect(this.ctx.destination);
        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = 0.1;
        this.musicGain.connect(this.master);
      } catch (e) { this.ctx = null; }
    },
    resume() {
      this.init();
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    },
    setMuted(m) {
      this.muted = m;
      save.sound = !m;
      persist();
      if (this.master) this.master.gain.value = m ? 0 : 0.9;
    },
    tone(freq, dur, opt) {
      if (!this.ctx || this.muted) return;
      opt = opt || {};
      const t0 = this.ctx.currentTime + (opt.delay || 0);
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = opt.type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      if (opt.to) osc.frequency.exponentialRampToValueAtTime(Math.max(30, opt.to), t0 + dur);
      const vol = opt.vol == null ? 0.18 : opt.vol;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(opt.music ? this.musicGain : this.master);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    },
    sfx(name) {
      if (!this.ctx || this.muted) return;
      switch (name) {
        case 'coin':
          this.tone(988, 0.09, { type: 'triangle', vol: 0.16 });
          this.tone(1319, 0.13, { type: 'triangle', vol: 0.14, delay: 0.07 });
          break;
        case 'jump':
          this.tone(320, 0.16, { type: 'sine', to: 640, vol: 0.14 });
          break;
        case 'land':
          this.tone(180, 0.08, { type: 'sine', to: 110, vol: 0.1 });
          break;
        case 'step':
          this.tone(523, 0.1, { type: 'square', vol: 0.1 });
          this.tone(784, 0.12, { type: 'square', vol: 0.09, delay: 0.08 });
          break;
        case 'star':
          [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.22, { type: 'triangle', vol: 0.15, delay: i * 0.09 }));
          break;
        case 'pop':
          this.tone(660, 0.1, { type: 'square', vol: 0.12, to: 990 });
          break;
        case 'win':
          [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.35, { type: 'triangle', vol: 0.16, delay: i * 0.12 }));
          break;
        case 'nope':
          this.tone(300, 0.14, { type: 'sine', to: 220, vol: 0.1 });
          break;
        case 'click':
          this.tone(880, 0.06, { type: 'sine', vol: 0.1 });
          break;
      }
    },
    startMusic(theme) {
      this.init();
      this.musicOn = true;
      this.theme = theme;
      this.step = 0;
      this.nextNote = this.ctx ? this.ctx.currentTime + 0.1 : 0;
    },
    stopMusic() { this.musicOn = false; },
    tick() {
      if (!this.ctx || !this.musicOn || this.muted) return;
      const m = MUSIC[this.theme] || MUSIC.forest;
      const beat = 60 / m.bpm;
      while (this.nextNote < this.ctx.currentTime + 0.25) {
        const s = this.step % m.pattern.length;
        const semi = m.pattern[s];
        const f = m.root * Math.pow(2, semi / 12);
        this.tone(f, beat * 1.7, { type: 'triangle', vol: 0.1, music: true, delay: this.nextNote - this.ctx.currentTime });
        if (s % 4 === 0) this.tone(f / 2, beat * 1.9, { type: 'sine', vol: 0.09, music: true, delay: this.nextNote - this.ctx.currentTime });
        if (s % 2 === 1) this.tone(f * 2, beat * 0.6, { type: 'sine', vol: 0.03, music: true, delay: this.nextNote - this.ctx.currentTime });
        this.step++;
        this.nextNote += beat;
      }
    }
  };
  const MUSIC = {
    forest: { bpm: 108, root: 261.63, pattern: [0, 4, 7, 12, 7, 4, 2, 4] },
    castle: { bpm: 96, root: 220.0, pattern: [0, 3, 7, 10, 7, 3, 5, 3] },
    pirate: { bpm: 116, root: 246.94, pattern: [0, 5, 7, 12, 10, 7, 5, 2] },
    dino: { bpm: 100, root: 196.0, pattern: [0, 2, 5, 7, 5, 2, 0, -3] },
    space: { bpm: 88, root: 174.61, pattern: [0, 7, 12, 15, 12, 7, 3, 7] },
    underwater: { bpm: 92, root: 207.65, pattern: [0, 4, 9, 12, 9, 4, 2, 4] }
  };

  /* ------------------------------ input ------------------------------ */
  const input = { left: false, right: false, up: false, down: false, jump: false, action: false, jumpEdge: false, actionEdge: false };
  const KEYMAP = {
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
    ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
    Space: 'jump', KeyE: 'action', Enter: 'action'
  };
  window.addEventListener('keydown', (e) => {
    const a = KEYMAP[e.code];
    if (a) {
      e.preventDefault();
      if (!input[a]) { if (a === 'jump') input.jumpEdge = true; if (a === 'action') input.actionEdge = true; }
      input[a] = true;
    }
    if (e.code === 'KeyP' || e.code === 'Escape') { e.preventDefault(); UI.togglePause(); }
    if (e.code === 'KeyM') { e.preventDefault(); UI.toggleSound(); }
  }, { passive: false });
  window.addEventListener('keyup', (e) => {
    const a = KEYMAP[e.code];
    if (a) { input[a] = false; }
  });
  window.addEventListener('blur', () => { for (const k in input) if (typeof input[k] === 'boolean') input[k] = false; });

  function bindTouchControls() {
    document.querySelectorAll('#controls .ctrl').forEach((btn) => {
      const act = btn.dataset.act;
      const on = (e) => {
        e.preventDefault();
        Sound.resume();
        btn.classList.add('pressed');
        if (act === 'jump') { if (!input.jump) input.jumpEdge = true; input.jump = true; }
        else if (act === 'action') { if (!input.action) input.actionEdge = true; input.action = true; }
        else input[act] = true;
        try { btn.setPointerCapture(e.pointerId); } catch (err) {}
      };
      const off = (e) => {
        e.preventDefault();
        btn.classList.remove('pressed');
        if (act === 'jump') input.jump = false;
        else if (act === 'action') input.action = false;
        else input[act] = false;
      };
      btn.addEventListener('pointerdown', on);
      btn.addEventListener('pointerup', off);
      btn.addEventListener('pointercancel', off);
      btn.addEventListener('pointerleave', (e) => { if (e.buttons) off(e); });
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    });
  }

  /* ---------------------------- missions ----------------------------- */
  const THEMES = {
    forest: { ground: '#7cc95f', ground2: '#63b34c', ground3: '#8fd96f', path: '#d3b47c', prop: 'tree', accent: '#3f8f3a', fog: 'rgba(190,240,180,0.18)' },
    castle: { ground: '#9d8ac9', ground2: '#8471b6', ground3: '#b2a1d9', path: '#d9cdf0', prop: 'pillar', accent: '#5f4a9c', fog: 'rgba(220,205,255,0.16)' },
    pirate: { ground: '#efd79b', ground2: '#e2c47e', ground3: '#f6e3b5', path: '#c9a86b', prop: 'palm', accent: '#2f9ec9', fog: 'rgba(255,240,200,0.16)' },
    dino: { ground: '#8fc45a', ground2: '#76ad46', ground3: '#a6d46f', path: '#b79a63', prop: 'fern', accent: '#4b7a2a', fog: 'rgba(200,240,170,0.16)' },
    space: { ground: '#2b2b52', ground2: '#232345', ground3: '#353560', path: '#4a4a7a', prop: 'star', accent: '#6f6fd6', fog: 'rgba(140,140,255,0.12)' },
    underwater: { ground: '#3aa7c4', ground2: '#2d8fae', ground3: '#4fc0d8', path: '#7fdbe8', prop: 'weed', accent: '#1d6f88', fog: 'rgba(180,240,255,0.14)' }
  };

  const MISSIONS = [
    {
      id: 1, theme: 'forest', emoji: '🌳', name: 'The Lost Treasure', nameAr: 'الكنز المفقود',
      story: 'Leo found an old map. The treasure is hidden in the Green Forest!',
      goal: 'Find the treasure chest and open it.',
      steps: [
        { id: 'bridge', icon: '🌉', label: 'Walk to the wooden bridge', labelAr: 'امشي لحد الكوبري الخشب', type: 'zone', target: 1 },
        { id: 'jump', icon: '🪵', label: 'Jump over 3 fallen logs', labelAr: 'انط فوق 3 خشبات', type: 'jump', target: 3 },
        { id: 'coins', icon: '🪙', label: 'Collect 5 golden coins', labelAr: 'اجمع 5 عملات', type: 'collect', target: 5 },
        { id: 'findchest', icon: '🔍', label: 'Find the treasure chest', labelAr: 'لاقي صندوق الكنز', type: 'zone', target: 1 },
        { id: 'open', icon: '🔑', label: 'Open the chest', labelAr: 'افتح الصندوق', type: 'interact', target: 1 }
      ],
      stars: [[0, 1], [2, 3], [4]],
      world: [1800, 1400], start: [900, 1220],
      zones: { bridge: [900, 640, 100], findchest: [1480, 300, 110] },
      coins: [[560, 1080], [720, 930], [1120, 1010], [380, 800], [1230, 700]],
      obstacles: [[900, 1090, 140, 46], [1010, 840, 140, 46], [640, 640, 140, 46]],
      interacts: [{ id: 'open', kind: 'chest', x: 1480, y: 300, label: 'Open' }]
    },
    {
      id: 2, theme: 'castle', emoji: '🏰', name: 'The Sleeping Gate', nameAr: 'بوابة القلعة النايمة',
      story: 'The magic castle gate is asleep. Three keys and two crystals will wake it up.',
      goal: 'Wake the crystals and open the castle gate.',
      steps: [
        { id: 'keys', icon: '🗝️', label: 'Collect 3 magic keys', labelAr: 'اجمع 3 مفاتيح سحرية', type: 'collect', target: 3 },
        { id: 'jump', icon: '🧱', label: 'Jump over 3 magic barriers', labelAr: 'انط فوق 3 حواجز سحرية', type: 'jump', target: 3 },
        { id: 'crystals', icon: '💎', label: 'Light 2 crystals', labelAr: 'ولّع 2 كريستالة', type: 'interact', target: 2 },
        { id: 'gate', icon: '🚪', label: 'Reach the castle gate', labelAr: 'اوصل لبوابة القلعة', type: 'zone', target: 1 },
        { id: 'opengate', icon: '🔓', label: 'Open the gate', labelAr: 'افتح البوابة', type: 'interact', target: 1 }
      ],
      stars: [[0, 1], [2, 3], [4]],
      world: [1800, 1400], start: [900, 1230],
      zones: { gate: [900, 300, 110] },
      coins: [[600, 1050], [1200, 1080], [420, 780]],
      obstacles: [[860, 1100, 150, 44], [1060, 820, 150, 44], [520, 620, 150, 44]],
      interacts: [
        { id: 'crystals', kind: 'crystal', x: 380, y: 430, label: 'Light' },
        { id: 'crystals', kind: 'crystal', x: 1420, y: 430, label: 'Light' },
        { id: 'opengate', kind: 'gate', x: 900, y: 250, label: 'Open' }
      ]
    },
    {
      id: 3, theme: 'pirate', emoji: '🏴‍☠️', name: 'The Buried Treasure', nameAr: 'الكنز المدفون',
      story: 'Captain Leo has the map! Dig on the X mark to find the buried chest.',
      goal: 'Dig on the X mark and open the buried chest.',
      steps: [
        { id: 'gems', icon: '💠', label: 'Collect 5 shiny gems', labelAr: 'اجمع 5 جواهر', type: 'collect', target: 5 },
        { id: 'jump', icon: '🛢️', label: 'Jump over 3 barrels', labelAr: 'انط فوق 3 براميل', type: 'jump', target: 3 },
        { id: 'xmark', icon: '❌', label: 'Find the X mark', labelAr: 'لاقي علامة X', type: 'zone', target: 1 },
        { id: 'dig', icon: '⛏️', label: 'Dig the sand (3 digs)', labelAr: 'احفر الرمل 3 مرات', type: 'interact', target: 3 },
        { id: 'openchest', icon: '🔑', label: 'Open the buried chest', labelAr: 'افتح الصندوق', type: 'interact', target: 1 }
      ],
      stars: [[0, 1], [2, 3], [4]],
      world: [1800, 1400], start: [420, 1220],
      zones: { xmark: [1360, 900, 100] },
      coins: [[620, 1080], [780, 900], [980, 1050], [1150, 780], [1520, 1080]],
      obstacles: [[700, 700, 140, 48], [1080, 980, 140, 48], [1250, 620, 140, 48]],
      interacts: [
        { id: 'dig', kind: 'dig', x: 1360, y: 900, label: 'Dig' },
        { id: 'openchest', kind: 'chest', x: 1600, y: 380, label: 'Open', hiddenUntil: 'dig' }
      ]
    },
    {
      id: 4, theme: 'dino', emoji: '🦕', name: 'The Lost Eggs', nameAr: 'البيض الضايع',
      story: 'A baby dinosaur lost its eggs. Collect them and bring them back to the nest.',
      goal: 'Return the 4 eggs to the nest.',
      steps: [
        { id: 'eggs', icon: '🥚', label: 'Collect 4 dinosaur eggs', labelAr: 'اجمع 4 بيضات', type: 'collect', target: 4 },
        { id: 'jump', icon: '🪨', label: 'Jump over 3 big rocks', labelAr: 'انط فوق 3 صخور', type: 'jump', target: 3 },
        { id: 'feed', icon: '🌿', label: 'Give leaves to the baby dinosaur', labelAr: 'ادي ورق للديناصور الصغير', type: 'interact', target: 1 },
        { id: 'nest', icon: '🪺', label: 'Reach the nest', labelAr: 'اوصل للعش', type: 'zone', target: 1 },
        { id: 'place', icon: '🥚', label: 'Put the eggs in the nest', labelAr: 'حط البيض في العش', type: 'interact', target: 1 }
      ],
      stars: [[0, 1], [2, 3], [4]],
      world: [1800, 1400], start: [1400, 1220],
      zones: { nest: [320, 380, 105] },
      coins: [[1180, 1050], [1000, 880], [760, 1020], [560, 820]],
      obstacles: [[1200, 760, 150, 50], [900, 620, 150, 50], [620, 500, 150, 50]],
      interacts: [
        { id: 'feed', kind: 'dino', x: 1280, y: 560, label: 'Feed' },
        { id: 'place', kind: 'nest', x: 320, y: 380, label: 'Place' }
      ]
    },
    {
      id: 5, theme: 'space', emoji: '🚀', name: 'Rocket Launch', nameAr: 'إطلاق الصاروخ',
      story: 'Leo is an astronaut today. Collect stars, load the fuel and launch the rocket!',
      goal: 'Fill the rocket with fuel and launch it.',
      steps: [
        { id: 'stars', icon: '⭐', label: 'Collect 5 stars', labelAr: 'اجمع 5 نجوم', type: 'collect', target: 5 },
        { id: 'jump', icon: '☄️', label: 'Jump over 3 craters', labelAr: 'انط فوق 3 فوهات', type: 'jump', target: 3 },
        { id: 'fuel', icon: '⛽', label: 'Load 3 fuel cells', labelAr: 'حمّل 3 خزانات وقود', type: 'interact', target: 3 },
        { id: 'pad', icon: '🛬', label: 'Reach the launch pad', labelAr: 'اوصل لمنصة الإطلاق', type: 'zone', target: 1 },
        { id: 'launch', icon: '🚀', label: 'Launch the rocket', labelAr: 'اطلق الصاروخ', type: 'interact', target: 1 }
      ],
      stars: [[0, 1], [2, 3], [4]],
      world: [1800, 1400], start: [500, 1220],
      zones: { pad: [1400, 420, 115] },
      coins: [[700, 1080], [900, 920], [1100, 1060], [420, 860], [1250, 780]],
      obstacles: [[820, 1180, 150, 48], [1040, 980, 150, 48], [760, 700, 150, 48]],
      interacts: [
        { id: 'fuel', kind: 'fuel', x: 420, y: 600, label: 'Load' },
        { id: 'launch', kind: 'rocket', x: 1400, y: 420, label: 'Launch' }
      ]
    },
    {
      id: 6, theme: 'underwater', emoji: '🐠', name: 'The Pearl Crown', nameAr: 'تاج اللؤلؤة',
      story: 'The mermaid queen lost her pearl. Dive down, wake the clams and open the pearl chest.',
      goal: 'Open the pearl chest and get the crown back.',
      steps: [
        { id: 'shells', icon: '🐚', label: 'Collect 5 shells', labelAr: 'اجمع 5 أصداف', type: 'collect', target: 5 },
        { id: 'jump', icon: '🪸', label: 'Swim over 3 rocks', labelAr: 'اعوم فوق 3 صخور', type: 'jump', target: 3 },
        { id: 'clams', icon: '🦪', label: 'Wake 2 sleepy clams', labelAr: 'صحّي 2 محار', type: 'interact', target: 2 },
        { id: 'throne', icon: '👑', label: 'Reach the throne', labelAr: 'اوصل للعرش', type: 'zone', target: 1 },
        { id: 'pearl', icon: '🫧', label: 'Open the pearl chest', labelAr: 'افتح صندوق اللؤلؤة', type: 'interact', target: 1 }
      ],
      stars: [[0, 1], [2, 3], [4]],
      world: [1800, 1400], start: [900, 1240],
      zones: { throne: [900, 300, 110] },
      coins: [[640, 1080], [1180, 1080], [480, 880], [1320, 880], [900, 760]],
      obstacles: [[820, 1140, 150, 46], [1020, 900, 150, 46], [700, 620, 150, 46]],
      interacts: [
        { id: 'clams', kind: 'clam', x: 360, y: 520, label: 'Wake' },
        { id: 'clams', kind: 'clam', x: 1440, y: 520, label: 'Wake' },
        { id: 'pearl', kind: 'pearl', x: 900, y: 250, label: 'Open' }
      ]
    }
  ];

  /* --------------------------- game state ---------------------------- */
  const canvas = $('world');
  const ctx = canvas.getContext('2d');
  let view = { w: 960, h: 540, dpr: 1 };
  const cam = { x: 0, y: 0 };
  const G = {
    screen: 'intro',           // intro | map | brief | play | pause | complete | alldone
    mission: null,             // active mission definition
    state: null,               // active mission runtime
    bg: null,                  // prerendered background canvas
    time: 0, paused: false,
    hintTimer: 0, showHint: false,
    particles: [], floats: []
  };

  const player = {
    x: 0, y: 0, z: 0, vz: 0, dir: 'down', moving: false, anim: 0,
    speed: 240, radius: 20, jumpHeld: false, celebrate: 0, happy: 0, blink: 0, blinkTimer: 2
  };

  /* ------------------------- mission runtime ------------------------- */
  function buildState(mission, fresh) {
    const s = {
      mission: mission,
      steps: {},
      coins: mission.coins.map((c, i) => ({ x: c[0], y: c[1], taken: false, ph: i * 1.3 })),
      obstacles: mission.obstacles.map((o, i) => ({ x: o[0], y: o[1], w: o[2], h: o[3], jumped: false })),
      zones: {},
      interacts: mission.interacts.map((it, i) => ({ id: it.id, kind: it.kind, x: it.x, y: it.y, label: it.label, hiddenUntil: it.hiddenUntil || null, idx: i, used: false, anim: 0 })),
      stars: 0, completed: false, sinceProgress: 0, hint: null, celebrateT: 0
    };
    mission.steps.forEach((st) => { s.steps[st.id] = 0; });
    for (const k in mission.zones) {
      const z = mission.zones[k];
      s.zones[k] = { x: z[0], y: z[1], r: z[2], reached: false };
    }
    const saved = save.missions[mission.id];
    if (saved && !fresh && saved.steps) {
      mission.steps.forEach((st) => {
        const v = saved.steps[st.id];
        if (typeof v === 'number') s.steps[st.id] = clamp(v, 0, st.target);
      });
      const nc = s.steps['coins'] || s.steps['keys'] || s.steps['gems'] || s.steps['eggs'] || s.steps['stars'] || s.steps['shells'] || 0;
      s.coins.forEach((c, i) => { if (i < nc) c.taken = true; });
      s.obstacles.forEach((o, i) => { if (i < (s.steps['jump'] || 0)) o.jumped = true; });
      s.interacts.forEach((it) => { const st = stepById(it.id); if (st && s.steps[it.id] >= st.target) it.used = true; });
      for (const k in s.zones) if (s.steps[k] >= 1) s.zones[k].reached = true;
      s.stars = saved.stars || 0;
    }
    return s;
  }
  function stepById(id) { return G.mission ? G.mission.steps.find((s) => s.id === id) : null; }
  function stepIndex(id) { return G.mission ? G.mission.steps.findIndex((s) => s.id === id) : -1; }
  function stepsDoneCount() {
    let n = 0;
    G.mission.steps.forEach((st) => { if (G.state.steps[st.id] >= st.target) n++; });
    return n;
  }
  function progress(stepId, amount) {
    const st = stepById(stepId);
    if (!st || !G.state) return;
    const before = G.state.steps[stepId];
    if (before >= st.target) return;
    G.state.steps[stepId] = clamp(before + amount, 0, st.target);
    G.state.sinceProgress = 0;
    G.state.hint = null;
    const ms = missionSave(G.mission.id);
    ms.steps[stepId] = G.state.steps[stepId];
    persist();
    if (G.state.steps[stepId] >= st.target && before < st.target) {
      Sound.sfx('step');
      if (G.time - (G.lastPraise || -9) > 3.5) { G.lastPraise = G.time; toast(t('Nice!', 'برافو!'), 'blue'); }
    }
    refreshStars();
    UI.syncObjective();
  }
  function refreshStars() {
    const m = G.mission, s = G.state;
    let earned = 0;
    for (let g = 0; g < m.stars.length; g++) {
      const ok = m.stars[g].every((i) => s.steps[m.steps[i].id] >= m.steps[i].target);
      if (ok) earned = g + 1; else break;
    }
    if (earned > s.stars) {
      const from = s.stars;
      s.stars = earned;
      missionSave(m.id).stars = Math.max(missionSave(m.id).stars || 0, earned);
      persist();
      for (let i = from; i < earned; i++) UI.starEarned(i);
      Sound.sfx('star');
      toast(t('You Earned a Star!', 'كسبت نجمة!'), '');
      UI.syncStars();
    }
    const all = m.steps.every((st) => s.steps[st.id] >= st.target);
    if (all && !s.completed) {
      s.completed = true;
      const ms = missionSave(m.id);
      ms.done = true;
      ms.stars = 3;
      if (save.unlocked < Math.min(m.id + 1, MISSIONS.length)) save.unlocked = m.id + 1;
      persist();
      s.celebrateT = 1.6;
      player.celebrate = 2.4;
      Sound.sfx('win');
      burst(player.x, player.y, 40, ['#ffd93d', '#8fe36b', '#7fd0ff', '#ff9a9a']);
      setTimeout(() => UI.showComplete(), 1500);
    }
  }
  const t = (en, ar) => en;

  function startMission(id, opts) {
    opts = opts || {};
    const mission = MISSIONS.find((m) => m.id === id) || MISSIONS[0];
    G.mission = mission;
    G.state = buildState(mission, !!opts.fresh);
    player.x = mission.start[0];
    player.y = mission.start[1];
    player.z = 0; player.vz = 0; player.celebrate = 0; player.dir = 'down';
    cam.x = clamp(player.x - view.w / 2, 0, Math.max(0, mission.world[0] - view.w));
    cam.y = clamp(player.y - view.h / 2, 0, Math.max(0, mission.world[1] - view.h));
    G.bg = renderBackground(mission);
    G.particles.length = 0;
    G.floats.length = 0;
    G.hintTimer = 0;
    G.paused = false;
    Sound.resume();
    Sound.startMusic(mission.theme);
    UI.enterPlay();
  }

  /* --------------------------- collisions ---------------------------- */
  function circleRect(cx, cy, cr, r) {
    const nx = clamp(cx, r.x, r.x + r.w);
    const ny = clamp(cy, r.y, r.y + r.h);
    return dist2(cx, cy, nx, ny) < cr * cr;
  }
  function blocked(x, y) {
    const w = G.mission.world[0], h = G.mission.world[1];
    if (x < 30 || y < 30 || x > w - 30 || y > h - 30) return true;
    for (const o of G.state.obstacles) {
      if (player.z > o.h - 8) continue;
      if (circleRect(x, y, player.radius, o)) return true;
    }
    return false;
  }

  /* ----------------------------- update ------------------------------ */
  function update(dt) {
    G.time += dt;
    if (G.screen !== 'play' || G.paused || !G.state) return;
    const s = G.state;

    let dx = 0, dy = 0;
    if (input.left) dx -= 1;
    if (input.right) dx += 1;
    if (input.up) dy -= 1;
    if (input.down) dy += 1;
    const mag = Math.hypot(dx, dy);
    if (mag > 0) { dx /= mag; dy /= mag; }
    player.moving = mag > 0;
    if (mag > 0) {
      if (Math.abs(dx) >= Math.abs(dy)) player.dir = dx > 0 ? 'right' : 'left';
      else player.dir = dy > 0 ? 'down' : 'up';
      player.anim += dt * 9;
    } else {
      player.anim += dt * 2.2;
    }

    if (player.celebrate > 0) { player.celebrate -= dt; }

    const spd = player.speed;
    const nx = player.x + dx * spd * dt;
    if (!blocked(nx, player.y)) player.x = nx;
    const ny = player.y + dy * spd * dt;
    if (!blocked(player.x, ny)) player.y = ny;

    // jump
    if (input.jumpEdge) {
      input.jumpEdge = false;
      if (player.z <= 0.5) { player.vz = 700; Sound.sfx('jump'); }
    }
    if (player.z > 0 || player.vz > 0) {
      player.vz -= 2000 * dt;
      player.z += player.vz * dt;
      if (player.z <= 0) { player.z = 0; player.vz = 0; Sound.sfx('land'); burst(player.x, player.y + 14, 5, ['#ffffff', '#e9e2cf'], 0.5); }
    }

    // jump-over counting
    for (const o of s.obstacles) {
      if (o.jumped) continue;
      if (player.z > o.h * 0.55 && circleRect(player.x, player.y, player.radius + 6, o)) {
        o.jumped = true;
        burst(o.x + o.w / 2, o.y + o.h / 2, 8, ['#ffffff', '#ffe9a8'], 0.6);
        progress('jump', 1);
      }
    }

    // collectibles
    for (const c of s.coins) {
      if (c.taken) continue;
      if (dist2(player.x, player.y, c.x, c.y) < 46 * 46) {
        c.taken = true;
        Sound.sfx('coin');
        floatText(c.x, c.y - 10, '+1');
        burst(c.x, c.y, 10, ['#ffd93d', '#fff3b0'], 0.7);
        const cstep = ['coins', 'keys', 'gems', 'eggs', 'stars', 'shells'].find((k) => s.steps[k] !== undefined);
        if (cstep) progress(cstep, 1);
      }
    }

    // zones
    for (const k in s.zones) {
      const z = s.zones[k];
      if (z.reached) continue;
      if (dist2(player.x, player.y, z.x, z.y) < z.r * z.r) {
        z.reached = true;
        burst(z.x, z.y, 14, ['#8fe36b', '#ffffff'], 0.8);
        progress(k, 1);
      }
    }

    // interaction
    const near = nearestInteract();
    if (input.actionEdge) {
      input.actionEdge = false;
      if (near) doInteract(near);
      else Sound.sfx('nope');
    }

    // hint timer
    s.sinceProgress += dt;
    if (s.sinceProgress > 8 && !s.completed) {
      if (!s.hint) s.hint = hintTarget();
    }
    G.hintTimer = s.sinceProgress;

    // particles & floats
    for (let i = G.particles.length - 1; i >= 0; i--) {
      const p = G.particles[i];
      p.life -= dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 320 * dt;
      if (p.life <= 0) G.particles.splice(i, 1);
    }
    for (let i = G.floats.length - 1; i >= 0; i--) {
      const f = G.floats[i];
      f.life -= dt; f.y -= 34 * dt;
      if (f.life <= 0) G.floats.splice(i, 1);
    }
    for (const it of s.interacts) if (it.anim > 0) it.anim = Math.max(0, it.anim - dt);

    // camera
    const w = G.mission.world[0], h = G.mission.world[1];
    let tx = player.x - view.w / 2, ty = player.y - view.h / 2;
    if (w <= view.w) tx = (w - view.w) / 2; else tx = clamp(tx, 0, w - view.w);
    if (h <= view.h) ty = (h - view.h) / 2; else ty = clamp(ty, 0, h - view.h);
    const k = 1 - Math.pow(0.0015, dt);
    cam.x = lerp(cam.x, tx, k);
    cam.y = lerp(cam.y, ty, k);

    Sound.tick();
  }

  function nearestInteract() {
    let best = null, bd = 92 * 92;
    for (const it of G.state.interacts) {
      if (it.used) continue;
      if (it.hiddenUntil && G.state.steps[it.hiddenUntil] < (stepById(it.hiddenUntil) || { target: 1 }).target) continue;
      const d = dist2(player.x, player.y, it.x, it.y);
      if (d < bd) { bd = d; best = it; }
    }
    return best;
  }
  function doInteract(it) {
    const st = stepById(it.id);
    if (!st) return;
    const idx = stepIndex(it.id);
    const others = G.mission.steps.filter((x, i) => i < idx).every((x) => G.state.steps[x.id] >= x.target);
    if (!others) {
      Sound.sfx('nope');
      toast(t('Finish the other steps first!', 'خلّص الخطوات التانية الأول!'), 'blue');
      return;
    }
    it.anim = 0.6;
    player.happy = 1.2;
    burst(it.x, it.y - 10, 16, ['#ffd93b', '#ffffff', '#8fe36b'], 0.9);
    Sound.sfx('pop');
    progress(it.id, 1);
    if (G.state.steps[it.id] >= st.target) it.used = true;
  }
  function hintTarget() {
    const s = G.state;
    for (let i = 0; i < G.mission.steps.length; i++) {
      const st = G.mission.steps[i];
      if (s.steps[st.id] >= st.target) continue;
      if (st.type === 'zone') { const z = s.zones[st.id]; if (z) return { x: z.x, y: z.y }; }
      if (st.type === 'interact') { const it = s.interacts.find((q) => q.id === st.id && !q.used); if (it) return { x: it.x, y: it.y }; }
      if (st.type === 'collect') { const c = s.coins.find((q) => !q.taken); if (c) return { x: c.x, y: c.y }; }
      if (st.type === 'jump') { const o = s.obstacles.find((q) => !q.jumped); if (o) return { x: o.x + o.w / 2, y: o.y + o.h / 2 }; }
    }
    return null;
  }
  function burst(x, y, n, colors, scale) {
    scale = scale || 1;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, sp = (60 + Math.random() * 180) * scale;
      G.particles.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, life: 0.5 + Math.random() * 0.5, max: 1, color: colors[(Math.random() * colors.length) | 0], size: 3 + Math.random() * 4 });
    }
  }
  function floatText(x, y, txt) { G.floats.push({ x: x, y: y, text: txt, life: 0.9 }); }
  function toast(msg, cls) { UI.toast(msg, cls); }

  /* ---------------------------- rendering ---------------------------- */
  function renderBackground(mission) {
    const th = THEMES[mission.theme];
    const W = mission.world[0], H = mission.world[1];
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    const rand = rng(mission.id * 7717 + 13);

    const grd = g.createLinearGradient(0, 0, W, H);
    grd.addColorStop(0, th.ground);
    grd.addColorStop(0.5, th.ground2);
    grd.addColorStop(1, th.ground);
    g.fillStyle = grd;
    g.fillRect(0, 0, W, H);

    for (let i = 0; i < 90; i++) {
      const x = rand() * W, y = rand() * H, r = 40 + rand() * 120;
      g.globalAlpha = 0.18;
      g.fillStyle = rand() > 0.5 ? th.ground3 : th.ground2;
      g.beginPath(); g.ellipse(x, y, r, r * 0.62, rand() * TAU, 0, TAU); g.fill();
    }
    g.globalAlpha = 1;

    const pts = [mission.start];
    for (const k in mission.zones) pts.push([mission.zones[k][0], mission.zones[k][1]]);
    mission.interacts.forEach((it) => pts.push([it.x, it.y]));
    pts.sort((a, b) => b[1] - a[1]);
    g.strokeStyle = th.path;
    g.globalAlpha = 0.5;
    g.lineWidth = 92;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      g.quadraticCurveTo(a[0], (a[1] + b[1]) / 2, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
      g.quadraticCurveTo(b[0], (a[1] + b[1]) / 2, b[0], b[1]);
    }
    g.stroke();
    g.globalAlpha = 1;

    for (let i = 0; i < 70; i++) {
      const x = 60 + rand() * (W - 120), y = 70 + rand() * (H - 140);
      let tooClose = false;
      for (const p of pts) if (dist2(x, y, p[0], p[1]) < 150 * 150) tooClose = true;
      mission.obstacles.forEach((o) => { if (dist2(x, y, o[0] + o[2] / 2, o[1] + o[3] / 2) < 140 * 140) tooClose = true; });
      if (tooClose) continue;
      drawProp(g, mission.theme, x, y, 0.7 + rand() * 0.7, rand);
    }
    g.strokeStyle = 'rgba(0,0,0,0.12)';
    g.lineWidth = 24;
    g.strokeRect(12, 12, W - 24, H - 24);
    return cv;
  }

  function drawProp(g, theme, x, y, s, rand) {
    g.save();
    g.translate(x, y);
    g.scale(s, s);
    if (theme === 'forest') {
      if (rand() > 0.35) {
        g.fillStyle = '#8a5a2b';
        roundRect(g, -7, -46, 14, 46, 5); g.fill();
        g.fillStyle = '#3f8f3a';
        g.beginPath(); g.arc(0, -58, 30, 0, TAU); g.fill();
        g.fillStyle = '#4fa848';
        g.beginPath(); g.arc(-18, -46, 20, 0, TAU); g.arc(18, -46, 20, 0, TAU); g.fill();
        g.fillStyle = '#5cbb52';
        g.beginPath(); g.arc(4, -72, 18, 0, TAU); g.fill();
      } else {
        g.fillStyle = '#4fa848';
        g.beginPath(); g.arc(-12, 0, 14, Math.PI, TAU); g.arc(10, 0, 16, Math.PI, TAU); g.fill();
        g.fillStyle = '#ffd93d';
        for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(-14 + i * 12, -14 - i * 4, 3, 0, TAU); g.fill(); }
      }
    } else if (theme === 'castle') {
      g.fillStyle = '#cfc2ea';
      roundRect(g, -12, -84, 24, 84, 6); g.fill();
      g.fillStyle = '#b2a1d9';
      roundRect(g, -18, -96, 36, 14, 5); g.fill();
      g.fillStyle = 'rgba(255,220,120,0.75)';
      g.beginPath(); g.arc(0, -60, 8, 0, TAU); g.fill();
    } else if (theme === 'pirate') {
      if (rand() > 0.4) {
        g.strokeStyle = '#9a6b3a'; g.lineWidth = 9; g.lineCap = 'round';
        g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(10, -40, -6, -74); g.stroke();
        g.fillStyle = '#3f9b52';
        for (let i = 0; i < 5; i++) {
          g.save(); g.translate(-6, -74); g.rotate(-0.9 + i * 0.45);
          g.beginPath(); g.ellipse(24, 0, 24, 8, 0, 0, TAU); g.fill(); g.restore();
        }
      } else {
        g.fillStyle = 'rgba(70,180,215,0.5)';
        g.beginPath(); g.ellipse(0, 0, 34, 20, 0, 0, TAU); g.fill();
      }
    } else if (theme === 'dino') {
      g.fillStyle = '#4b7a2a';
      for (let i = 0; i < 4; i++) {
        g.save(); g.rotate(-0.7 + i * 0.45);
        g.beginPath(); g.ellipse(0, -22, 7, 24, 0, 0, TAU); g.fill(); g.restore();
      }
      g.fillStyle = '#5f9a34';
      g.beginPath(); g.ellipse(0, 0, 22, 9, 0, 0, TAU); g.fill();
    } else if (theme === 'space') {
      if (rand() > 0.6) {
        g.fillStyle = 'rgba(120,120,220,0.55)';
        g.beginPath(); g.arc(0, -10, 20, 0, TAU); g.fill();
        g.fillStyle = 'rgba(40,40,90,0.5)';
        g.beginPath(); g.ellipse(0, 0, 30, 8, 0, 0, TAU); g.fill();
      } else {
        g.fillStyle = '#ffffff';
        for (let i = 0; i < 4; i++) { g.globalAlpha = 0.5 + rand() * 0.5; g.beginPath(); g.arc((rand() - 0.5) * 40, -rand() * 40, 1.6 + rand() * 1.8, 0, TAU); g.fill(); }
        g.globalAlpha = 1;
      }
    } else {
      g.strokeStyle = '#2f8f6b'; g.lineWidth = 7; g.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        g.beginPath(); g.moveTo(-8 + i * 8, 0);
        g.quadraticCurveTo(-16 + i * 10, -30, -4 + i * 9, -62); g.stroke();
      }
      g.fillStyle = '#ff9ecb';
      g.beginPath(); g.arc(18, -14, 9, 0, TAU); g.fill();
    }
    g.restore();
  }

  function draw() {
    const th = G.mission ? THEMES[G.mission.theme] : THEMES.forest;
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.clearRect(0, 0, view.w, view.h);
    if (G.screen !== 'play' && G.screen !== 'pause' && G.screen !== 'complete') {
      ctx.fillStyle = '#123';
      ctx.fillRect(0, 0, view.w, view.h);
      return;
    }
    const s = G.state;
    ctx.save();
    ctx.translate(-cam.x, -cam.y);
    if (G.bg) ctx.drawImage(G.bg, 0, 0);

    for (const k in s.zones) {
      const z = s.zones[k];
      const st = stepById(k);
      const done = s.steps[k] >= (st ? st.target : 1);
      ctx.save();
      ctx.globalAlpha = done ? 0.18 : 0.42;
      const grd = ctx.createRadialGradient(z.x, z.y, 8, z.x, z.y, z.r);
      grd.addColorStop(0, done ? 'rgba(140,230,140,0.9)' : 'rgba(255,240,160,0.9)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grd;
      ctx.beginPath(); ctx.ellipse(z.x, z.y, z.r, z.r * 0.7, 0, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = done ? '#7fd06b' : '#ffe9a8';
      ctx.lineWidth = 4; ctx.setLineDash([12, 10]);
      ctx.beginPath(); ctx.ellipse(z.x, z.y, z.r, z.r * 0.7, 0, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
      // landmark icon inside the zone so the child sees where to go
      const icon = ZONE_ICON[k] || '📍';
      ctx.globalAlpha = done ? 0.55 : 1;
      ctx.font = '40px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji","Noto Emoji",sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(icon, z.x, z.y - 6 + Math.sin(G.time * 2.4) * 4);
      ctx.textBaseline = 'alphabetic';
      ctx.restore();
    }

    const ents = [];
    s.coins.forEach((c) => { if (!c.taken) ents.push({ y: c.y, kind: 'coin', o: c }); });
    s.obstacles.forEach((o) => ents.push({ y: o.y + o.h, kind: 'obs', o: o }));
    s.interacts.forEach((it) => {
      if (it.hiddenUntil && s.steps[it.hiddenUntil] < (stepById(it.hiddenUntil) || { target: 1 }).target) return;
      ents.push({ y: it.y, kind: 'int', o: it });
    });
    ents.push({ y: player.y, kind: 'player', o: player });
    ents.sort((a, b) => a.y - b.y);
    for (const e of ents) {
      if (e.kind === 'coin') drawCollectible(e.o, G.mission.theme);
      else if (e.kind === 'obs') drawObstacle(e.o, G.mission.theme);
      else if (e.kind === 'int') drawInteract(e.o, G.mission.theme);
      else drawLeoWorld();
    }

    for (const p of G.particles) {
      ctx.globalAlpha = clamp(p.life * 1.6, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    ctx.font = 'bold 22px "Trebuchet MS", sans-serif';
    for (const f of G.floats) {
      ctx.globalAlpha = clamp(f.life, 0, 1);
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 4;
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;

    if (s.hint) {
      const hx = s.hint.x, hy = s.hint.y - 60 + Math.sin(G.time * 6) * 10;
      ctx.save();
      ctx.translate(hx, hy);
      ctx.fillStyle = '#ffd93d';
      ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, 26); ctx.lineTo(-20, -6); ctx.lineTo(20, -6); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    const near = nearestInteract();
    if (near) {
      ctx.save();
      ctx.translate(near.x, near.y - 58 + Math.sin(G.time * 4) * 4);
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      roundRect(ctx, -38, -18, 76, 30, 15); ctx.fill();
      ctx.fillStyle = '#2f8f5b';
      ctx.font = 'bold 15px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('✋ ' + (near.label || 'Use'), 0, 3);
      ctx.restore();
    }
    ctx.restore();

    ctx.save();
    const vg = ctx.createRadialGradient(view.w / 2, view.h / 2, Math.min(view.w, view.h) * 0.35, view.w / 2, view.h / 2, Math.max(view.w, view.h) * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, th.fog);
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, view.w, view.h);
    ctx.restore();
  }

  const ZONE_ICON = {
    bridge: '\u{1F309}', findchest: '\u{1F50D}', gate: '\u{1F6AA}', xmark: '\u274C',
    nest: '\u{1FAB9}', pad: '\u{1F6EC}', throne: '\u{1F451}'
  };

  const COLLECT = {
    forest: { type: 'coin' }, castle: { type: 'key' }, pirate: { type: 'gem' },
    dino: { type: 'egg' }, space: { type: 'star' }, underwater: { type: 'shell' }
  };

  function drawCollectible(c, theme) {
    const kind = (COLLECT[theme] || COLLECT.forest).type;
    const bob = Math.sin(G.time * 3 + c.ph) * 5;
    const x = c.x, y = c.y + bob;
    ctx.save();
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(x, c.y + 16, 14, 6, 0, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.translate(x, y);
    if (kind === 'coin') {
      ctx.fillStyle = '#ffcc22'; ctx.strokeStyle = '#c98a00'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, 15, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff3a8';
      ctx.beginPath(); ctx.arc(-4, -4, 4, 0, TAU); ctx.fill();
    } else if (kind === 'key') {
      ctx.fillStyle = '#ffd93d'; ctx.strokeStyle = '#c98a00'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, -6, 9, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillRect(-3, 0, 6, 18);
      ctx.fillRect(-3, 12, 12, 5);
    } else if (kind === 'gem') {
      ctx.fillStyle = '#5ee0ff'; ctx.strokeStyle = '#1b8fb0'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(14, -2); ctx.lineTo(0, 16); ctx.lineTo(-14, -2); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(6, -3); ctx.lineTo(0, 3); ctx.lineTo(-6, -3); ctx.closePath(); ctx.fill();
    } else if (kind === 'egg') {
      ctx.fillStyle = '#fff6e0'; ctx.strokeStyle = '#cbb894'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(0, 0, 12, 16, 0, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#9ad46b';
      ctx.beginPath(); ctx.arc(-4, 2, 3.4, 0, TAU); ctx.arc(4, -4, 3, 0, TAU); ctx.fill();
    } else if (kind === 'star') {
      ctx.fillStyle = '#ffe45c'; ctx.strokeStyle = '#e0a400'; ctx.lineWidth = 3;
      starPath(ctx, 0, 0, 17, 8, 5);
      ctx.fill(); ctx.stroke();
    } else {
      ctx.fillStyle = '#ffd0e8'; ctx.strokeStyle = '#e08ab5'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 4, 14, Math.PI, TAU); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-14, 4); ctx.lineTo(0, 18); ctx.lineTo(14, 4); ctx.stroke();
    }
    ctx.restore();
  }
  function starPath(g, cx, cy, R, r, n) {
    g.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const rad = i % 2 ? r : R;
      const a = (i * Math.PI) / n - Math.PI / 2;
      const px = cx + Math.cos(a) * rad, py = cy + Math.sin(a) * rad;
      i ? g.lineTo(px, py) : g.moveTo(px, py);
    }
    g.closePath();
  }

  function drawObstacle(o, theme) {
    const x = o.x, y = o.y, w = o.w, h = o.h;
    ctx.save();
    ctx.globalAlpha = 0.22; ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(x + w / 2, y + h + 4, w * 0.5, 9, 0, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
    if (theme === 'forest') {
      ctx.fillStyle = '#a9764a'; roundRect(ctx, x, y, w, h, h / 2); ctx.fill();
      ctx.fillStyle = '#c08c5a'; roundRect(ctx, x + 4, y + 4, w - 8, h / 2.4, h / 4); ctx.fill();
      ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x + w - 12, y + h / 2, h / 3, 0, TAU); ctx.stroke();
    } else if (theme === 'castle') {
      ctx.fillStyle = '#8f7fc0'; roundRect(ctx, x, y, w, h, 8); ctx.fill();
      ctx.fillStyle = '#b2a1d9'; roundRect(ctx, x + 5, y + 5, w - 10, h / 2.6, 6); ctx.fill();
      ctx.fillStyle = '#6f5fa8';
      for (let i = 0; i < 4; i++) ctx.fillRect(x + 12 + i * 30, y + h - 12, 14, 8);
    } else if (theme === 'pirate') {
      ctx.fillStyle = '#a9713c'; roundRect(ctx, x, y - 10, w, h + 10, 12); ctx.fill();
      ctx.fillStyle = '#c98a4a'; roundRect(ctx, x + 6, y - 4, w - 12, h / 2, 8); ctx.fill();
      ctx.fillStyle = '#6b4a22';
      ctx.fillRect(x, y + 6, w, 6); ctx.fillRect(x, y + h - 10, w, 6);
    } else if (theme === 'dino') {
      ctx.fillStyle = '#8d8d95';
      ctx.beginPath();
      ctx.moveTo(x + 10, y + h); ctx.lineTo(x + 4, y + 14); ctx.lineTo(x + w * 0.4, y);
      ctx.lineTo(x + w - 6, y + 10); ctx.lineTo(x + w, y + h); ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#a9a9b2';
      ctx.beginPath(); ctx.moveTo(x + 20, y + h); ctx.lineTo(x + 18, y + 22); ctx.lineTo(x + w * 0.45, y + 10); ctx.lineTo(x + w * 0.45, y + h); ctx.closePath(); ctx.fill();
    } else if (theme === 'space') {
      ctx.fillStyle = 'rgba(15,15,35,0.85)';
      ctx.beginPath(); ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 1.6, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#6f6fd6'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 1.6, 0, 0, TAU); ctx.stroke();
    } else {
      ctx.fillStyle = '#2f8f6b';
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.ellipse(x + 24 + i * 42, y + h / 2, 20, h / 1.6, 0, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = '#ff9ecb';
      ctx.beginPath(); ctx.arc(x + w * 0.5, y + 6, 8, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function drawInteract(it, theme) {
    const x = it.x, y = it.y;
    const used = it.used;
    const pop = it.anim > 0 ? 1 + Math.sin(it.anim * 18) * 0.08 : 1;
    ctx.save();
    ctx.globalAlpha = 0.22; ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(x, y + 8, 30, 11, 0, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.translate(x, y);
    ctx.scale(pop, pop);
    const glow = Math.sin(G.time * 3) * 0.25 + 0.75;
    if (it.kind === 'chest' || it.kind === 'pearl') {
      // chest
      ctx.fillStyle = '#8a5a2b';
      roundRect(ctx, -34, -34, 68, 40, 8); ctx.fill();
      ctx.fillStyle = '#a9713c';
      roundRect(ctx, -34, -34, 68, 12, 6); ctx.fill();
      ctx.fillStyle = '#ffd93d';
      ctx.fillRect(-6, -26, 12, 16);
      if (used) {
        ctx.save();
        ctx.translate(0, -34);
        ctx.rotate(-0.85);
        ctx.fillStyle = '#8a5a2b';
        roundRect(ctx, -34, -18, 68, 18, 8); ctx.fill();
        ctx.restore();
        ctx.globalAlpha = 0.75 * glow;
        const g2 = ctx.createRadialGradient(0, -30, 4, 0, -30, 70);
        g2.addColorStop(0, it.kind === 'pearl' ? '#ffffff' : '#fff3a8');
        g2.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g2;
        ctx.beginPath(); ctx.arc(0, -30, 70, 0, TAU); ctx.fill();
        ctx.globalAlpha = 1;
        if (it.kind === 'pearl') {
          ctx.fillStyle = '#fff';
          ctx.beginPath(); ctx.arc(0, -34, 11, 0, TAU); ctx.fill();
          ctx.fillStyle = 'rgba(190,235,255,0.9)';
          ctx.beginPath(); ctx.arc(-3, -37, 4, 0, TAU); ctx.fill();
        }
      }
    } else if (it.kind === 'crystal') {
      ctx.fillStyle = '#6f5fa8';
      roundRect(ctx, -16, -6, 32, 16, 5); ctx.fill();
      ctx.fillStyle = used ? '#8fe9ff' : '#5e86c9';
      ctx.strokeStyle = used ? '#4fc3e8' : '#3f5f96';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, -58); ctx.lineTo(16, -20); ctx.lineTo(0, -8); ctx.lineTo(-16, -20); ctx.closePath();
      ctx.fill(); ctx.stroke();
      if (used) {
        ctx.globalAlpha = 0.6 * glow;
        const g2 = ctx.createRadialGradient(0, -32, 4, 0, -32, 52);
        g2.addColorStop(0, '#bff4ff'); g2.addColorStop(1, 'rgba(190,244,255,0)');
        ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(0, -32, 52, 0, TAU); ctx.fill();
        ctx.globalAlpha = 1;
      }
    } else if (it.kind === 'gate') {
      ctx.fillStyle = used ? '#6f5fa8' : '#5b4b8f';
      roundRect(ctx, -46, -100, 18, 104, 8); ctx.fill();
      roundRect(ctx, 28, -100, 18, 104, 8); ctx.fill();
      ctx.fillStyle = '#7c6bb5';
      roundRect(ctx, -52, -116, 104, 22, 10); ctx.fill();
      if (!used) {
        ctx.fillStyle = '#c9b06b';
        for (let i = 0; i < 4; i++) ctx.fillRect(-28 + i * 16, -96, 7, 100);
      } else {
        ctx.globalAlpha = 0.35; ctx.fillStyle = '#ffd93d';
        ctx.fillRect(-30, -96, 60, 100); ctx.globalAlpha = 1;
      }
    } else if (it.kind === 'dig') {
      const digs = G.state ? (G.state.steps[it.id] || 0) : 0;
      ctx.fillStyle = '#e2c47e';
      ctx.beginPath(); ctx.ellipse(0, 0, 40, 20, 0, 0, TAU); ctx.fill();
      if (digs > 0) {
        ctx.fillStyle = '#8a6b3a';
        ctx.beginPath(); ctx.ellipse(0, 0, 16 + digs * 6, 8 + digs * 3, 0, 0, TAU); ctx.fill();
      }
      ctx.strokeStyle = '#7a4a1a'; ctx.lineWidth = 5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-14, -14); ctx.lineTo(14, 14); ctx.moveTo(14, -14); ctx.lineTo(-14, 14); ctx.stroke();
    } else if (it.kind === 'dino') {
      ctx.fillStyle = '#7fc95a';
      ctx.beginPath(); ctx.ellipse(0, -26, 26, 22, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(0, -56, 17, 0, TAU); ctx.fill();
      ctx.fillStyle = '#5fa83e';
      for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(-14 + i * 14, -70, 6, 0, TAU); ctx.fill(); }
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(-6, -58, 5, 0, TAU); ctx.arc(7, -58, 5, 0, TAU); ctx.fill();
      ctx.fillStyle = '#20323f';
      ctx.beginPath(); ctx.arc(-6, -58, 2.6, 0, TAU); ctx.arc(7, -58, 2.6, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#20323f'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(0, -50, 6, 0.2, Math.PI - 0.2); ctx.stroke();
      if (used) { ctx.fillStyle = '#4b7a2a'; ctx.beginPath(); ctx.ellipse(0, -46, 6, 4, 0, 0, TAU); ctx.fill(); }
    } else if (it.kind === 'nest') {
      ctx.fillStyle = '#a9713c';
      ctx.beginPath(); ctx.ellipse(0, -6, 40, 20, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#8a5a2b';
      ctx.beginPath(); ctx.ellipse(0, -10, 30, 13, 0, 0, TAU); ctx.fill();
      if (used) {
        for (let i = 0; i < 4; i++) {
          ctx.fillStyle = '#fff6e0';
          ctx.beginPath(); ctx.ellipse(-18 + i * 12, -18 - (i % 2) * 4, 7, 9, 0, 0, TAU); ctx.fill();
        }
      }
    } else if (it.kind === 'fuel') {
      ctx.fillStyle = used ? '#8a94a0' : '#ff9a3d';
      roundRect(ctx, -16, -40, 32, 42, 7); ctx.fill();
      ctx.fillStyle = used ? '#6f7883' : '#ffcf8a';
      roundRect(ctx, -10, -46, 20, 10, 4); ctx.fill();
      ctx.fillStyle = '#3a4b57';
      ctx.font = 'bold 16px "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('⛽', 0, -14);
    } else if (it.kind === 'rocket') {
      ctx.fillStyle = '#dfe6ee';
      ctx.beginPath(); ctx.moveTo(0, -110); ctx.quadraticCurveTo(22, -70, 22, -20); ctx.lineTo(-22, -20); ctx.quadraticCurveTo(-22, -70, 0, -110); ctx.fill();
      ctx.fillStyle = '#e05a5a';
      ctx.beginPath(); ctx.moveTo(0, -110); ctx.quadraticCurveTo(14, -86, 14, -66); ctx.lineTo(-14, -66); ctx.quadraticCurveTo(-14, -86, 0, -110); ctx.fill();
      ctx.fillStyle = '#5e86c9';
      ctx.beginPath(); ctx.arc(0, -50, 8, 0, TAU); ctx.fill();
      ctx.fillStyle = '#c9d3de';
      ctx.beginPath(); ctx.moveTo(-22, -30); ctx.lineTo(-38, -4); ctx.lineTo(-22, -12); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(22, -30); ctx.lineTo(38, -4); ctx.lineTo(22, -12); ctx.closePath(); ctx.fill();
      if (used) {
        ctx.globalAlpha = 0.75;
        ctx.fillStyle = '#ffd93d';
        ctx.beginPath(); ctx.moveTo(-12, -18); ctx.lineTo(0, 22 + Math.sin(G.time * 20) * 8); ctx.lineTo(12, -18); ctx.closePath(); ctx.fill();
        ctx.globalAlpha = 1;
      }
    } else if (it.kind === 'clam') {
      ctx.fillStyle = '#f2c6d8';
      if (used) {
        ctx.beginPath(); ctx.arc(0, -4, 26, Math.PI, TAU); ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(0, -6, 9, 0, TAU); ctx.fill();
      } else {
        ctx.beginPath(); ctx.ellipse(0, 0, 26, 16, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#d99ab6'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(-26, 0); ctx.lineTo(26, 0); ctx.stroke();
      }
    }
    ctx.restore();
  }

  /* ------------------------- Leo the Explorer ------------------------ */
  function drawLeo(g, x, y, s, o) {
    const dir = o.dir || 'down';
    const walk = o.moving ? Math.sin(o.anim * 2) : 0;
    const bob = o.moving ? Math.abs(Math.sin(o.anim * 2)) * 2.2 : Math.sin(G.time * 2) * 1.6;
    const air = o.z > 1;
    const cel = (o.celebrate || 0) > 0;
    const happy = (o.happy || 0) > 0;
    const blink = (G.time % 3.4) < 0.1 && !cel;
    const skin = '#f7c9a3', skinD = '#e2ab84', shirt = '#f0c078', shirtD = '#d8a055',
      shorts = '#6b8f4a', boot = '#5a3a1d', hat = '#c98f4e', hatD = '#a9713c', pack = '#8a5a2b';
    g.save();
    g.translate(x, y);
    g.scale(s * (dir === 'left' ? -1 : 1), s);
    g.translate(0, -bob);
    if (cel) g.rotate(Math.sin(G.time * 12) * 0.06);

    const legSwing = air ? 0.55 : walk * 0.6;
    // legs
    for (const side of [-1, 1]) {
      g.save();
      g.translate(side * 7, -22);
      g.rotate(side * legSwing * (air ? 1 : 1));
      g.fillStyle = skin;
      roundRect(g, -5, 0, 10, 18, 5); g.fill();
      g.fillStyle = boot;
      roundRect(g, -6, 15, 13, 9, 4); g.fill();
      g.restore();
    }
    // backpack behind
    if (dir !== 'up') {
      g.fillStyle = pack;
      roundRect(g, -26, -50, 12, 26, 6); g.fill();
    }
    // body
    g.fillStyle = shirt;
    roundRect(g, -15, -54, 30, 34, 11); g.fill();
    g.fillStyle = shirtD;
    roundRect(g, -15, -30, 30, 8, 4); g.fill();
    g.fillStyle = shorts;
    roundRect(g, -15, -24, 30, 8, 4); g.fill();
    // neckerchief
    g.fillStyle = '#d9453d';
    g.beginPath(); g.moveTo(-9, -54); g.lineTo(9, -54); g.lineTo(0, -44); g.closePath(); g.fill();
    if (dir === 'up') {
      g.fillStyle = pack;
      roundRect(g, -15, -50, 30, 26, 9); g.fill();
      g.fillStyle = '#6f4a22';
      roundRect(g, -11, -46, 22, 6, 3); g.fill();
    }
    // arms (drawn after the body, angled outward so they always read as arms)
    const armSwing = cel ? -1.15 : air ? -0.9 : walk * 0.55;
    for (const side of [-1, 1]) {
      g.save();
      g.translate(side * 12, -50);
      g.rotate(-side * (0.45 + armSwing));
      g.strokeStyle = shirtD;
      g.lineWidth = 8.5;
      g.lineCap = 'round';
      g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 17); g.stroke();
      g.fillStyle = skin;
      g.beginPath(); g.arc(0, 19.5, 5.6, 0, TAU); g.fill();
      g.restore();
    }
    // head
    g.fillStyle = skin;
    g.beginPath(); g.arc(0, -68, 18, 0, TAU); g.fill();
    if (dir !== 'up') {
      // ears
      g.fillStyle = skinD;
      g.beginPath(); g.arc(-17, -66, 4.5, 0, TAU); g.arc(17, -66, 4.5, 0, TAU); g.fill();
      // eyes
      if (blink) {
        g.strokeStyle = '#3a2a1a'; g.lineWidth = 2.4; g.lineCap = 'round';
        g.beginPath(); g.moveTo(-9, -70); g.lineTo(-3, -70); g.moveTo(3, -70); g.lineTo(9, -70); g.stroke();
      } else if (cel || happy) {
        g.strokeStyle = '#3a2a1a'; g.lineWidth = 2.6; g.lineCap = 'round';
        g.beginPath(); g.arc(-7.5, -69, 4.2, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
        g.beginPath(); g.arc(7.5, -69, 4.2, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
      } else {
        g.fillStyle = '#fff';
        g.beginPath(); g.arc(-6.5, -69, 5.6, 0, TAU); g.arc(6.5, -69, 5.6, 0, TAU); g.fill();
        g.fillStyle = '#2b2b3a';
        const look = dir === 'left' ? -1.5 : dir === 'right' ? 1.5 : 0;
        g.beginPath(); g.arc(-6.5 + look, -69, 2.7, 0, TAU); g.arc(6.5 + look, -69, 2.7, 0, TAU); g.fill();
      }
      // cheeks
      g.fillStyle = 'rgba(240,140,120,0.45)';
      g.beginPath(); g.arc(-13, -61, 4, 0, TAU); g.arc(13, -61, 4, 0, TAU); g.fill();
      // mouth
      g.strokeStyle = '#8a4a2a'; g.lineWidth = 2.2; g.lineCap = 'round';
      if (cel || happy) {
        g.beginPath(); g.arc(0, -62, 6, 0.15, Math.PI - 0.15); g.stroke();
        g.fillStyle = '#b9523f';
        g.beginPath(); g.arc(0, -60, 4, 0.1, Math.PI - 0.1); g.fill();
      } else if (air) {
        g.fillStyle = '#b9523f';
        g.beginPath(); g.ellipse(0, -61, 4, 5, 0, 0, TAU); g.fill();
      } else {
        g.beginPath(); g.arc(0, -64, 5, 0.25, Math.PI - 0.25); g.stroke();
      }
    }
    // explorer hat
    g.fillStyle = hatD;
    g.beginPath(); g.ellipse(0, -84, 27, 9, 0, 0, TAU); g.fill();
    g.fillStyle = hat;
    g.beginPath(); g.ellipse(0, -86, 25, 8, 0, 0, TAU); g.fill();
    roundRect(g, -14, -102, 28, 18, 8); g.fill();
    g.fillStyle = '#7a4a1a';
    roundRect(g, -14, -91, 28, 5, 2.5); g.fill();
    g.restore();
  }

  function drawLeoWorld() {
    const sx = player.x, sy = player.y;
    ctx.save();
    const sh = clamp(1 - player.z / 190, 0.4, 1);
    ctx.globalAlpha = 0.26 * sh;
    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(sx, sy + 5, 23 * sh, 9 * sh, 0, 0, TAU); ctx.fill();
    ctx.restore();
    drawLeo(ctx, sx, sy - player.z, 1, {
      dir: player.dir, moving: player.moving, anim: player.anim,
      z: player.z, celebrate: player.celebrate, happy: player.happy
    });
  }

  /* intro portrait */
  const introCv = $('leoIntro');
  const introCtx = introCv ? introCv.getContext('2d') : null;
  function drawIntroPortrait() {
    if (!introCtx) return;
    const w = introCv.width, h = introCv.height;
    introCtx.clearRect(0, 0, w, h);
    introCtx.save();
    introCtx.translate(w / 2, h - 26);
    introCtx.scale(2.1, 2.1);
    introCtx.globalAlpha = 0.22;
    introCtx.fillStyle = '#000';
    introCtx.beginPath(); introCtx.ellipse(0, 4, 22, 8, 0, 0, TAU); introCtx.fill();
    introCtx.globalAlpha = 1;
    introCtx.restore();
    drawLeo(introCtx, w / 2, h - 26, 2.1, {
      dir: 'down', moving: false, anim: 0, z: 0,
      celebrate: (Math.floor(G.time / 3) % 2 === 0) ? 0 : 0,
      happy: true
    });
  }

  /* ------------------------------- UI -------------------------------- */
  const SCREENS = ['screenIntro', 'screenMap', 'screenBrief', 'screenPause', 'screenComplete', 'screenAllDone'];
  const UI = {
    show(name) {
      SCREENS.forEach((id) => $(id).classList.toggle('hidden', id !== name));
      const playing = !name;
      $('hud').classList.toggle('hidden', !playing);
      $('controls').classList.toggle('hidden', !playing);
      if (name === 'screenIntro') G.screen = 'intro';
      else if (name === 'screenMap') G.screen = 'map';
      else if (name === 'screenBrief') G.screen = 'brief';
      else if (name === 'screenPause') G.screen = 'pause';
      else if (name === 'screenComplete') G.screen = 'complete';
      else if (name === 'screenAllDone') G.screen = 'alldone';
      else G.screen = 'play';
    },
    enterPlay() {
      this.show(null);
      G.paused = false;
      $('hudMissionNo').textContent = 'Mission ' + G.mission.id;
      $('hudMissionName').textContent = G.mission.name;
      const th = THEMES[G.mission.theme];
      document.querySelector('meta[name=theme-color]').setAttribute('content', th.accent);
      this.syncStars();
      this.syncObjective();
      this.syncCounter();
      toast('Mission ' + G.mission.id + ': ' + G.mission.name, 'green');
    },
    syncStars() {
      const slots = $('hudStars').querySelectorAll('.star-slot');
      slots.forEach((el, i) => el.classList.toggle('on', i < (G.state ? G.state.stars : 0)));
    },
    syncCounter() {
      const s = G.state;
      if (!s) return;
      const ck = ['coins', 'keys', 'gems', 'eggs', 'stars', 'shells'].find((k) => s.steps[k] !== undefined);
      const st = ck ? stepById(ck) : null;
      const ico = { forest: '🪙', castle: '🗝️', pirate: '💠', dino: '🥚', space: '⭐', underwater: '🐚' }[G.mission.theme] || '🪙';
      $('counterIco').textContent = ico;
      $('counterVal').textContent = st ? (s.steps[ck] + '/' + st.target) : '0';
    },
    syncObjective() {
      const s = G.state;
      if (!s) return;
      const done = stepsDoneCount(), total = G.mission.steps.length;
      $('objTitle').textContent = 'Mission ' + G.mission.id + ' goal';
      $('objGoal').textContent = G.mission.goal;
      $('objCount').textContent = done + ' / ' + total;
      $('objBar').style.width = Math.round((done / total) * 100) + '%';
      const ul = $('objSteps');
      ul.innerHTML = '';
      const nextIdx = G.mission.steps.findIndex((st) => s.steps[st.id] < st.target);
      G.mission.steps.forEach((st, i) => {
        const li = document.createElement('li');
        const isDone = s.steps[st.id] >= st.target;
        li.className = isDone ? 'done' : (i === nextIdx ? 'next' : '');
        const prog = st.target > 1 ? ' (' + s.steps[st.id] + '/' + st.target + ')' : '';
        li.innerHTML = '<span class="tick">' + (isDone ? '✅' : st.icon) + '</span><span>' + st.label + prog + '</span>';
        ul.appendChild(li);
      });
      this.syncCounter();
    },
    starEarned(i) {
      const slot = $('hudStars').querySelectorAll('.star-slot')[i];
      const fx = $('starFx');
      const el = document.createElement('div');
      el.className = 'fly-star';
      el.textContent = '★';
      const target = slot ? slot.getBoundingClientRect() : { left: innerWidth / 2, top: 40 };
      el.style.left = (target.left - 10) + 'px';
      el.style.top = (target.top + 10) + 'px';
      fx.appendChild(el);
      setTimeout(() => el.remove(), 1200);
      setTimeout(() => { if (slot) slot.classList.add('on'); }, 420);
      this.confetti(18);
    },
    confetti(n) {
      const fx = $('starFx');
      if (fx.querySelectorAll('.confetti').length > 70) return;
      const colors = ['#ffd93d', '#8fe36b', '#7fd0ff', '#ff9a9a', '#c78bff', '#ffb43d'];
      for (let i = 0; i < n; i++) {
        const d = document.createElement('div');
        d.className = 'confetti';
        d.style.left = (Math.random() * 100) + '%';
        d.style.top = '-20px';
        d.style.background = colors[(Math.random() * colors.length) | 0];
        d.style.animationDuration = (1.6 + Math.random() * 1.6) + 's';
        d.style.animationDelay = (Math.random() * 0.4) + 's';
        fx.appendChild(d);
        setTimeout(() => d.remove(), 3600);
      }
    },
    toast(msg, cls) {
      const box = $('toasts');
      while (box.children.length >= 2) box.removeChild(box.firstChild);
      const el = document.createElement('div');
      el.className = 'toast ' + (cls || '');
      el.textContent = msg;
      box.appendChild(el);
      setTimeout(() => el.remove(), 1700);
    },
    buildMap() {
      const grid = $('mapGrid');
      grid.innerHTML = '';
      $('mapTotalStars').textContent = totalStars();
      MISSIONS.forEach((m) => {
        const ms = save.missions[m.id] || { stars: 0, done: false };
        const locked = m.id > save.unlocked;
        const card = document.createElement('button');
        card.className = 'map-card w' + m.id + (locked ? ' locked' : '');
        let starsHtml = '';
        for (let i = 0; i < 3; i++) starsHtml += '<span class="' + (i < ms.stars ? 'on' : '') + '">★</span>';
        card.innerHTML =
          '<div class="mc-emoji">' + m.emoji + '</div>' +
          '<div class="mc-name">' + m.name + '</div>' +
          '<div class="mc-sub ar" dir="rtl">' + m.nameAr + '</div>' +
          '<div class="mc-stars">' + starsHtml + '</div>' +
          (ms.done ? '<div class="mc-done">✅</div>' : '') +
          (locked ? '<div class="mc-lock">🔒</div>' : '');
        card.addEventListener('click', () => {
          Sound.resume();
          if (locked) { Sound.sfx('nope'); UI.toast('Finish the mission before to unlock it!', 'blue'); return; }
          Sound.sfx('click');
          UI.showBrief(m.id);
        });
        grid.appendChild(card);
      });
    },
    showBrief(id) {
      const m = MISSIONS.find((x) => x.id === id);
      const ms = save.missions[id] || { stars: 0 };
      $('briefNo').textContent = 'Mission ' + m.id;
      $('briefIcon').textContent = m.emoji;
      $('briefTitle').textContent = m.name;
      $('briefTitleAr').textContent = m.nameAr;
      $('briefStory').textContent = m.story;
      $('briefGoal').textContent = m.goal;
      const ol = $('briefSteps');
      ol.innerHTML = '';
      m.steps.forEach((st) => {
        const li = document.createElement('li');
        li.innerHTML = '<b>' + st.icon + '</b> ' + st.label;
        ol.appendChild(li);
      });
      const bs = $('briefStars').querySelectorAll('span');
      bs.forEach((el, i) => el.classList.toggle('on', i < (ms.stars || 0)));
      this.show('screenBrief');
      G.briefMission = id;
    },
    showComplete() {
      const m = G.mission;
      const isLast = m.id >= MISSIONS.length;
      const allDone = MISSIONS.every((x) => (save.missions[x.id] || {}).done);
      if (allDone) {
        this.show('screenAllDone');
        this.confetti(80);
        return;
      }
      $('completeTitle').textContent = 'Mission ' + m.id + ' Complete!';
      $('completeMsg').textContent = isLast ? 'You earned all 3 stars!' : 'You earned all 3 stars! Mission ' + (m.id + 1) + ' is unlocked.';
      const bs = document.querySelectorAll('#screenComplete .big-stars .bs');
      bs.forEach((el, i) => { el.classList.remove('on'); setTimeout(() => el.classList.add('on'), 150 + i * 220); });
      const nextBtn = $('btnNextMission');
      nextBtn.style.display = (m.id < MISSIONS.length) ? '' : 'none';
      this.show('screenComplete');
      this.confetti(60);
      Sound.sfx('star');
    },
    togglePause() {
      if (G.screen === 'play') {
        G.paused = true;
        this.show('screenPause');
        Sound.stopMusic();
      } else if (G.screen === 'pause') {
        G.paused = false;
        this.show(null);
        Sound.startMusic(G.mission.theme);
      }
    },
    toggleSound() {
      Sound.setMuted(!Sound.muted);
      Sound.resume();
      if (!Sound.muted && G.screen === 'play') Sound.startMusic(G.mission.theme);
      this.syncSoundButtons();
      if (!Sound.muted) Sound.sfx('click');
    },
    syncSoundButtons() {
      const on = !Sound.muted;
      $('btnSound').textContent = on ? '🔊' : '🔇';
      $('btnPauseSound').textContent = on ? '🔊 Sound: On' : '🔇 Sound: Off';
    }
  };
  G.briefMission = 1;

  /* ------------------------------ wiring ----------------------------- */
  function wire() {
    $('btnPlay').addEventListener('click', () => {
      Sound.resume(); Sound.sfx('click');
      const next = Math.min(save.unlocked, MISSIONS.length);
      UI.showBrief(next);
    });
    $('btnMapFromIntro').addEventListener('click', () => { Sound.resume(); Sound.sfx('click'); UI.buildMap(); UI.show('screenMap'); });
    document.querySelectorAll('[data-back="intro"]').forEach((b) => b.addEventListener('click', () => { Sound.sfx('click'); UI.show('screenIntro'); }));
    $('briefBack').addEventListener('click', () => { Sound.sfx('click'); UI.buildMap(); UI.show('screenMap'); });
    $('btnStartMission').addEventListener('click', () => {
      Sound.resume(); Sound.sfx('click');
      const id = G.briefMission || 1;
      const done = (save.missions[id] || {}).done;
      startMission(id, { fresh: !!done });
    });
    $('btnMapHud').addEventListener('click', () => { Sound.sfx('click'); G.paused = true; UI.buildMap(); UI.show('screenMap'); });
    $('btnPause').addEventListener('click', () => { Sound.sfx('click'); UI.togglePause(); });
    $('btnResume').addEventListener('click', () => { Sound.sfx('click'); UI.togglePause(); });
    $('btnRestart').addEventListener('click', () => { Sound.sfx('click'); startMission(G.mission.id, { fresh: true }); });
    $('btnPauseMap').addEventListener('click', () => { Sound.sfx('click'); UI.buildMap(); UI.show('screenMap'); });
    $('btnPauseSound').addEventListener('click', () => UI.toggleSound());
    $('btnSound').addEventListener('click', () => UI.toggleSound());
    $('btnNextMission').addEventListener('click', () => {
      Sound.sfx('click');
      const next = G.mission.id + 1;
      if (next <= MISSIONS.length) { UI.showBrief(next); }
      else { UI.buildMap(); UI.show('screenMap'); }
    });
    $('btnReplay').addEventListener('click', () => { Sound.sfx('click'); startMission(G.mission.id, { fresh: true }); });
    $('btnCompleteMap').addEventListener('click', () => { Sound.sfx('click'); UI.buildMap(); UI.show('screenMap'); });
    $('btnAllMap').addEventListener('click', () => { Sound.sfx('click'); UI.buildMap(); UI.show('screenMap'); });
    $('btnAllHome').addEventListener('click', () => { Sound.sfx('click'); UI.show('screenIntro'); });
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', () => setTimeout(resize, 200));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && G.screen === 'play') { G.paused = true; UI.show('screenPause'); Sound.stopMusic(); }
    });
    document.addEventListener('pointerdown', () => Sound.resume(), { once: true });
  }

  /* ------------------------------ resize ----------------------------- */
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    view.dpr = dpr;
    view.w = canvas.clientWidth || window.innerWidth;
    view.h = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.max(1, Math.round(view.w * dpr));
    canvas.height = Math.max(1, Math.round(view.h * dpr));
  }

  /* ------------------------------- loop ------------------------------ */
  let lastTs = 0;
  function loop(ts) {
    const dt = Math.min(0.034, lastTs ? (ts - lastTs) / 1000 : 0.016);
    lastTs = ts;
    update(dt);
    draw();
    if (G.screen === 'intro') drawIntroPortrait();
    requestAnimationFrame(loop);
  }

  function boot() {
    resize();
    bindTouchControls();
    wire();
    UI.syncSoundButtons();
    UI.show('screenIntro');
    requestAnimationFrame(loop);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  /* expose a tiny test hook (used by the automated smoke test) */
  window.__LEO__ = {
    G: G, player: player, save: save, startMission: startMission, progress: progress,
    input: input, UI: UI, MISSIONS: MISSIONS, stepsDoneCount: stepsDoneCount,
    nearestInteract: nearestInteract, doInteract: doInteract, resize: resize
  };
})();
