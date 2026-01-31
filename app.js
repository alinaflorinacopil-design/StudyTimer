const workMinEl = document.getElementById("workMin");
const breakMinEl = document.getElementById("breakMin");
const taskInput = document.getElementById("taskInput");

const timeEl = document.getElementById("time");
const modeBadge = document.getElementById("modeBadge");

const startBtn = document.getElementById("startBtn");
const pauseBtn = document.getElementById("pauseBtn");
const resetBtn = document.getElementById("resetBtn");

const doneBtn = document.getElementById("doneBtn");
const failBtn = document.getElementById("failBtn");

const todayPomosEl = document.getElementById("todayPomos");
const todayMinutesEl = document.getElementById("todayMinutes");
const todayDoneEl = document.getElementById("todayDone");
const historyList = document.getElementById("historyList");
const clearHistoryBtn = document.getElementById("clearHistoryBtn");

const STORAGE_KEY = "studytimer_history_v1";

let mode = "work"; // "work" | "break"
let running = false;
let endAtMs = null;
let remainingMs = null;
let rafId = null;
let totalMs = null; // duration of current mode in ms

// UI elements added in index.html
const progressFill = document.getElementById("progressFill");

function nowDateKey(d = new Date()) {
  return d.toISOString().slice(0, 10); // YYYY-MM-DD
}

function loadHistory() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? []; }
  catch { return []; }
}

function saveHistory(items) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

function formatMMSS(ms) {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const m = String(Math.floor(totalSec / 60)).padStart(2, "0");
  const s = String(totalSec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function getModeMinutes() {
  const w = Math.max(1, parseInt(workMinEl.value || "25", 10));
  const b = Math.max(1, parseInt(breakMinEl.value || "5", 10));
  return mode === "work" ? w : b;
}

function setInitialTime() {
  remainingMs = getModeMinutes() * 60_000;
  totalMs = remainingMs;
  timeEl.textContent = formatMMSS(remainingMs);
  modeBadge.textContent = mode === "work" ? "TRABAJO" : "DESCANSO";
  modeBadge.classList.toggle("work", mode === "work");
  modeBadge.classList.toggle("break", mode !== "work");
  doneBtn.disabled = true;
  failBtn.disabled = true;
}

function setButtonsForState() {
  startBtn.disabled = running;
  pauseBtn.disabled = !running;
  resetBtn.disabled = false;
}

function playTimerSound() {
  // Crear un sonido de notificación usando Web Audio API
  const audioContext = new (window.AudioContext || window.webkitAudioContext)();
  const oscillator = audioContext.createOscillator();
  const gainNode = audioContext.createGain();
  
  oscillator.connect(gainNode);
  gainNode.connect(audioContext.destination);
  
  oscillator.frequency.value = 800; // Frecuencia en Hz
  oscillator.type = "sine";
  gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
  gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5);
  
  oscillator.start(audioContext.currentTime);
  oscillator.stop(audioContext.currentTime + 0.5);
}

function notifyTimerFinished() {
  // Reproducir sonido
  playTimerSound();
  
  // Mostrar notificación visual
  const message = mode === "work" 
    ? "¡Tiempo de descanso! 🎉" 
    : "¡Descanso terminado! Vuelve al trabajo 💪";
  
  alert(message);
}

function tick() {
  if (!running || endAtMs == null) return;
  remainingMs = endAtMs - Date.now();
  timeEl.textContent = formatMMSS(remainingMs);
  // update progress
  if (totalMs && totalMs > 0) {
    const perc = Math.max(0, Math.min(100, Math.round((1 - remainingMs / totalMs) * 100)));
    if (progressFill) progressFill.style.width = perc + "%";
    const bar = document.querySelector('.progress');
    if (bar) bar.setAttribute('aria-valuenow', String(perc));
  }

  if (remainingMs <= 0) {
    running = false;
    endAtMs = null;
    remainingMs = 0;
    timeEl.textContent = "00:00";
    setButtonsForState();

    // Notificar al usuario que el tiempo terminó
    notifyTimerFinished();

    // Solo pedimos resultado si era un bloque de trabajo
    if (mode === "work") {
      doneBtn.disabled = false;
      failBtn.disabled = false;
    } else {
      // Si era descanso, volvemos automáticamente a trabajo
      mode = "work";
      setInitialTime();
      // Iniciar automáticamente el siguiente bloque de trabajo
      start();
    }
    return;
  }

  rafId = requestAnimationFrame(tick);
}

function start() {
  if (running) return;
  // Si no hay remainingMs por algún motivo, recalcular
  if (remainingMs == null) setInitialTime();

  running = true;
  endAtMs = Date.now() + remainingMs;
  setButtonsForState();
  rafId = requestAnimationFrame(tick);
}

function pause() {
  if (!running) return;
  running = false;
  if (endAtMs != null) remainingMs = Math.max(0, endAtMs - Date.now());
  endAtMs = null;
  if (rafId) cancelAnimationFrame(rafId);
  setButtonsForState();
}

function resetAll() {
  pause();
  mode = "work";
  setInitialTime();
}

function addSession(completed) {
  const history = loadHistory();
  const workMinutes = Math.max(1, parseInt(workMinEl.value || "25", 10));
  const goal = (taskInput.value || "").trim();

  history.unshift({
    ts: Date.now(),
    date: nowDateKey(),
    goal: goal || "(sin objetivo)",
    workMinutes,
    completed: !!completed
  });

  saveHistory(history.slice(0, 200)); // guardamos hasta 200
  renderStatsAndHistory();

  // Después de registrar, pasamos a descanso automáticamente
  mode = "break";
  setInitialTime();
  
  // Iniciar automáticamente el descanso
  start();
}

// keyboard shortcuts
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space') { e.preventDefault(); if (running) pause(); else start(); }
  if (e.key === 'r' || e.key === 'R') resetAll();
  if (e.key === 'd' || e.key === 'D') { if (!doneBtn.disabled) doneBtn.click(); }
  if (e.key === 'f' || e.key === 'F') { if (!failBtn.disabled) failBtn.click(); }
});

function renderStatsAndHistory() {
  const history = loadHistory();
  const todayKey = nowDateKey();

  const today = history.filter(x => x.date === todayKey);
  const pomos = today.length;
  const minutes = today.reduce((acc, x) => acc + (x.workMinutes || 0), 0);
  const done = today.filter(x => x.completed).length;

  todayPomosEl.textContent = String(pomos);
  todayMinutesEl.textContent = String(minutes);
  todayDoneEl.textContent = String(done);

  historyList.innerHTML = "";
  history.slice(0, 10).forEach(item => {
    const d = new Date(item.ts);
    const hhmm = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const status = item.completed ? "✅" : "❌";
    const li = document.createElement("li");
    li.textContent = `${status} ${hhmm} — ${item.goal} (${item.workMinutes} min)`;
    historyList.appendChild(li);
  });
}

// Eventos
startBtn.addEventListener("click", start);
pauseBtn.addEventListener("click", pause);
resetBtn.addEventListener("click", resetAll);

doneBtn.addEventListener("click", () => addSession(true));
failBtn.addEventListener("click", () => addSession(false));

workMinEl.addEventListener("change", () => { if (!running && mode === "work") setInitialTime(); });
breakMinEl.addEventListener("change", () => { if (!running && mode === "break") setInitialTime(); });

clearHistoryBtn.addEventListener("click", () => {
  localStorage.removeItem(STORAGE_KEY);
  renderStatsAndHistory();
});

// Init
setInitialTime();
setButtonsForState();
renderStatsAndHistory();
