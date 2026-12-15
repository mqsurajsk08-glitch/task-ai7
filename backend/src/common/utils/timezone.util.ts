export const IST_TIMEZONE = 'Asia/Kolkata';
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * Returns a Date representing midnight UTC for the current calendar date in Asia/Kolkata.
 * Suitable for Prisma `@db.Date` columns.
 */
export function getIstDateOnly(input: Date = new Date()): Date {
  const istMs = input.getTime() + IST_OFFSET_MS;
  const d = new Date(istMs);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/**
 * Parses a YYYY-MM-DD string into a UTC-midnight Date object for `@db.Date` matching.
 */
export function parseDateOnly(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function formatIstDateString(date: Date = new Date()): string {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const d = String(ist.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatIstDisplay(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function getIstPeriodKeys(date: Date = new Date()): {
  daily: string;
  weekly: string;
  monthly: string;
} {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const d = String(ist.getUTCDate()).padStart(2, '0');

  // ISO week calculation
  const temp = new Date(Date.UTC(y, ist.getUTCMonth(), ist.getUTCDate()));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((temp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);

  return {
    daily: `${y}-${m}-${d}`,
    weekly: `${temp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`,
    monthly: `${y}-${m}`,
  };
}

export function getMinutesLateIst(checkInAt: Date, scheduleStartTime: string, graceMinutes: number): number {
  const ist = new Date(checkInAt.getTime() + IST_OFFSET_MS);
  const actualMinutes = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  const [sh, sm] = scheduleStartTime.split(':').map(Number);
  const expectedMinutes = (sh || 9) * 60 + (sm || 30) + graceMinutes;
  return actualMinutes > expectedMinutes ? actualMinutes - expectedMinutes : 0;
}

/**
 * Computes Haversine distance in meters between two GPS coordinates.
 */
export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (v: number) => (v * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}
