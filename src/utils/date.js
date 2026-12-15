/**
 * Local-timezone date helpers for timetable and dashboard views.
 * Avoids UTC shifts from Date.prototype.toISOString().
 */

export function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addDaysToLocalDate(dateString, days) {
  if (!dateString) return getLocalDateString();
  const date = new Date(`${dateString}T12:00:00`);
  if (Number.isNaN(date.getTime())) return getLocalDateString();
  date.setDate(date.getDate() + days);
  return getLocalDateString(date);
}

export function formatDisplayDate(dateString) {
  if (!dateString) return "";
  const date = new Date(`${dateString}T12:00:00`);
  if (Number.isNaN(date.getTime())) return dateString;
  return date.toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatBadgeDate(dateString) {
  if (!dateString) return "";
  const date = new Date(`${dateString}T12:00:00`);
  if (Number.isNaN(date.getTime())) return dateString;
  const weekday = date
    .toLocaleDateString("en-IN", { weekday: "long" })
    .toUpperCase();
  const rest = date
    .toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    })
    .toUpperCase();
  return `${weekday} · ${rest}`;
}
