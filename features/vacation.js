import { UTC_DAY, vacationPeriods } from "../core/resets.js";
import { calendarDateOptions } from "../ui/dates.js";
import { checklist } from "../core/state.js";
import { saveTracker } from "../core/storage.js";
import { CYCLES } from "../data/defaults.js";
import { render } from "./tracker.js";
import { $ } from "../ui/dom.js";

const vacationDateFormat = new Intl.DateTimeFormat(undefined, {
  ...calendarDateOptions,
  timeZone: "UTC",
});

function pendingVacation(now = Date.now()) {
  return vacationPeriods().find((period) => period && period.end > now);
}

const utcDate = (timestamp) => new Date(timestamp).toISOString().slice(0, 10);

function syncVacationSettings() {
  const now = Date.now();
  const period = pendingVacation(now);
  const today = utcDate(now);
  $("vacationDates").hidden = !!period;
  $("vacationStop").hidden = !period;
  $("vacationSave").hidden = !!period;
  if (!$("vacationStart").value) $("vacationStart").value = today;
  if (period) {
    const active = period.start <= now;
    const lastDay = Math.max(period.start, period.end - UTC_DAY);
    const dates =
      lastDay === period.start
        ? vacationDateFormat.format(period.start)
        : vacationDateFormat.formatRange(period.start, lastDay);
    $("vacationStatus").textContent =
      (active ? "Active" : "Scheduled") + " · " + dates + " UTC";
    $("vacationStop").textContent = active
      ? "End vacation"
      : "Cancel scheduled vacation";
  } else {
    $("vacationStatus").textContent = "";
  }
}

function syncVacationLength() {
  const custom = $("vacationLength").value === "custom";
  $("vacationDaysField").hidden = !custom;
  $("vacationDays").disabled = !custom;
}

function initializeVacationSettings() {
  $("vacationLength").onchange = syncVacationLength;
  $("vacationForm").onsubmit = (e) => {
    e.preventDefault();
    const now = Date.now();
    const date = $("vacationStart").value;
    const start = Date.parse(date + "T00:00:00Z");
    const length = $("vacationLength").value;
    const days =
      length === "custom" ? $("vacationDays").valueAsNumber : Number(length);
    const end = start + days * UTC_DAY;
    if (pendingVacation(now)) return syncVacationSettings();
    if (
      !Number.isFinite(start) ||
      utcDate(start) !== date ||
      start < CYCLES.daily.last(new Date(now))
    ) {
      $("vacationStatus").textContent =
        "Enter today or a future date in YYYY-MM-DD format.";
      return;
    }
    if (
      !Number.isSafeInteger(days) ||
      days < 1 ||
      end > Date.UTC(9999, 11, 31) + UTC_DAY
    ) {
      $("vacationStatus").textContent =
        "Enter a valid vacation length in whole days.";
      return;
    }
    checklist.vacations = [...vacationPeriods(), { start, end }];
    e.target.reset();
    syncVacationLength();
    saveTracker(new Date(now));
    syncVacationSettings();
    $("vacationPage").close();
    render();
  };
  $("vacationStop").onclick = () => {
    const now = Date.now();
    const period = pendingVacation(now);
    if (!period) return syncVacationSettings();
    if (period.start >= now)
      checklist.vacations = vacationPeriods().filter((item) => item !== period);
    else period.end = now;
    saveTracker(new Date(now));
    syncVacationSettings();
    $("vacationPage").close();
    render();
  };
}

function initializeVacationNavigation() {
  const dialog = $("vacationPage");
  const openVacation = () => {
    $("templateMenu").open = false;
    syncVacationSettings();
    if (!dialog.open) dialog.showModal();
    $("vacationLabel").focus();
  };
  $("vacationNav").onclick = openVacation;
  $("vacationManage").onclick = openVacation;
  $("vacationClose").onclick = () => dialog.close();
}

export {
  initializeVacationNavigation,
  initializeVacationSettings,
  syncVacationSettings,
};
