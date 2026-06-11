const STORAGE_KEY = "medicine-reminder-state-v1";
const SNOOZE_MINUTES = 10;

const seedState = {
  medicines: [
    {
      id: crypto.randomUUID(),
      name: "维生素D",
      dose: "1粒",
      times: ["08:30"],
      frequency: "daily",
      notes: "早餐后服用",
    },
    {
      id: crypto.randomUUID(),
      name: "降压药",
      dose: "1片",
      times: ["20:00"],
      frequency: "daily",
      notes: "每天固定时间",
    },
  ],
  logs: [],
  snoozes: {},
};

let state = loadState();
let activeReminder = null;

const els = {
  todayText: document.querySelector("#todayText"),
  scheduleSummary: document.querySelector("#scheduleSummary"),
  timeline: document.querySelector("#timeline"),
  historyList: document.querySelector("#historyList"),
  medicineList: document.querySelector("#medicineList"),
  form: document.querySelector("#medicineForm"),
  medicineId: document.querySelector("#medicineId"),
  medicineName: document.querySelector("#medicineName"),
  medicineDose: document.querySelector("#medicineDose"),
  medicineTimes: document.querySelector("#medicineTimes"),
  medicineFrequency: document.querySelector("#medicineFrequency"),
  medicineNotes: document.querySelector("#medicineNotes"),
  formHeading: document.querySelector("#formHeading"),
  statusFilter: document.querySelector("#statusFilter"),
  notifyButton: document.querySelector("#notifyButton"),
  focusFormButton: document.querySelector("#focusFormButton"),
  resetFormButton: document.querySelector("#resetFormButton"),
  clearDataButton: document.querySelector("#clearDataButton"),
  permissionDot: document.querySelector("#permissionDot"),
  permissionTitle: document.querySelector("#permissionTitle"),
  permissionText: document.querySelector("#permissionText"),
  dialog: document.querySelector("#reminderDialog"),
  dialogTitle: document.querySelector("#dialogTitle"),
  dialogText: document.querySelector("#dialogText"),
  dialogTaken: document.querySelector("#dialogTaken"),
  dialogSnooze: document.querySelector("#dialogSnooze"),
};

function loadState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return structuredClone(seedState);
  try {
    const saved = JSON.parse(raw);
    return {
      medicines: Array.isArray(saved.medicines) ? saved.medicines : [],
      logs: Array.isArray(saved.logs) ? saved.logs : [],
      snoozes: saved.snoozes && typeof saved.snoozes === "object" ? saved.snoozes : {},
    };
  } catch {
    return structuredClone(seedState);
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function todayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function getWeekMode(date = new Date()) {
  const day = date.getDay();
  return day === 0 || day === 6 ? "weekend" : "weekday";
}

function appliesToday(medicine) {
  if (medicine.frequency === "daily") return true;
  return medicine.frequency === getWeekMode();
}

function parseTimes(value) {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      const match = item.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
      if (!match) return null;
      return `${match[1]}:${match[2]}`;
    })
    .filter(Boolean)
    .filter((item, index, arr) => arr.indexOf(item) === index)
    .sort();
}

function reminderId(medicineId, time, date = todayKey()) {
  return `${date}:${medicineId}:${time}`;
}

function getLog(reminderKey) {
  return state.logs.find((log) => log.reminderKey === reminderKey);
}

function minutesFromTime(time) {
  const [hours, minutes] = time.split(":").map(Number);
  return hours * 60 + minutes;
}

function minutesNow(date = new Date()) {
  return date.getHours() * 60 + date.getMinutes();
}

function buildSchedule() {
  const date = todayKey();
  const nowMinutes = minutesNow();

  return state.medicines
    .filter(appliesToday)
    .flatMap((medicine) =>
      medicine.times.map((time) => {
        const key = reminderId(medicine.id, time, date);
        const log = getLog(key);
        const snoozeUntil = state.snoozes[key] ? new Date(state.snoozes[key]) : null;
        const isSnoozed = snoozeUntil && snoozeUntil > new Date();
        const isMissed = !log && !isSnoozed && nowMinutes > minutesFromTime(time) + 30;
        const status = log?.status ?? (isSnoozed ? "snoozed" : isMissed ? "missed" : "pending");
        return { key, medicine, time, status, snoozeUntil };
      }),
    )
    .sort((a, b) => a.time.localeCompare(b.time));
}

function statusText(status) {
  return {
    pending: "待服用",
    taken: "已服用",
    snoozed: "稍后提醒",
    missed: "已错过",
  }[status];
}

function render() {
  renderDate();
  renderPermission();
  renderTimeline();
  renderMedicines();
  renderHistory();
}

function renderDate() {
  const formatter = new Intl.DateTimeFormat("zh-CN", {
    dateStyle: "full",
  });
  els.todayText.textContent = formatter.format(new Date());
}

function renderPermission() {
  if (!("Notification" in window)) {
    els.permissionTitle.textContent = "此浏览器不支持通知";
    els.permissionText.textContent = "仍可在页面打开时看到弹窗提醒。";
    els.permissionDot.classList.remove("granted");
    return;
  }

  const permission = Notification.permission;
  els.permissionDot.classList.toggle("granted", permission === "granted");
  els.permissionTitle.textContent = permission === "granted" ? "通知已开启" : "通知未开启";
  els.permissionText.textContent =
    permission === "granted"
      ? "页面打开时，到点会弹出系统通知和页面提醒。"
      : "点击右上角铃铛，允许浏览器发送提醒。";
}

function renderTimeline() {
  const filter = els.statusFilter.value;
  const schedule = buildSchedule();
  const visible = filter === "all" ? schedule : schedule.filter((item) => item.status === filter);
  const pendingCount = schedule.filter((item) => item.status === "pending" || item.status === "snoozed").length;
  els.scheduleSummary.textContent = schedule.length
    ? `今天 ${schedule.length} 次提醒，${pendingCount} 次仍需处理`
    : "今天没有提醒";

  if (!visible.length) {
    els.timeline.innerHTML = `<div class="empty-state">没有符合条件的提醒</div>`;
    return;
  }

  els.timeline.innerHTML = visible
    .map((item) => {
      const snoozeText = item.snoozeUntil
        ? `<p>稍后提醒到 ${item.snoozeUntil.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}</p>`
        : "";
      return `
        <article class="timeline-row ${item.status === "missed" ? "missed" : ""}">
          <div class="time-chip">${item.time}</div>
          <div class="medicine-main">
            <strong>${escapeHtml(item.medicine.name)} · ${escapeHtml(item.medicine.dose)}</strong>
            <p>${escapeHtml(item.medicine.notes || "无备注")}</p>
            ${snoozeText}
            <span class="status-label ${item.status === "missed" ? "missed" : ""}">${statusText(item.status)}</span>
          </div>
          <div class="timeline-actions">
            <button class="timeline-action" data-action="taken" data-key="${item.key}">已服用</button>
            <button class="timeline-action secondary" data-action="snooze" data-key="${item.key}">稍后</button>
          </div>
        </article>
      `;
    })
    .join("");
}

function renderMedicines() {
  if (!state.medicines.length) {
    els.medicineList.innerHTML = `<div class="empty-state">还没有药品提醒</div>`;
    return;
  }

  els.medicineList.innerHTML = state.medicines
    .map(
      (medicine) => `
      <article class="medicine-item">
        <div>
          <strong>${escapeHtml(medicine.name)}</strong>
          <p>${escapeHtml(medicine.dose)} · ${medicine.times.join(", ")}</p>
          <small>${frequencyText(medicine.frequency)}</small>
        </div>
        <div class="medicine-actions">
          <button class="medicine-action" data-action="edit" data-id="${medicine.id}">编辑</button>
          <button class="medicine-action delete" data-action="delete" data-id="${medicine.id}">删除</button>
        </div>
      </article>
    `,
    )
    .join("");
}

function renderHistory() {
  const recent = state.logs.slice(-8).reverse();
  if (!recent.length) {
    els.historyList.innerHTML = `<div class="empty-state">服药后会在这里显示记录</div>`;
    return;
  }

  els.historyList.innerHTML = recent
    .map(
      (log) => `
      <article class="history-item">
        <div>
          <strong>${escapeHtml(log.name)}</strong>
          <p>${escapeHtml(log.dose)} · ${statusText(log.status)}</p>
        </div>
        <small>${new Date(log.createdAt).toLocaleString("zh-CN", {
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
        })}</small>
      </article>
    `,
    )
    .join("");
}

function frequencyText(value) {
  return {
    daily: "每天",
    weekday: "工作日",
    weekend: "周末",
  }[value];
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function upsertMedicine(event) {
  event.preventDefault();
  const times = parseTimes(els.medicineTimes.value);
  if (!times.length) {
    els.medicineTimes.setCustomValidity("请输入 24 小时制时间，例如 08:00, 20:30");
    els.medicineTimes.reportValidity();
    return;
  }
  els.medicineTimes.setCustomValidity("");

  const payload = {
    id: els.medicineId.value || crypto.randomUUID(),
    name: els.medicineName.value.trim(),
    dose: els.medicineDose.value.trim(),
    times,
    frequency: els.medicineFrequency.value,
    notes: els.medicineNotes.value.trim(),
  };

  const existingIndex = state.medicines.findIndex((medicine) => medicine.id === payload.id);
  if (existingIndex >= 0) {
    state.medicines[existingIndex] = payload;
  } else {
    state.medicines.push(payload);
  }

  saveState();
  resetForm();
  render();
}

function resetForm() {
  els.form.reset();
  els.medicineId.value = "";
  els.formHeading.textContent = "新增药品提醒";
}

function markTaken(key) {
  const item = buildSchedule().find((entry) => entry.key === key);
  if (!item) return;
  state.logs = state.logs.filter((log) => log.reminderKey !== key);
  state.logs.push({
    reminderKey: key,
    medicineId: item.medicine.id,
    name: item.medicine.name,
    dose: item.medicine.dose,
    status: "taken",
    createdAt: new Date().toISOString(),
  });
  delete state.snoozes[key];
  saveState();
  render();
}

function snooze(key) {
  state.snoozes[key] = new Date(Date.now() + SNOOZE_MINUTES * 60 * 1000).toISOString();
  saveState();
  render();
}

function editMedicine(id) {
  const medicine = state.medicines.find((item) => item.id === id);
  if (!medicine) return;
  els.medicineId.value = medicine.id;
  els.medicineName.value = medicine.name;
  els.medicineDose.value = medicine.dose;
  els.medicineTimes.value = medicine.times.join(", ");
  els.medicineFrequency.value = medicine.frequency;
  els.medicineNotes.value = medicine.notes || "";
  els.formHeading.textContent = "编辑药品提醒";
  els.medicineName.focus();
}

function deleteMedicine(id) {
  const medicine = state.medicines.find((item) => item.id === id);
  if (!medicine) return;
  const confirmed = confirm(`删除“${medicine.name}”的提醒？`);
  if (!confirmed) return;
  state.medicines = state.medicines.filter((item) => item.id !== id);
  state.logs = state.logs.filter((log) => log.medicineId !== id);
  saveState();
  render();
}

async function requestNotifications() {
  if (!("Notification" in window)) return;
  await Notification.requestPermission();
  renderPermission();
}

function checkDueReminders() {
  const now = new Date();
  const current = now.toTimeString().slice(0, 5);
  const due = buildSchedule().filter((item) => {
    if (item.status === "taken") return false;
    if (item.snoozeUntil) {
      const delta = Math.abs(item.snoozeUntil.getTime() - now.getTime());
      return delta < 30_000;
    }
    return item.time === current && now.getSeconds() < 30;
  });

  due.forEach(showReminder);
}

function showReminder(item) {
  if (activeReminder === item.key) return;
  activeReminder = item.key;
  els.dialogTitle.textContent = `${item.time} 该吃药了`;
  els.dialogText.textContent = `${item.medicine.name}，${item.medicine.dose}${item.medicine.notes ? `。${item.medicine.notes}` : ""}`;

  if ("Notification" in window && Notification.permission === "granted") {
    new Notification("药时提醒", {
      body: `${item.medicine.name} · ${item.medicine.dose}`,
      tag: item.key,
    });
  }

  if (!els.dialog.open) {
    els.dialog.showModal();
  }
}

els.form.addEventListener("submit", upsertMedicine);
els.statusFilter.addEventListener("change", renderTimeline);
els.notifyButton.addEventListener("click", requestNotifications);
els.focusFormButton.addEventListener("click", () => els.medicineName.focus());
els.resetFormButton.addEventListener("click", resetForm);
els.clearDataButton.addEventListener("click", () => {
  if (!confirm("清空所有药品、提醒和记录？")) return;
  state = structuredClone(seedState);
  saveState();
  resetForm();
  render();
});

els.timeline.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  if (button.dataset.action === "taken") markTaken(button.dataset.key);
  if (button.dataset.action === "snooze") snooze(button.dataset.key);
});

els.medicineList.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  if (button.dataset.action === "edit") editMedicine(button.dataset.id);
  if (button.dataset.action === "delete") deleteMedicine(button.dataset.id);
});

els.dialog.addEventListener("close", () => {
  if (!activeReminder) return;
  if (els.dialog.returnValue === "taken") markTaken(activeReminder);
  if (els.dialog.returnValue === "snooze") snooze(activeReminder);
  activeReminder = null;
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./service-worker.js").catch(() => {});
}

render();
checkDueReminders();
setInterval(() => {
  checkDueReminders();
  renderTimeline();
}, 30_000);
