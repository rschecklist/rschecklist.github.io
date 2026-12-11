const calendarDateOptions = { year: "numeric", month: "short", day: "numeric" };

const localDateFormat = new Intl.DateTimeFormat(undefined, calendarDateOptions);

const resetDateFormat = new Intl.DateTimeFormat(undefined, {
  ...calendarDateOptions,
  weekday: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
});

function formatDuration(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  if (ms < 60000) return `${seconds}s`;
  const minutes = Math.floor(ms / 60000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor(minutes / 60) % 24;
  const remainingMinutes = minutes % 60;
  if (days) return `${days}d ${hours}h ${remainingMinutes}m`;
  return hours ? `${hours}h ${remainingMinutes}m` : `${remainingMinutes}m`;
}

export {
  calendarDateOptions,
  formatDuration,
  localDateFormat,
  resetDateFormat,
};
