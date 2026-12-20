export function newId(prefix: string) {
  return `${prefix}_${crypto.randomUUID().replaceAll("-", "")}`;
}

export function nowIso() {
  return new Date().toISOString();
}

export function koreanDay(date = new Date()) {
  return new Date(date.getTime() + 9 * 3600000).toISOString().slice(0, 10);
}

export function endOfMonthIso(date = new Date()) {
  const day = new Date(koreanDay(date));
  return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 1) - 9 * 3600000 - 1).toISOString();
}
