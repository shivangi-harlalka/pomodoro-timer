"use strict";

const MODES = {
  focus: {
    label: "Focus",
    durationMs: 25 * 60 * 1000,
    readyText: "Ready to focus",
    runningText: "Focusing…",
    completeText: "Focus complete! Take a break.",
  },
  short: {
    label: "Short Break",
    durationMs: 5 * 60 * 1000,
    readyText: "Ready for a short break",
    runningText: "Recharging…",
    completeText: "Break over! Ready to focus.",
  },
  long: {
    label: "Long Break",
    durationMs: 15 * 60 * 1000,
    readyText: "Ready for a long break",
    runningText: "Resting…",
    completeText: "Long break over! Ready to focus.",
  },
};

const RING_RADIUS = 126;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const STORAGE_KEY = "pomodoro.dailySessions";

const timerCard = document.querySelector(".timer-card");
const timeDisplay = document.getElementById("time-display");
const statusText = document.getElementById("status-text");
const progressCircle = document.getElementById("progress-circle");
const startBtn = document.getElementById("start-btn");
const pauseBtn = document.getElementById("pause-btn");
const resetBtn = document.getElementById("reset-btn");
const soundToggle = document.getElementById("sound-toggle");
const modeButtons = document.querySelectorAll(".mode-btn");
const sessionDots = document.querySelectorAll(".dot");
const sessionCount = document.getElementById("session-count");

let currentMode = "focus";
let remainingMs = MODES[currentMode].durationMs;
let endTime = null;
let tickIntervalId = null;
let isRunning = false;
let isComplete = false;
let soundEnabled = true;
let audioContext = null;
let sessionDate = getTodayKey();
let completedFocusSessions = loadTodayCount();

function getTodayKey() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function loadTodayCount() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return 0;
    }

    const parsed = JSON.parse(raw);
    if (
      parsed &&
      parsed.date === getTodayKey() &&
      Number.isInteger(parsed.count) &&
      parsed.count >= 0
    ) {
      return parsed.count;
    }
  } catch {
    // Ignore storage errors (e.g. private browsing or disabled storage).
  }

  return 0;
}

function saveTodayCount(count) {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ date: sessionDate, count })
    );
  } catch {
    // Ignore storage errors.
  }
}

function syncSessionDate() {
  const today = getTodayKey();
  if (today !== sessionDate) {
    sessionDate = today;
    completedFocusSessions = 0;
    saveTodayCount(0);
    updateSessionTracker();
  }
}

progressCircle.style.strokeDasharray = String(RING_CIRCUMFERENCE);
progressCircle.style.strokeDashoffset = "0";

function formatTime(ms) {
  const totalSeconds = Math.ceil(Math.max(0, ms) / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function updateProgressRing(snapImmediately = false) {
  const totalMs = MODES[currentMode].durationMs;
  const fractionElapsed = 1 - Math.max(0, Math.min(remainingMs, totalMs)) / totalMs;
  const offset = RING_CIRCUMFERENCE * fractionElapsed;

  if (snapImmediately) {
    progressCircle.classList.add("no-transition");
    progressCircle.style.strokeDashoffset = String(offset);
    progressCircle.getBoundingClientRect();
    progressCircle.classList.remove("no-transition");
  } else {
    progressCircle.style.strokeDashoffset = String(offset);
  }
}

function updateDisplay(snapRing = false) {
  const formatted = formatTime(remainingMs);
  timeDisplay.textContent = formatted;
  updateProgressRing(snapRing);

  const label = MODES[currentMode].label;
  document.title = isRunning
    ? `${formatted} — ${label} | Pomodoro Timer`
    : isComplete
      ? `Done — ${label} | Pomodoro Timer`
      : `${formatted} — ${label} | Pomodoro Timer`;
}

function updateControls() {
  startBtn.disabled = isRunning;
  pauseBtn.disabled = !isRunning;
}

function updateSessionTracker() {
  const cycleCount = completedFocusSessions % 4;
  const filledDots =
    completedFocusSessions > 0 && cycleCount === 0 ? 4 : cycleCount;

  sessionDots.forEach((dot, index) => {
    dot.classList.toggle("is-filled", index < filledDots);
  });

  const noun = completedFocusSessions === 1 ? "session" : "sessions";
  sessionCount.textContent = `${completedFocusSessions} Pomodoro ${noun} today`;
}

function stopTicking() {
  if (tickIntervalId !== null) {
    clearInterval(tickIntervalId);
    tickIntervalId = null;
  }
  isRunning = false;
  endTime = null;
}

function getAudioContext() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) {
    return null;
  }

  if (!audioContext) {
    audioContext = new AudioCtx();
  }

  return audioContext;
}

function unlockAudio() {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
  } catch {
    // Ignore audio errors if the browser restricts playback.
  }
}

function playChime() {
  if (!soundEnabled) {
    return;
  }

  try {
    const ctx = getAudioContext();
    if (!ctx) {
      return;
    }

    const scheduleNotes = () => {
      const notes = [523.25, 659.25, 783.99];

      notes.forEach((frequency, index) => {
        const startAt = ctx.currentTime + index * 0.18;
        const oscillator = ctx.createOscillator();
        const gain = ctx.createGain();

        oscillator.type = "sine";
        oscillator.frequency.setValueAtTime(frequency, startAt);

        gain.gain.setValueAtTime(0.0001, startAt);
        gain.gain.exponentialRampToValueAtTime(0.12, startAt + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.75);

        oscillator.connect(gain);
        gain.connect(ctx.destination);

        oscillator.start(startAt);
        oscillator.stop(startAt + 0.78);
      });
    };

    if (ctx.state === "suspended") {
      ctx.resume().then(scheduleNotes).catch(() => {});
    } else {
      scheduleNotes();
    }
  } catch {
    // Ignore audio errors if the browser restricts playback.
  }
}

function finishTimer() {
  stopTicking();
  remainingMs = 0;
  isComplete = true;
  timerCard.classList.add("is-complete");

  syncSessionDate();
  if (currentMode === "focus") {
    completedFocusSessions += 1;
    saveTodayCount(completedFocusSessions);
    updateSessionTracker();
  }

  statusText.textContent = MODES[currentMode].completeText;
  updateDisplay(false);
  updateControls();
  playChime();
}

function tick() {
  if (!isRunning || endTime === null) {
    return;
  }

  remainingMs = Math.max(0, endTime - Date.now());
  if (remainingMs === 0) {
    finishTimer();
    return;
  }

  updateDisplay(false);
}

function startTimer() {
  if (isRunning) {
    return;
  }

  unlockAudio();
  syncSessionDate();

  if (remainingMs <= 0) {
    remainingMs = MODES[currentMode].durationMs;
    updateDisplay(true);
  }

  isComplete = false;
  timerCard.classList.remove("is-complete");
  isRunning = true;
  endTime = Date.now() + remainingMs;
  statusText.textContent = MODES[currentMode].runningText;
  updateControls();
  updateDisplay(false);

  tickIntervalId = setInterval(tick, 200);
}

function pauseTimer() {
  if (!isRunning) {
    return;
  }

  remainingMs = Math.max(0, endTime - Date.now());
  stopTicking();
  statusText.textContent = "Paused";
  updateDisplay(false);
  updateControls();
}

function resetTimer() {
  stopTicking();
  isComplete = false;
  timerCard.classList.remove("is-complete");
  remainingMs = MODES[currentMode].durationMs;
  statusText.textContent = MODES[currentMode].readyText;
  updateDisplay(true);
  updateControls();
}

function switchMode(newMode) {
  if (!MODES[newMode] || newMode === currentMode) {
    return;
  }

  currentMode = newMode;
  document.body.dataset.mode = newMode;

  modeButtons.forEach((button) => {
    const active = button.dataset.mode === newMode;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });

  resetTimer();
}

startBtn.addEventListener("click", startTimer);
pauseBtn.addEventListener("click", pauseTimer);
resetBtn.addEventListener("click", resetTimer);

soundToggle.addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  if (soundEnabled) {
    unlockAudio();
  }
  soundToggle.setAttribute("aria-pressed", String(soundEnabled));
  soundToggle.setAttribute(
    "aria-label",
    soundEnabled ? "Mute completion chime" : "Unmute completion chime"
  );
  soundToggle.title = soundEnabled ? "Sound on" : "Sound off";
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    syncSessionDate();
  }
});

modeButtons.forEach((button) => {
  button.addEventListener("click", () => {
    switchMode(button.dataset.mode);
  });
});

document.addEventListener("keydown", (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) {
    return;
  }

  const key = event.key.toLowerCase();
  const isInteractiveTarget =
    event.target instanceof HTMLElement &&
    (event.target.tagName === "BUTTON" || event.target.tagName === "INPUT");

  if (key === " " && !isInteractiveTarget) {
    event.preventDefault();
    if (isRunning) {
      pauseTimer();
    } else {
      startTimer();
    }
  } else if (key === "r") {
    resetTimer();
  }
});

updateDisplay(true);
updateControls();
updateSessionTracker();
