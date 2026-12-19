import * as THREE from 'three';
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
        if (s && s.v === 1) { s.missions = s.missions || {}; if (!('name' in s)) s.name = null; return s; }
      }
    } catch (e) { /* private mode or corrupt data */ }
    return { v: 1, unlocked: 1, missions: {}, sound: true, name: null };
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
      id: 1, theme: 'forest', emoji: '\u{1F333}', name: 'الكنز المفقود',
      story: 'ليو لقى خريطة قديمة. الكنز مستخبي في الغابة الخضراء!',
      goal: 'لاقي صندوق الكنز وافتحه.',
      steps: [
        { id: 'bridge', icon: '\u{1F309}', label: 'امشي لحد الكوبري الخشبي', type: 'zone', target: 1 },
        { id: 'jump', icon: '\u{1FAB5}', label: 'انط فوق 3 خشبات واقعين', type: 'jump', target: 3 },
        { id: 'coins', icon: '\u{1FA99}', label: 'اجمع 5 عملات دهبية', type: 'collect', target: 5 },
        { id: 'findchest', icon: '\u{1F50D}', label: 'لاقي صندوق الكنز', type: 'zone', target: 1 },
        { id: 'open', icon: '\u{1F511}', label: 'افتح الصندوق', type: 'interact', target: 1 }
      ],
      stars: [[0, 1], [2, 3], [4]],
      world: [1800, 1400], start: [900, 1220],
      zones: { bridge: [900, 640, 100], findchest: [1480, 300, 110] },
      coins: [[560, 1080], [720, 930], [1120, 1010], [380, 800], [1230, 700]],
      obstacles: [[900, 1090, 140, 46], [1010, 840, 140, 46], [640, 640, 140, 46]],
      interacts: [{ id: 'open', kind: 'chest', x: 1480, y: 300, label: 'افتح' }]
    },
    {
      id: 2, theme: 'castle', emoji: '\u{1F3F0}', name: 'بوابة القلعة النايمة',
      story: 'بوابة القلعة السحرية نايمة. 3 مفاتيح وكريستالتين هيصحّوها.',
      goal: 'ولّع الكريستالتين وافتح بوابة القلعة.',
      steps: [
        { id: 'keys', icon: '\u{1F5DD}', label: 'اجمع 3 مفاتيح سحرية', type: 'collect', target: 3 },
        { id: 'jump', icon: '\u{1F9F1}', label: 'انط فوق 3 حواجز سحرية', type: 'jump', target: 3 },
        { id: 'crystals', icon: '\u{1F48E}', label: 'ولّع 2 كريستالة', type: 'interact', target: 2 },
        { id: 'gate', icon: '\u{1F6AA}', label: 'اوصل لبوابة القلعة', type: 'zone', target: 1 },
        { id: 'opengate', icon: '\u{1F513}', label: 'افتح البوابة', type: 'interact', target: 1 }
      ],
      stars: [[0, 1], [2, 3], [4]],
      world: [1800, 1400], start: [900, 1230],
      zones: { gate: [900, 300, 110] },
      coins: [[600, 1050], [1200, 1080], [420, 780]],
      obstacles: [[860, 1100, 150, 44], [1060, 820, 150, 44], [520, 620, 150, 44]],
      interacts: [
        { id: 'crystals', kind: 'crystal', x: 380, y: 430, label: 'ولّع' },
        { id: 'crystals', kind: 'crystal', x: 1420, y: 430, label: 'ولّع' },
        { id: 'opengate', kind: 'gate', x: 900, y: 250, label: 'افتح' }
      ]
    },
    {
      id: 3, theme: 'pirate', emoji: '\u{1F3F4}', name: 'الكنز المدفون',
      story: 'الكابتن ليو معاه الخريطة! احفر عند علامة X وهتلاقي الصندوق.',
      goal: 'احفر عند علامة X وافتح الصندوق المدفون.',
      steps: [
        { id: 'gems', icon: '\u{1F4A0}', label: 'اجمع 5 جواهر لامعة', type: 'collect', target: 5 },
        { id: 'jump', icon: '\u{1F6E2}', label: 'انط فوق 3 براميل', type: 'jump', target: 3 },
        { id: 'xmark', icon: '\u274C', label: 'لاقي علامة X', type: 'zone', target: 1 },
        { id: 'dig', icon: '\u26CF', label: 'احفر الرمل (3 حفرات)', type: 'interact', target: 3 },
        { id: 'openchest', icon: '\u{1F511}', label: 'افتح الصندوق المدفون', type: 'interact', target: 1 }
      ],
      stars: [[0, 1], [2, 3], [4]],
      world: [1800, 1400], start: [420, 1220],
      zones: { xmark: [1360, 900, 100] },
      coins: [[620, 1080], [780, 900], [980, 1050], [1150, 780], [1520, 1080]],
      obstacles: [[700, 700, 140, 48], [1080, 980, 140, 48], [1250, 620, 140, 48]],
      interacts: [
        { id: 'dig', kind: 'dig', x: 1360, y: 900, label: 'احفر' },
        { id: 'openchest', kind: 'chest', x: 1600, y: 380, label: 'افتح', hiddenUntil: 'dig' }
      ]
    },
    {
      id: 4, theme: 'dino', emoji: '\u{1F995}', name: 'البيض الضايع',
      story: 'ديناصور صغير ضيّع بيضه. اجمع البيض ورجّعه للعش.',
      goal: 'رجّع الـ4 بيضات للعش.',
      steps: [
        { id: 'eggs', icon: '\u{1F95A}', label: 'اجمع 4 بيضات ديناصور', type: 'collect', target: 4 },
        { id: 'jump', icon: '\u{1FAA8}', label: 'انط فوق 3 صخور كبيرة', type: 'jump', target: 3 },
        { id: 'feed', icon: '\u{1F33F}', label: 'ادي ورق للديناصور الصغير', type: 'interact', target: 1 },
        { id: 'nest', icon: '\u{1FAB9}', label: 'اوصل للعش', type: 'zone', target: 1 },
        { id: 'place', icon: '\u{1F95A}', label: 'حط البيض في العش', type: 'interact', target: 1 }
      ],
      stars: [[0, 1], [2, 3], [4]],
      world: [1800, 1400], start: [1400, 1220],
      zones: { nest: [320, 380, 105] },
      coins: [[1180, 1050], [1000, 880], [760, 1020], [560, 820]],
      obstacles: [[1200, 760, 150, 50], [900, 620, 150, 50], [620, 500, 150, 50]],
      interacts: [
        { id: 'feed', kind: 'dino', x: 1280, y: 560, label: 'ادي ورق' },
        { id: 'place', kind: 'nest', x: 320, y: 380, label: 'حط البيض' }
      ]
    },
    {
      id: 5, theme: 'space', emoji: '\u{1F680}', name: 'إطلاق الصاروخ',
      story: 'ليو رائد فضاء النهارده. اجمع النجوم، حمّل الوقود، واطلق الصاروخ!',
      goal: 'حمّل الصاروخ بالوقود واطلقه.',
      steps: [
        { id: 'stars', icon: '\u2B50', label: 'اجمع 5 نجوم', type: 'collect', target: 5 },
        { id: 'jump', icon: '\u2604', label: 'انط فوق 3 فوهات', type: 'jump', target: 3 },
        { id: 'fuel', icon: '\u26FD', label: 'حمّل 3 خزانات وقود', type: 'interact', target: 3 },
        { id: 'pad', icon: '\u{1F6EC}', label: 'اوصل لمنصة الإطلاق', type: 'zone', target: 1 },
        { id: 'launch', icon: '\u{1F680}', label: 'اطلق الصاروخ', type: 'interact', target: 1 }
      ],
      stars: [[0, 1], [2, 3], [4]],
      world: [1800, 1400], start: [500, 1220],
      zones: { pad: [1400, 420, 115] },
      coins: [[700, 1080], [900, 920], [1100, 1060], [420, 860], [1250, 780]],
      obstacles: [[820, 1180, 150, 48], [1040, 980, 150, 48], [760, 700, 150, 48]],
      interacts: [
        { id: 'fuel', kind: 'fuel', x: 420, y: 600, label: 'حمّل' },
        { id: 'launch', kind: 'rocket', x: 1400, y: 420, label: 'اطلق' }
      ]
    },
    {
      id: 6, theme: 'underwater', emoji: '\u{1F420}', name: 'تاج اللؤلؤة',
      story: 'ملكة البحر ضيّعت لؤلؤتها. انزل تحت، صحّي المحار، وافتح صندوق اللؤلؤة.',
      goal: 'افتح صندوق اللؤلؤة وهات التاج.',
      steps: [
        { id: 'shells', icon: '\u{1F41A}', label: 'اجمع 5 أصداف', type: 'collect', target: 5 },
        { id: 'jump', icon: '\u{1FAB8}', label: 'اعوم فوق 3 صخور', type: 'jump', target: 3 },
        { id: 'clams', icon: '\u{1F9AA}', label: 'صحّي 2 محار نايم', type: 'interact', target: 2 },
        { id: 'throne', icon: '\u{1F451}', label: 'اوصل للعرش', type: 'zone', target: 1 },
        { id: 'pearl', icon: '\u{1FAE7}', label: 'افتح صندوق اللؤلؤة', type: 'interact', target: 1 }
      ],
      stars: [[0, 1], [2, 3], [4]],
      world: [1800, 1400], start: [900, 1240],
      zones: { throne: [900, 300, 110] },
      coins: [[640, 1080], [1180, 1080], [480, 880], [1320, 880], [900, 760]],
      obstacles: [[820, 1140, 150, 46], [1020, 900, 150, 46], [700, 620, 150, 46]],
      interacts: [
        { id: 'clams', kind: 'clam', x: 360, y: 520, label: 'صحّي' },
        { id: 'clams', kind: 'clam', x: 1440, y: 520, label: 'صحّي' },
        { id: 'pearl', kind: 'pearl', x: 900, y: 250, label: 'افتح' }
      ]
    }
  ];

  /* --------------------------- game state ---------------------------- */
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
  const t = (en, ar) => ar;
  const ARFONT = '"Noto Kufi Arabic","Noto Naskh Arabic","Geeza Pro","Segoe UI",Tahoma,sans-serif';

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
    buildScene3D(mission);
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

  const introCv = $('leoIntro');
  const introCtx = introCv ? introCv.getContext('2d') : null;
  const nameCv = $('leoName');
  const nameCtx = nameCv ? nameCv.getContext('2d') : null;
  function drawPortrait(cv, g2, scale) {
    const w = cv.width, h = cv.height;
    g2.clearRect(0, 0, w, h);
    g2.save();
    g2.translate(w / 2, h - 26);
    g2.scale(scale, scale);
    g2.globalAlpha = 0.22;
    g2.fillStyle = '#000';
    g2.beginPath(); g2.ellipse(0, 4, 22, 8, 0, 0, TAU); g2.fill();
    g2.globalAlpha = 1;
    g2.restore();
    drawLeo(g2, w / 2, h - 26, scale, { dir: 'down', moving: false, anim: 0, z: 0, celebrate: 0, happy: true });
  }
  function drawIntroPortrait() {
    if (introCtx && G.screen === 'intro') drawPortrait(introCv, introCtx, 2.1);
    if (nameCtx && G.screen === 'name') drawPortrait(nameCv, nameCtx, 1.8);
  }
  /* ------------------------------- UI -------------------------------- */
  const SCREENS = ['screenName', 'screenIntro', 'screenMap', 'screenBrief', 'screenPause', 'screenComplete', 'screenAllDone'];
  const UI = {
    show(name) {
      SCREENS.forEach((id) => $(id).classList.toggle('hidden', id !== name));
      const playing = !name;
      $('hud').classList.toggle('hidden', !playing);
      $('controls').classList.toggle('hidden', !playing);
      if (name === 'screenName') G.screen = 'name';
      else if (name === 'screenIntro') G.screen = 'intro';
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
      $('hudMissionName').textContent = 'المهمة ' + G.mission.id + ' • ' + G.mission.name;
      this.syncName();
      const th = THEMES[G.mission.theme];
      document.querySelector('meta[name=theme-color]').setAttribute('content', th.accent);
      this.syncStars();
      this.syncObjective();
      this.syncCounter();
      toast('المهمة ' + G.mission.id + ': ' + G.mission.name, 'green');
    },
    syncName() {
      const el = $('hudName');
      if (el) el.textContent = save.name || '';
      const g = $('introGreet');
      if (g) g.textContent = save.name ? ('أهلاً بيك يا ' + save.name + '! 👋') : 'أهلاً بيك يا مستكشف!';
    },
    askName(returnTo) {
      G.nameReturn = returnTo || (G.screen === 'play' ? 'play' : 'intro');
      document.querySelectorAll('.name-btn').forEach((b) => b.classList.toggle('chosen', b.dataset.name === save.name));
      this.show('screenName');
    },
    pickName(nm) {
      save.name = nm;
      persist();
      this.syncName();
      Sound.sfx('click');
      toast('أهلاً بيك يا ' + nm + '! 👋', 'green');
      if (G.nameReturn === 'play' && G.mission) this.show(null);
      else this.show('screenIntro');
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
      $('objTitle').textContent = 'هدف المهمة ' + G.mission.id;
      $('objGoal').textContent = G.mission.goal;
      $('objCount').textContent = done + '/' + total;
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
          '<div class="mc-sub">المهمة ' + m.id + '</div>' +
          '<div class="mc-stars">' + starsHtml + '</div>' +
          (ms.done ? '<div class="mc-done">✅</div>' : '') +
          (locked ? '<div class="mc-lock">🔒</div>' : '');
        card.addEventListener('click', () => {
          Sound.resume();
          if (locked) { Sound.sfx('nope'); UI.toast('خلّص المهمة الأول عشان تفتح اللي بعدها!', 'blue'); return; }
          Sound.sfx('click');
          UI.showBrief(m.id);
        });
        grid.appendChild(card);
      });
    },
    showBrief(id) {
      const m = MISSIONS.find((x) => x.id === id);
      const ms = save.missions[id] || { stars: 0 };
      $('briefNo').textContent = 'المهمة ' + m.id;
      $('briefIcon').textContent = m.emoji;
      $('briefTitle').textContent = m.name;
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
      $('completeTitle').textContent = 'خلصت المهمة ' + m.id + '!';
      $('completeMsg').textContent = isLast ? 'خدت الـ3 نجوم كاملين!' : 'خدت الـ3 نجوم! المهمة ' + (m.id + 1) + ' اتفتحت.';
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
      $('btnPauseSound').textContent = on ? '🔊 الصوت: شغال' : '🔇 الصوت: مقفول';
    }
  };
  G.briefMission = 1;

  /* ------------------------------ 3D world --------------------------- */
  const stage = $('stage');
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  stage.appendChild(renderer.domElement);
  const canvas = renderer.domElement;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, 1, 0.5, 500);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x445533, 1.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 1.25);
  sun.position.set(40, 70, 30);
  scene.add(sun);
  const S = 0.1;

  const PALETTE = {
    forest: { sky: 0xbfe8ff, ground: 0x7cc95f, ground2: 0x6bb94e, prop: 0x3f8f3a, trunk: 0x8a5a2b, obs: 0xa9764a, fog: 0xcdeeff },
    castle: { sky: 0xd9ccff, ground: 0x9d8ac9, ground2: 0x8e7cbb, prop: 0xcfc2ea, trunk: 0x6f5fa8, obs: 0x8f7fc0, fog: 0xe2d9ff },
    pirate: { sky: 0xbfe9ff, ground: 0xefd79b, ground2: 0xe2c47e, prop: 0x3f9b52, trunk: 0x9a6b3a, obs: 0xa9713c, fog: 0xf3e6c4 },
    dino: { sky: 0xcdeeb0, ground: 0x8fc45a, ground2: 0x7fae4d, prop: 0x4b7a2a, trunk: 0x6b5a2a, obs: 0x8d8d95, fog: 0xdff2c6 },
    space: { sky: 0x14142b, ground: 0x2b2b52, ground2: 0x25254a, prop: 0x6f6fd6, trunk: 0x4a4a7a, obs: 0x1a1a34, fog: 0x14142b },
    underwater: { sky: 0x2f9fc4, ground: 0x3aa7c4, ground2: 0x3399b6, prop: 0x2f8f6b, trunk: 0x1d6f88, obs: 0x2f8f6b, fog: 0x2f9fc4 }
  };
  const MAT = {};
  function mat(hex, opts) {
    const k = hex + JSON.stringify(opts || {});
    if (!MAT[k]) MAT[k] = new THREE.MeshLambertMaterial(Object.assign({ color: hex }, opts || {}));
    return MAT[k];
  }
  const GEO = {};
  function box(w, h, d) { const k = 'b' + w + '_' + h + '_' + d; return GEO[k] || (GEO[k] = new THREE.BoxGeometry(w, h, d)); }
  function cyl(rt, rb, h, seg) { const k = 'c' + rt + '_' + rb + '_' + h + '_' + seg; return GEO[k] || (GEO[k] = new THREE.CylinderGeometry(rt, rb, h, seg || 8)); }
  function sph(r, seg) { const k = 's' + r + '_' + (seg || 10); return GEO[k] || (GEO[k] = new THREE.SphereGeometry(r, seg || 10, (seg || 10) - 2)); }
  function cone(r, h, seg) { const k = 'k' + r + '_' + h + '_' + (seg || 7); return GEO[k] || (GEO[k] = new THREE.ConeGeometry(r, h, seg || 7)); }

  const D3 = { root: null, coins: [], obstacles: [], interacts: [], zones: [], hint: null, leo: null, theme: 'forest' };

  function buildLeo3D() {
    const g = new THREE.Group();
    const skin = mat(0xf7c9a3), shirt = mat(0xf0c078), shorts = mat(0x6b8f4a),
      boot = mat(0x5a3a1d), hat = mat(0xc98f4e), hatD = mat(0xa9713c), pack = mat(0x8a5a2b),
      dark = mat(0x2b2b3a), red = mat(0xd9453d), white = mat(0xffffff);
    const legL = new THREE.Group(), legR = new THREE.Group();
    legL.position.set(-0.32, 0.92, 0); legR.position.set(0.32, 0.92, 0);
    [legL, legR].forEach((leg) => {
      const l = new THREE.Mesh(cyl(0.2, 0.2, 0.85, 6), skin);
      l.position.y = -0.42; leg.add(l);
      const b = new THREE.Mesh(box(0.34, 0.24, 0.5), boot);
      b.position.set(0, -0.88, 0.08); leg.add(b);
      g.add(leg);
    });
    const body = new THREE.Mesh(cyl(0.52, 0.58, 0.95, 8), shirt);
    body.position.y = 1.42; g.add(body);
    const belt = new THREE.Mesh(cyl(0.56, 0.56, 0.26, 8), shorts);
    belt.position.y = 1.02; g.add(belt);
    const scarf = new THREE.Mesh(cone(0.24, 0.4, 5), red);
    scarf.position.set(0, 1.78, 0.36); scarf.rotation.x = 0.5; g.add(scarf);
    const bp = new THREE.Mesh(box(0.6, 0.7, 0.3), pack);
    bp.position.set(0, 1.42, -0.5); g.add(bp);
    const head = new THREE.Mesh(sph(0.5, 12), skin);
    head.position.y = 2.15; g.add(head);
    const eyeL = new THREE.Mesh(sph(0.1, 8), dark), eyeR = new THREE.Mesh(sph(0.1, 8), dark);
    eyeL.position.set(-0.18, 2.22, 0.44); eyeR.position.set(0.18, 2.22, 0.44);
    const eyeWL = new THREE.Mesh(sph(0.15, 8), white), eyeWR = new THREE.Mesh(sph(0.15, 8), white);
    eyeWL.position.set(-0.18, 2.22, 0.41); eyeWR.position.set(0.18, 2.22, 0.41);
    g.add(eyeL); g.add(eyeR); g.add(eyeWL); g.add(eyeWR);
    const mouth = new THREE.Mesh(box(0.2, 0.07, 0.06), mat(0x8a4a2a));
    mouth.position.set(0, 1.95, 0.47); g.add(mouth);
    const brim = new THREE.Mesh(cyl(0.78, 0.78, 0.1, 12), hatD);
    brim.position.y = 2.5; g.add(brim);
    const crown = new THREE.Mesh(cyl(0.42, 0.5, 0.42, 12), hat);
    crown.position.y = 2.72; g.add(crown);
    const band = new THREE.Mesh(cyl(0.51, 0.51, 0.1, 12), mat(0x7a4a1a));
    band.position.y = 2.56; g.add(band);
    const armL = new THREE.Group(), armR = new THREE.Group();
    armL.position.set(-0.6, 1.72, 0); armR.position.set(0.6, 1.72, 0);
    [armL, armR].forEach((arm) => {
      const a = new THREE.Mesh(cyl(0.16, 0.16, 0.72, 6), shirt);
      a.position.y = -0.34; arm.add(a);
      const h2 = new THREE.Mesh(sph(0.19, 8), skin);
      h2.position.y = -0.72; arm.add(h2);
      g.add(arm);
    });
    g.userData = { legL, legR, armL, armR, body, head, mouth };
    return g;
  }

  function propMesh(theme) {
    const p = PALETTE[theme];
    const g = new THREE.Group();
    if (theme === 'forest') {
      const t = new THREE.Mesh(cyl(0.25, 0.35, 2.4, 6), mat(p.trunk)); t.position.y = 1.2; g.add(t);
      const c1 = new THREE.Mesh(cone(1.7, 2.6, 7), mat(p.prop)); c1.position.y = 3.2; g.add(c1);
      const c2 = new THREE.Mesh(cone(1.3, 2.0, 7), mat(0x4fa848)); c2.position.y = 4.2; g.add(c2);
    } else if (theme === 'castle') {
      const b = new THREE.Mesh(box(1.4, 5, 1.4), mat(p.prop)); b.position.y = 2.5; g.add(b);
      const cap = new THREE.Mesh(cyl(1.0, 1.0, 0.5, 8), mat(0xb2a1d9)); cap.position.y = 5.2; g.add(cap);
    } else if (theme === 'pirate') {
      const t = new THREE.Mesh(cyl(0.22, 0.3, 3.2, 6), mat(p.trunk)); t.position.y = 1.6; t.rotation.z = 0.12; g.add(t);
      for (let i = 0; i < 5; i++) {
        const leaf = new THREE.Mesh(cone(0.5, 1.8, 5), mat(p.prop));
        leaf.position.set(Math.cos(i * 1.25) * 0.7, 3.3, Math.sin(i * 1.25) * 0.7);
        leaf.rotation.z = Math.PI / 2.6;
        leaf.rotation.y = i * 1.25;
        g.add(leaf);
      }
    } else if (theme === 'dino') {
      for (let i = 0; i < 4; i++) {
        const f = new THREE.Mesh(cone(0.35, 2.0, 5), mat(p.prop));
        f.position.set(Math.cos(i * 1.6) * 0.4, 1.0, Math.sin(i * 1.6) * 0.4);
        f.rotation.z = 0.35 * Math.cos(i * 1.6); f.rotation.x = 0.35 * Math.sin(i * 1.6);
        g.add(f);
      }
    } else if (theme === 'space') {
      const r = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 0), mat(p.prop));
      r.position.y = 0.7; g.add(r);
      const r2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 0), mat(0x8f8fff));
      r2.position.set(1.1, 0.4, 0.6); g.add(r2);
    } else {
      for (let i = 0; i < 3; i++) {
        const w = new THREE.Mesh(cyl(0.12, 0.16, 2.6, 5), mat(p.prop));
        w.position.set((i - 1) * 0.5, 1.3, 0);
        w.rotation.z = (i - 1) * 0.18; g.add(w);
      }
      const coral = new THREE.Mesh(sph(0.6, 8), mat(0xff9ecb));
      coral.position.set(1.0, 0.6, 0); g.add(coral);
    }
    return g;
  }

  function obstacleMesh(theme, o) {
    const p = PALETTE[theme];
    const w = o.w * S, h = o.h * S;
    let m;
    if (theme === 'forest') { m = new THREE.Mesh(cyl(h / 2, h / 2, w, 8), mat(p.obs)); m.rotation.z = Math.PI / 2; }
    else if (theme === 'castle') m = new THREE.Mesh(box(w, h, h), mat(p.obs));
    else if (theme === 'pirate') { m = new THREE.Mesh(cyl(h / 1.6, h / 1.6, w, 10), mat(p.obs)); m.rotation.z = Math.PI / 2; }
    else if (theme === 'dino') m = new THREE.Mesh(new THREE.DodecahedronGeometry(h * 0.8, 0), mat(p.obs));
    else if (theme === 'space') m = new THREE.Mesh(cyl(w / 2, w / 2, h * 0.5, 12), mat(p.obs));
    else m = new THREE.Mesh(sph(h * 0.7, 8), mat(p.obs));
    const y = (theme === 'dino') ? h * 0.7 : (theme === 'space' ? h * 0.25 : Math.max(h / 2, (theme === 'underwater' ? h * 0.7 : h / 2)));
    m.position.set((o.x + o.w / 2) * S, y, (o.y + o.h / 2) * S);
    return m;
  }

  function collectibleMesh(theme) {
    if (theme === 'forest') { const m = new THREE.Mesh(cyl(0.42, 0.42, 0.1, 12), mat(0xffcc22)); m.rotation.x = Math.PI / 2; return m; }
    if (theme === 'castle') { const g = new THREE.Group(); const r = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.1, 6, 10), mat(0xffd93d)); const s2 = new THREE.Mesh(box(0.1, 0.5, 0.1), mat(0xffd93d)); s2.position.y = -0.4; g.add(r); g.add(s2); return g; }
    if (theme === 'pirate') return new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), mat(0x5ee0ff));
    if (theme === 'dino') { const m = new THREE.Mesh(sph(0.42, 10), mat(0xfff6e0)); m.scale.set(0.8, 1.1, 0.8); return m; }
    if (theme === 'space') return new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), mat(0xffe45c));
    const m = new THREE.Mesh(sph(0.45, 10), mat(0xffd0e8)); m.scale.set(1, 0.7, 1); return m;
  }

  function interactMesh(kind) {
    const g = new THREE.Group();
    const wood = mat(0x8a5a2b), gold = mat(0xffd93d);
    if (kind === 'chest' || kind === 'pearl') {
      const b = new THREE.Mesh(box(1.7, 1.1, 1.2), wood); b.position.y = 0.55; g.add(b);
      const lid = new THREE.Mesh(box(1.8, 0.35, 1.3), mat(0xa9713c));
      lid.position.set(0, 1.2, -0.35); lid.rotation.x = -0.5; g.add(lid);
      const lock = new THREE.Mesh(box(0.3, 0.35, 0.1), gold); lock.position.set(0, 0.7, 0.65); g.add(lock);
      g.userData.lid = lid;
      if (kind === 'pearl') { const pr = new THREE.Mesh(sph(0.35, 10), mat(0xffffff)); pr.position.set(0, 1.0, 0); g.add(pr); }
    } else if (kind === 'crystal') {
      const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.9, 0), mat(0x5e86c9, { emissive: 0x1a3a6a }));
      c.position.y = 1.6; g.add(c);
      const base = new THREE.Mesh(cyl(0.6, 0.8, 0.5, 8), mat(0x6f5fa8)); base.position.y = 0.25; g.add(base);
      g.userData.crystal = c;
    } else if (kind === 'gate') {
      const p1 = new THREE.Mesh(box(0.8, 5, 0.8), mat(0x5b4b8f)); p1.position.set(-2, 2.5, 0);
      const p2 = new THREE.Mesh(box(0.8, 5, 0.8), mat(0x5b4b8f)); p2.position.set(2, 2.5, 0);
      const top = new THREE.Mesh(box(5, 0.7, 1), mat(0x7c6bb5)); top.position.y = 5.2;
      g.add(p1); g.add(p2); g.add(top);
      const bars = new THREE.Group();
      for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(box(0.2, 4.4, 0.2), gold); b.position.set(-1.5 + i, 2.4, 0); bars.add(b); }
      g.add(bars); g.userData.bars = bars;
    } else if (kind === 'dig') {
      const m = new THREE.Mesh(sph(1.1, 10), mat(0xe2c47e)); m.scale.set(1, 0.35, 1); m.position.y = 0.2; g.add(m);
      const x1 = new THREE.Mesh(box(0.25, 0.1, 2.2), mat(0x7a4a1a)); x1.rotation.y = 0.7; x1.position.y = 0.5;
      const x2 = new THREE.Mesh(box(0.25, 0.1, 2.2), mat(0x7a4a1a)); x2.rotation.y = -0.7; x2.position.y = 0.5;
      g.add(x1); g.add(x2);
    } else if (kind === 'dino') {
      const body = new THREE.Mesh(sph(1.0, 10), mat(0x7fc95a)); body.position.y = 1.2; body.scale.set(1, 1.15, 1.3); g.add(body);
      const head = new THREE.Mesh(sph(0.65, 10), mat(0x7fc95a)); head.position.set(0, 2.2, 0.7); g.add(head);
      const e1 = new THREE.Mesh(sph(0.12, 8), mat(0x2b2b3a)); e1.position.set(-0.25, 2.35, 1.15);
      const e2 = new THREE.Mesh(sph(0.12, 8), mat(0x2b2b3a)); e2.position.set(0.25, 2.35, 1.15);
      g.add(e1); g.add(e2);
    } else if (kind === 'nest') {
      const n = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.45, 6, 14), mat(0xa9713c));
      n.rotation.x = Math.PI / 2; n.position.y = 0.35; g.add(n);
    } else if (kind === 'fuel') {
      const c = new THREE.Mesh(cyl(0.55, 0.55, 1.5, 10), mat(0xff9a3d)); c.position.y = 0.75; g.add(c);
      const cap = new THREE.Mesh(cyl(0.25, 0.25, 0.3, 8), mat(0x3a4b57)); cap.position.y = 1.6; g.add(cap);
    } else if (kind === 'rocket') {
      const b = new THREE.Mesh(cyl(1.0, 1.2, 4.4, 12), mat(0xdfe6ee)); b.position.y = 2.2; g.add(b);
      const nose = new THREE.Mesh(cone(1.0, 2.0, 12), mat(0xe05a5a)); nose.position.y = 5.4; g.add(nose);
      const win = new THREE.Mesh(sph(0.4, 10), mat(0x5e86c9)); win.position.set(0, 3.0, 1.05); g.add(win);
      for (let i = 0; i < 3; i++) {
        const f = new THREE.Mesh(box(0.25, 1.6, 0.9), mat(0xc9d3de));
        f.position.set(Math.cos(i * 2.1) * 1.2, 0.8, Math.sin(i * 2.1) * 1.2);
        f.rotation.y = -i * 2.1; g.add(f);
      }
    } else if (kind === 'clam') {
      const b = new THREE.Mesh(sph(1.0, 10), mat(0xf2c6d8)); b.scale.set(1, 0.55, 1); b.position.y = 0.5; g.add(b);
      const top = new THREE.Mesh(sph(1.0, 10), mat(0xf7d7e4)); top.scale.set(1, 0.5, 1); top.position.y = 0.95; g.add(top);
      g.userData.top = top;
    }
    return g;
  }

  function zoneRing(radius, color) {
    const m = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.22, 6, 28), new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.75 }));
    m.rotation.x = Math.PI / 2;
    return m;
  }

  function disposeRoot() {
    if (!D3.root) return;
    scene.remove(D3.root);
    D3.root = null;
  }

  function buildScene3D(mission) {
    disposeRoot();
    const p = PALETTE[mission.theme] || PALETTE.forest;
    D3.theme = mission.theme;
    scene.background = new THREE.Color(p.sky);
    scene.fog = new THREE.Fog(p.sky, 90, 300);
    hemi.groundColor.set(p.ground2);
    const root = new THREE.Group();
    D3.root = root;
    const W = mission.world[0] * S, H = mission.world[1] * S;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(W, H, 1, 1), mat(p.ground));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(W / 2, 0, H / 2);
    root.add(ground);
    const rand = rng(mission.id * 977 + 5);
    for (let i = 0; i < 80; i++) {
      const x = 6 + rand() * (W - 12), z = 6 + rand() * (H - 12);
      let near = false;
      mission.coins.forEach((c) => { if (dist2(c[0] * S, c[1] * S, x, z) < 100) near = true; });
      mission.obstacles.forEach((o) => { if (dist2((o[0] + o[2] / 2) * S, (o[1] + o[3] / 2) * S, x, z) < 100) near = true; });
      if (near) continue;
      const pr = propMesh(mission.theme);
      pr.position.set(x, 0, z);
      pr.rotation.y = rand() * 6.28;
      pr.scale.setScalar(0.7 + rand() * 0.6);
      root.add(pr);
    }
    D3.obstacles = mission.obstacles.map((o) => {
      const m = obstacleMesh(mission.theme, { x: o[0], y: o[1], w: o[2], h: o[3] });
      root.add(m); return m;
    });
    D3.coins = mission.coins.map((c) => {
      const m = collectibleMesh(mission.theme);
      m.position.set(c[0] * S, 1.3, c[1] * S);
      root.add(m); return m;
    });
    D3.interacts = mission.interacts.map((it) => {
      const m = interactMesh(it.kind);
      m.position.set(it.x * S, 0, it.y * S);
      root.add(m); return m;
    });
    D3.zones = [];
    for (const k in mission.zones) {
      const z = mission.zones[k];
      const ring = zoneRing(z[2] * S, 0xffe9a8);
      ring.position.set(z[0] * S, 0.12, z[1] * S);
      root.add(ring);
      D3.zones.push({ key: k, mesh: ring });
    }
    const hint = zoneRing(1.6, 0xffd93d);
    hint.position.set(0, 0.14, 0);
    hint.visible = false;
    root.add(hint);
    D3.hint = hint;
    if (!D3.leo) D3.leo = buildLeo3D();
    root.add(D3.leo);
    scene.add(root);
    camera.position.set(player.x * S, 15.5, player.y * S + 21);
    camera.lookAt(player.x * S, 2.2, player.y * S - 6);
  }

  function render3D(dt) {
    if (!D3.root) { renderer.render(scene, camera); return; }
    const s = G.state;
    const t = G.time;
    const leo = D3.leo;
    const walk = player.moving ? Math.sin(player.anim * 2) : 0;
    leo.position.set(player.x * S, player.z * S, player.y * S);
    const faceAngle = player.dir === 'left' ? -Math.PI / 2 : player.dir === 'right' ? Math.PI / 2 : player.dir === 'up' ? Math.PI : 0;
    let da = faceAngle - leo.rotation.y;
    while (da > Math.PI) da -= Math.PI * 2;
    while (da < -Math.PI) da += Math.PI * 2;
    leo.rotation.y += da * Math.min(1, dt * 14);
    const air = player.z > 0.5;
    const cel = player.celebrate > 0;
    const ud = leo.userData;
    ud.legL.rotation.x = air ? 0.6 : walk * 0.7;
    ud.legR.rotation.x = air ? -0.4 : -walk * 0.7;
    ud.armL.rotation.x = cel ? -2.3 : air ? -1.2 : -walk * 0.6;
    ud.armR.rotation.x = cel ? -2.3 : air ? -1.2 : walk * 0.6;
    ud.armL.rotation.z = cel ? -0.4 : -0.12;
    ud.armR.rotation.z = cel ? 0.4 : 0.12;
    if (cel) leo.rotation.y += Math.sin(t * 10) * 0.2;
    ud.body.position.y = 1.42 + (player.moving ? Math.abs(Math.sin(player.anim * 2)) * 0.06 : Math.sin(t * 2) * 0.04);
    ud.head.position.y = 2.15 + (player.moving ? Math.abs(Math.sin(player.anim * 2)) * 0.05 : Math.sin(t * 2) * 0.03);
    D3.coins.forEach((m, i) => {
      const c = s.coins[i];
      if (!c) return;
      m.visible = !c.taken;
      m.position.y = 1.3 + Math.sin(t * 3 + i) * 0.18;
      m.rotation.y += dt * 2.2;
    });
    D3.interacts.forEach((m, i) => {
      const it = s.interacts[i];
      if (!it) return;
      const hidden = it.hiddenUntil && s.steps[it.hiddenUntil] < (stepById(it.hiddenUntil) || { target: 1 }).target;
      m.visible = !hidden;
      if (it.used) {
        if (m.userData.lid) m.userData.lid.rotation.x = lerp(m.userData.lid.rotation.x, -2.2, Math.min(1, dt * 4));
        if (m.userData.crystal) m.userData.crystal.material = mat(0x8fe9ff, { emissive: 0x2a6a80 });
        if (m.userData.bars) m.userData.bars.visible = false;
        if (m.userData.top) m.userData.top.position.y = 1.35;
      }
      m.scale.setScalar(it.anim > 0 ? 1 + Math.sin(it.anim * 18) * 0.08 : 1);
    });
    D3.zones.forEach((z) => {
      const done = s.steps[z.key] >= 1;
      z.mesh.material.color.set(done ? 0x7fd06b : 0xffe9a8);
      z.mesh.material.opacity = 0.35 + Math.sin(t * 2.5) * 0.12;
    });
    if (s.hint) {
      D3.hint.visible = true;
      D3.hint.position.set(s.hint.x * S, 0.14, s.hint.y * S);
      D3.hint.scale.setScalar(1 + Math.sin(t * 5) * 0.12);
    } else D3.hint.visible = false;
    const cx = player.x * S, cz = player.y * S;
    const k = Math.min(1, dt * 3.4);
    camera.position.x = lerp(camera.position.x, cx, k);
    camera.position.z = lerp(camera.position.z, cz + 21, k);
    camera.position.y = lerp(camera.position.y, 15.5, k);
    camera.lookAt(cx, 2.2, cz - 6);
    renderer.render(scene, camera);
  }
  /* ------------------------------ wiring ----------------------------- */
  function wire() {
    document.querySelectorAll('.name-btn').forEach((b) => {
      b.addEventListener('click', () => UI.pickName(b.dataset.name));
    });
    $('btnName').addEventListener('click', () => { Sound.sfx('click'); UI.askName(G.screen === 'play' ? 'play' : 'intro'); });
    $('btnPauseName').addEventListener('click', () => { Sound.sfx('click'); UI.askName('intro'); });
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
    const w = stage.clientWidth || window.innerWidth;
    const h = stage.clientHeight || window.innerHeight;
    view.w = w; view.h = h; view.dpr = Math.min(window.devicePixelRatio || 1, 1.6);
    renderer.setSize(w, h, false);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  let lastTs = 0;
  function loop(ts) {
    const dt = Math.min(0.034, lastTs ? (ts - lastTs) / 1000 : 0.016);
    lastTs = ts;
    update(dt);
    render3D(dt);
    if (G.screen === 'intro' || G.screen === 'name') drawIntroPortrait();
    requestAnimationFrame(loop);
  }

  function boot() {
    resize();
    bindTouchControls();
    wire();
    UI.syncSoundButtons();
    UI.syncName();
    if (!save.name) UI.askName('intro');
    else UI.show('screenIntro');
    requestAnimationFrame(loop);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.__LEO__ = {
    G: G, player: player, save: save, startMission: startMission, progress: progress,
    input: input, UI: UI, MISSIONS: MISSIONS, stepsDoneCount: stepsDoneCount,
    nearestInteract: nearestInteract, doInteract: doInteract, resize: resize,
    D3: D3, renderer: renderer, scene: scene, camera: camera, THREE: THREE
  };
})();
