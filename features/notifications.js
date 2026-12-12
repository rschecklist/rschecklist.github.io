import { isTaskSkipped, taskAvailability } from "../core/tasks.js";
import { requiredTasks } from "../core/streaks.js";
import { vacationActive } from "../core/resets.js";
import { checklist, activeProfileData } from "../core/state.js";
import { KEY, save } from "../core/storage.js";
import { CYCLES } from "../data/defaults.js";
import { $, showNotice } from "../ui/dom.js";
import { renderProfiles } from "./profiles.js";

const RESET_REMINDER_MS = 2 * 60 * 60 * 1000;
const resetReminders = new Map();

function notificationsEnabled() {
  return (
    checklist.notif &&
    "Notification" in window &&
    Notification.permission === "granted"
  );
}

function remindBeforeReset(now) {
  if (!notificationsEnabled() || vacationActive(now.getTime())) return;
  for (const [key, cycle] of Object.entries(CYCLES)) {
    const deadline = cycle.next(cycle.last(now));
    const remaining = deadline - now.getTime();
    if (remaining <= 0 || remaining > RESET_REMINDER_MS) continue;
    const reminderKey =
      KEY + ".reset-reminder." + checklist.current + "." + key;
    if (resetReminders.get(reminderKey) === deadline) continue;
    if (
      !requiredTasks(key).some(
        (task) =>
          !activeProfileData.done[key][task.id] &&
          !taskAvailability(task, now, key)?.afterReset,
      )
    )
      continue;
    resetReminders.set(reminderKey, deadline);
    try {
      if (localStorage.getItem(reminderKey) === String(deadline)) continue;
      localStorage.setItem(reminderKey, String(deadline));
    } catch {}
    const minutes = Math.ceil(remaining / 60000);
    const time =
      minutes >= 60
        ? Math.floor(minutes / 60) +
          " hr" +
          (minutes % 60 ? " " + (minutes % 60) + " min" : "")
        : minutes + " min";
    notify(
      `${checklist.profiles[checklist.current].name}: ${cycle.title} reset in ${time}. You still have unfinished tasks.`,
      reminderKey + "." + deadline,
    );
  }
}

const availabilityReminders = new Map();
const availabilityPrefix = `${KEY}.availability.`;
let lastAvailabilityCleanup;

function cleanAvailabilityReminders(day) {
  if (lastAvailabilityCleanup === day) return;
  for (const [key, date] of availabilityReminders) {
    if (date !== day) availabilityReminders.delete(key);
  }
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (
        key?.startsWith(availabilityPrefix) &&
        localStorage.getItem(key) !== day
      ) {
        localStorage.removeItem(key);
      }
    }
    lastAvailabilityCleanup = day;
  } catch {}
}

function remindAvailability(now) {
  const day = now.toISOString().slice(0, 10);
  cleanAvailabilityReminders(day);
  if (vacationActive(now.getTime())) return;
  for (const [cycle, tasks] of Object.entries(activeProfileData.tasks)) {
    for (const task of tasks) {
      if (
        task.hidden ||
        activeProfileData.done[cycle][task.id] ||
        isTaskSkipped(task, activeProfileData.cycle[cycle])
      )
        continue;
      if (!taskAvailability(task, now, cycle)?.available) continue;
      const key = `${availabilityPrefix}${checklist.current}.${task.builtinId || `custom.${task.id}`}`;
      if (availabilityReminders.get(key) === day) continue;
      availabilityReminders.set(key, day);
      try {
        if (localStorage.getItem(key) === day) continue;
        localStorage.setItem(key, day);
      } catch {}
      const message = `${task.name} is available today.`;
      showNotice(message);
      notify(message, `${key}.${day}`);
    }
  }
}

function notify(m, tag) {
  if (!notificationsEnabled()) return;
  const options = { body: m, icon: "assets/icons/icon-192.png" };
  if (tag) options.tag = tag;
  const plain = () => {
    try {
      new Notification("RSChecklist", options);
    } catch {}
  };
  if (!("serviceWorker" in navigator)) {
    plain();
    return;
  }
  navigator.serviceWorker
    .getRegistration()
    .then((r) =>
      r && r.active ? r.showNotification("RSChecklist", options) : plain(),
    )
    .catch(plain);
}

function initializeNotifications() {
  $("bell").onclick = async () => {
    if (checklist.notif) {
      checklist.notif = false;
    } else {
      if (!("Notification" in window)) {
        showNotice("This browser doesn’t support notifications.");
        return;
      }
      let p = Notification.permission;
      if (p !== "granted") p = await Notification.requestPermission();
      if (p === "granted") {
        checklist.notif = true;
        notify(
          "Notifications on. While RSChecklist is open, you’ll get reminders for unfinished lists in the final two hours and a notification at reset.",
        );
      } else
        showNotice(
          "Notifications are blocked. Allow them in your browser’s site settings.",
          "error",
        );
    }
    save();
    renderProfiles();
  };
}

export {
  initializeNotifications,
  notify,
  remindBeforeReset,
  remindAvailability,
};
