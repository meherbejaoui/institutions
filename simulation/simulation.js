"use strict";
/*
 * Illustrative agent-based model of an exit-voice-loyalty decline spiral.
 * Not a validated empirical model; see the epistemic note on the page.
 */

const GRID = 10;
const N = GRID * GRID;
const MAX_HISTORY = 400;
const EXIT_COST = 1.6; // capacity lost when someone of average skill leaves

class Simulation {
  constructor(params) {
    this.params = params;
    this.reset();
  }

  reset() {
    const { initialTrust } = this.params;
    this.round = 0;
    this.capacity = 100;
    this.ceiling = 100; // the most capacity that the people still here can sustain
    this.agents = [];
    // Skill is spread evenly from low to high, so every run has the same
    // total and only who holds it changes.
    const skills = shuffle(Array.from({ length: N }, (_, i) => (i + 0.5) / N));
    for (let i = 0; i < N; i++) {
      this.agents.push({
        id: i,
        skill: skills[i],
        trust: clamp(gauss(initialTrust, 9), 5, 100),
        outsideDraw: Math.random(),
        loyaltyDraw: Math.random(),
        exited: false,
        lastAction: "none",
      });
    }
    this.history = { capacity: [], avgTrust: [], remaining: [], exits: [], voiceHeard: [], voiceIgnored: [] };
    this.cumExits = 0;
    this.cumVoiceHeard = 0;
    this.cumVoiceIgnored = 0;
    this.spiralRound = null;
    this._assignOutsideOptions();
    this._record();
  }

  setParams(params) {
    this.params = params;
    this._assignOutsideOptions();
  }

  // Outside options go to the people who rank highest on a mix of chance and
  // skill. skillLink = 1: strictly the most skilled. 0: chance alone.
  // -1: strictly the least skilled, because skill is only useful here.
  _assignOutsideOptions() {
    const { skillLink, outsideOptions } = this.params;
    const pull = Math.abs(skillLink);
    const score = (a) => pull * (skillLink >= 0 ? a.skill : 1 - a.skill) + (1 - pull) * a.outsideDraw;
    const holders = Math.round(outsideOptions * N);
    [...this.agents]
      .sort((a, b) => score(b) - score(a))
      .forEach((a, rank) => { a.hasOutsideOption = rank < holders; });
  }

  // Average skill, 0-100, of a group (null when the group is empty).
  avgSkill(exited) {
    const group = this.agents.filter((a) => a.exited === exited);
    return group.length ? (100 * group.reduce((s, a) => s + a.skill, 0)) / group.length : null;
  }

  step() {
    const p = this.params;
    this.round++;
    const remaining = this.agents.filter((a) => !a.exited);
    const capFactor = 1 + (1 - this.capacity / 100); // low capacity accelerates decline
    let exitsThisRound = 0;
    let capacityLost = 0;
    let voiceHeardThisRound = 0;
    let voiceIgnoredThisRound = 0;

    for (const a of remaining) {
      a.lastAction = "none";
      // Baseline institutional decline pressure on trust.
      a.trust -= p.declinePressure * capFactor * (0.6 + 0.8 * Math.random());
      a.trust = clamp(a.trust, 0, 100);

      const exitThreshold = 22 + a.loyaltyDraw * 10;
      const voiceThreshold = 45 + a.loyaltyDraw * 15;

      if (a.trust < exitThreshold && a.hasOutsideOption) {
        a.exited = true;
        a.lastAction = "exit";
        exitsThisRound++;
        capacityLost += EXIT_COST * exitWeight(a.skill);
      } else if (a.trust < voiceThreshold) {
        a.lastAction = "voice";
        if (Math.random() < p.responsiveness) {
          a.trust = clamp(a.trust + 6, 0, 100);
          this.capacity = clamp(this.capacity + 1.2, 0, this.ceiling);
          voiceHeardThisRound++;
        } else {
          a.trust = clamp(a.trust - 4, 0, 100);
          voiceIgnoredThisRound++;
        }
      }
    }

    // Each exit permanently removes a slice of self-correcting capacity, larger
    // when the person who leaves is more skilled. Heard voice can repair
    // capacity only up to the ceiling that the remaining people can sustain.
    this.ceiling = clamp(this.ceiling - capacityLost, 0, 100);
    this.capacity = clamp(this.capacity - capacityLost, 0, this.ceiling);
    // Slow passive capacity drift toward the average trust of who's left.
    const stillHere = this.agents.filter((a) => !a.exited);
    const avgTrust = stillHere.length ? stillHere.reduce((s, a) => s + a.trust, 0) / stillHere.length : 0;
    this.capacity = clamp(this.capacity + (avgTrust - 50) * 0.01, 0, this.ceiling);

    this.cumExits += exitsThisRound;
    this.cumVoiceHeard += voiceHeardThisRound;
    this.cumVoiceIgnored += voiceIgnoredThisRound;

    if (this.spiralRound === null && this.capacity < 20 && this.cumExits > N * 0.25) {
      this.spiralRound = this.round;
    }

    this._record();
    return { exitsThisRound, voiceHeardThisRound, voiceIgnoredThisRound };
  }

  _record() {
    const h = this.history;
    const stillHere = this.agents.filter((a) => !a.exited);
    const avgTrust = stillHere.length ? stillHere.reduce((s, a) => s + a.trust, 0) / stillHere.length : 0;
    h.capacity.push(this.capacity);
    h.avgTrust.push(avgTrust);
    h.remaining.push(stillHere.length);
    h.exits.push(this.cumExits);
    h.voiceHeard.push(this.cumVoiceHeard);
    h.voiceIgnored.push(this.cumVoiceIgnored);
    for (const k of Object.keys(h)) {
      if (h[k].length > MAX_HISTORY) h[k].shift();
    }
  }
}

function gauss(mean, sd) {
  const u = 1 - Math.random();
  const v = Math.random();
  const z = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  return mean + z * sd;
}
// 0.4 for the least skilled, 1.6 for the most, 1 on average. An assumption.
function exitWeight(skill) { return 0.4 + 1.2 * skill; }
function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }

// ---------- rendering ----------

function hexToRgb(hex) {
  hex = hex.trim().replace("#", "");
  if (hex.length === 3) hex = hex.split("").map((c) => c + c).join("");
  const num = parseInt(hex, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

// Dark to light within one hue family, so the scale still reads in
// grayscale and under most forms of color vision deficiency.
function trustColor(a, low, high, exitedColor) {
  if (a.exited) return exitedColor;
  const t = a.trust / 100;
  const r = Math.round(low[0] + (high[0] - low[0]) * t);
  const g = Math.round(low[1] + (high[1] - low[1]) * t);
  const b = Math.round(low[2] + (high[2] - low[2]) * t);
  return `rgb(${r},${g},${b})`;
}

function drawAgents(canvas, sim) {
  const ctx = canvas.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const styles = getComputedStyle(document.documentElement);
  const lowRgb = hexToRgb(styles.getPropertyValue("--dot-low"));
  const highRgb = hexToRgb(styles.getPropertyValue("--dot-high"));
  const exitedColor = styles.getPropertyValue("--dot-exited").trim();
  const ringColor = styles.getPropertyValue("--dot-ring").trim();
  const strokeColor = styles.getPropertyValue("--dot-stroke").trim();

  const cell = Math.min(w, h) / GRID;
  for (const a of sim.agents) {
    const r = cell * (0.16 + 0.21 * a.skill); // dot size shows skill
    const cx = (a.id % GRID) * cell + cell / 2;
    const cy = Math.floor(a.id / GRID) * cell + cell / 2;
    ctx.beginPath();
    ctx.arc(cx, cy, a.exited ? r * 0.55 : r, 0, Math.PI * 2);
    ctx.fillStyle = trustColor(a, lowRgb, highRgb, exitedColor);
    ctx.globalAlpha = a.exited ? 0.45 : 1;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = strokeColor;
    ctx.stroke();
    ctx.globalAlpha = 1;
    if (a.lastAction === "voice") {
      ctx.beginPath();
      ctx.arc(cx, cy, r + cell * 0.11, 0, Math.PI * 2);
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
}

function drawChart(canvas, sim) {
  const ctx = canvas.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const pad = { l: 34, r: 8, t: 10, b: 20 };
  const plotW = w - pad.l - pad.r;
  const plotH = h - pad.t - pad.b;
  const styles = getComputedStyle(document.documentElement);
  const border = styles.getPropertyValue("--border").trim();
  const muted = styles.getPropertyValue("--text-muted").trim();
  const chart2 = styles.getPropertyValue("--chart-2").trim();
  const chart1 = styles.getPropertyValue("--chart-1").trim();

  ctx.strokeStyle = border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad.l, pad.t);
  ctx.lineTo(pad.l, pad.t + plotH);
  ctx.lineTo(pad.l + plotW, pad.t + plotH);
  ctx.stroke();

  ctx.fillStyle = muted;
  ctx.font = "12px Overpass, sans-serif";
  ctx.fillText("100", 2, pad.t + 4);
  ctx.fillText("0", 10, pad.t + plotH + 4);

  // Dash pattern is a second, non-color encoding for the two series,
  // so the lines stay distinguishable independent of color vision.
  const series = [
    { key: "capacity", color: chart1, max: 100, dash: [] },
    { key: "avgTrust", color: chart2, max: 100, dash: [6, 4] },
  ];
  const n = sim.history.capacity.length;
  if (n < 2) return;
  const xFor = (i) => pad.l + (i / Math.max(n - 1, 1)) * plotW;

  for (const s of series) {
    const data = sim.history[s.key];
    ctx.beginPath();
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 2.5;
    ctx.setLineDash(s.dash);
    for (let i = 0; i < data.length; i++) {
      const x = xFor(i);
      const y = pad.t + plotH - (data[i] / s.max) * plotH;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

// ---------- wiring ----------

window.addEventListener("DOMContentLoaded", () => {
  const agentsCanvas = document.getElementById("agents-canvas");
  const chartCanvas = document.getElementById("chart-canvas");

  const sliders = {
    declinePressure: document.getElementById("declinePressure"),
    responsiveness: document.getElementById("responsiveness"),
    outsideOptions: document.getElementById("outsideOptions"),
    skillLink: document.getElementById("skillLink"),
    initialTrust: document.getElementById("initialTrust"),
  };
  const outputs = {
    declinePressure: document.getElementById("declinePressure-out"),
    responsiveness: document.getElementById("responsiveness-out"),
    outsideOptions: document.getElementById("outsideOptions-out"),
    skillLink: document.getElementById("skillLink-out"),
    initialTrust: document.getElementById("initialTrust-out"),
  };

  function readParams() {
    return {
      declinePressure: parseFloat(sliders.declinePressure.value),
      responsiveness: parseFloat(sliders.responsiveness.value),
      outsideOptions: parseFloat(sliders.outsideOptions.value),
      skillLink: parseFloat(sliders.skillLink.value),
      initialTrust: parseFloat(sliders.initialTrust.value),
    };
  }

  function syncOutputs() {
    outputs.declinePressure.textContent = sliders.declinePressure.value;
    outputs.responsiveness.textContent = Math.round(sliders.responsiveness.value * 100) + "%";
    outputs.outsideOptions.textContent = Math.round(sliders.outsideOptions.value * 100) + "%";
    const link = parseFloat(sliders.skillLink.value);
    const linkText = link > 0 ? "most skilled" : link < 0 ? "least skilled" : "chance";
    outputs.skillLink.textContent = linkText;
    sliders.skillLink.setAttribute("aria-valuetext", link === 0 ? "chance alone" : `favors the ${linkText}, strength ${Math.round(Math.abs(link) * 100)}%`);
    outputs.initialTrust.textContent = sliders.initialTrust.value;
  }

  let sim = new Simulation(readParams());
  let running = false;
  let timer = null;

  const roundEl = document.getElementById("stat-round");
  const capEl = document.getElementById("stat-capacity");
  const remainEl = document.getElementById("stat-remaining");
  const exitsEl = document.getElementById("stat-exits");
  const skillLeftEl = document.getElementById("stat-skill-left");
  const skillHereEl = document.getElementById("stat-skill-here");
  const spiralBanner = document.getElementById("spiral-banner");
  const playBtn = document.getElementById("play-btn");
  const resetBtn = document.getElementById("reset-btn");
  const speedSelect = document.getElementById("speed-select");

  // The embedded view keeps the banner in place from the start, so the article
  // around it does not jump when a spiral is reached.
  const embedded = document.documentElement.classList.contains("embedded");
  function setBanner(text) {
    spiralBanner.hidden = !text;
    if (spiralBanner.textContent !== text) spiralBanner.textContent = text;
  }

  function render() {
    drawAgents(agentsCanvas, sim);
    drawChart(chartCanvas, sim);
    roundEl.textContent = sim.round;
    capEl.textContent = Math.round(sim.capacity);
    remainEl.textContent = sim.agents.filter((a) => !a.exited).length + " / " + N;
    exitsEl.textContent = sim.cumExits;
    const showSkill = (v) => (v === null ? "\u2013" : Math.round(v));
    skillHereEl.textContent = showSkill(sim.avgSkill(false));
    skillLeftEl.textContent = showSkill(sim.avgSkill(true));
    if (sim.spiralRound !== null) {
      setBanner(`Spiral reached at round ${sim.spiralRound}: exits have outpaced the institution's capacity to recover.`);
    } else if (embedded) {
      setBanner(sim.round === 0 ? "Press Run to start. You can move the sliders while it runs." : "No spiral so far.");
    } else {
      setBanner("");
    }
  }

  function tick() {
    sim.step();
    render();
    const alive = sim.agents.some((a) => !a.exited);
    if (sim.round >= MAX_HISTORY - 1 || !alive) {
      stop();
    }
  }

  function speedMs() {
    return { slow: 500, normal: 220, fast: 70 }[speedSelect.value] || 220;
  }

  function start() {
    running = true;
    playBtn.textContent = "Pause";
    timer = setInterval(tick, speedMs());
  }
  function stop() {
    running = false;
    playBtn.textContent = "Run";
    clearInterval(timer);
  }

  playBtn.addEventListener("click", () => (running ? stop() : start()));
  resetBtn.addEventListener("click", () => {
    stop();
    sim = new Simulation(readParams());
    render();
  });
  speedSelect.addEventListener("change", () => {
    if (running) { stop(); start(); }
  });
  for (const key of Object.keys(sliders)) {
    sliders[key].addEventListener("input", () => {
      syncOutputs();
      sim.setParams(readParams());
    });
  }

  syncOutputs();
  render();
  window.addEventListener("resize", render);
  window.addEventListener("themechange", render);
  document.fonts?.ready.then(render);
});
