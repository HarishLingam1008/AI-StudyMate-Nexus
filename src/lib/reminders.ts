import type { ReminderCategory, ReminderRepeat, StudyReminder } from '../types/app';

export const ASIA_KOLKATA_TZ = 'Asia/Kolkata';

export const REMINDER_CATEGORIES: ReminderCategory[] = [
  'Study Session',
  'Exam Preparation',
  'Quiz Practice',
  'Revision',
  'Assignment',
  'Custom Reminder',
];

export const REMINDER_REPEAT_OPTIONS: Array<{ value: ReminderRepeat; label: string }> = [
  { value: 'none', label: 'Does not repeat' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'custom', label: 'Custom interval' },
];

export type ReminderBucket = 'upcoming' | 'overdue' | 'completed';

/**
 * Returns the current date (YYYY-MM-DD) and time (HH:mm) in Asia/Kolkata timezone.
 */
export function getNowIstParts(now: Date = new Date()): { dateKey: string; timeKey: string } {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: ASIA_KOLKATA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hour = map.hour === '24' ? '00' : map.hour || '00';
  return {
    dateKey: `${map.year}-${map.month}-${map.day}`,
    timeKey: `${hour}:${map.minute || '00'}`,
  };
}

/**
 * Converts a YYYY-MM-DD date and HH:mm time interpreted in Asia/Kolkata (+05:30)
 * into a UTC ISO-8601 string. Returns null if invalid.
 */
export function parseIstDateTimeToIso(dateKey: string, timeKey: string): string | null {
  const dMatch = dateKey.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const tMatch = timeKey.trim().match(/^(\d{2}):(\d{2})$/);
  if (!dMatch || !tMatch) return null;

  const year = Number(dMatch[1]);
  const month = Number(dMatch[2]);
  const day = Number(dMatch[3]);
  const hour = Number(tMatch[1]);
  const minute = Number(tMatch[2]);

  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) {
    return null;
  }

  // Validate calendar day (e.g., reject Feb 30)
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  // IST has no daylight saving time — fixed UTC+05:30 offset
  const parsed = new Date(`${dateKey.trim()}T${timeKey.trim()}:00+05:30`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

/**
 * Formats an ISO-8601 timestamp for display in Asia/Kolkata timezone.
 */
export function formatReminderIst(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${new Intl.DateTimeFormat('en-IN', {
    timeZone: ASIA_KOLKATA_TZ,
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d)} IST`;
}

/**
 * Returns default future date/time in Asia/Kolkata rounded up nicely for new reminders.
 */
export function getDefaultFutureIstParts(offsetMinutes = 30): {
  dateKey: string;
  timeKey: string;
} {
  const future = new Date(Date.now() + offsetMinutes * 60_000);
  return getNowIstParts(future);
}

/**
 * Computes the next future occurrence for a repeating reminder, keeping the exact IST time.
 * Always advances at least once, and keeps stepping forward if `fromMs` is far ahead.
 */
export function computeNextOccurrence(
  reminder: Pick<StudyReminder, 'dateKey' | 'timeKey' | 'repeat' | 'customIntervalDays'>,
  afterMs: number = Date.now()
): { scheduledAt: string; dateKey: string; timeKey: string } | null {
  if (reminder.repeat === 'none') return null;
  const dMatch = reminder.dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const tMatch = reminder.timeKey.match(/^(\d{2}):(\d{2})$/);
  if (!dMatch || !tMatch) return null;

  let year = Number(dMatch[1]);
  let month = Number(dMatch[2]) - 1;
  let day = Number(dMatch[3]);
  const timeKey = `${tMatch[1]}:${tMatch[2]}`;

  const customDays = Math.max(1, Math.min(365, Math.round(reminder.customIntervalDays || 1)));
  const stepOnce = () => {
    if (reminder.repeat === 'daily') {
      const next = new Date(Date.UTC(year, month, day + 1));
      year = next.getUTCFullYear();
      month = next.getUTCMonth();
      day = next.getUTCDate();
    } else if (reminder.repeat === 'weekly') {
      const next = new Date(Date.UTC(year, month, day + 7));
      year = next.getUTCFullYear();
      month = next.getUTCMonth();
      day = next.getUTCDate();
    } else if (reminder.repeat === 'monthly') {
      const targetMonth = month + 1;
      const base = new Date(Date.UTC(year, targetMonth, 1));
      const lastDay = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0)).getUTCDate();
      year = base.getUTCFullYear();
      month = base.getUTCMonth();
      day = Math.min(day, lastDay);
    } else {
      const next = new Date(Date.UTC(year, month, day + customDays));
      year = next.getUTCFullYear();
      month = next.getUTCMonth();
      day = next.getUTCDate();
    }
  };

  let guard = 0;
  let iso = '';
  let dateKey = '';
  do {
    stepOnce();
    const mm = String(month + 1).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    dateKey = `${year}-${mm}-${dd}`;
    iso = parseIstDateTimeToIso(dateKey, timeKey) || '';
    guard += 1;
  } while (iso && new Date(iso).getTime() <= afterMs && guard < 1000);

  if (!iso) return null;
  return { scheduledAt: iso, dateKey, timeKey };
}

export function formatRepeatLabel(
  repeat: ReminderRepeat,
  customIntervalDays?: number
): string {
  if (repeat === 'none') return 'One-time';
  if (repeat === 'daily') return 'Daily';
  if (repeat === 'weekly') return 'Weekly';
  if (repeat === 'monthly') return 'Monthly';
  const n = Math.max(1, Math.round(customIntervalDays || 1));
  return n === 1 ? 'Every day' : `Every ${n} days`;
}

export function getReminderBucket(
  reminder: StudyReminder,
  nowMs: number = Date.now()
): ReminderBucket {
  if (reminder.completed) return 'completed';
  const ms = new Date(reminder.scheduledAt).getTime();
  if (!Number.isNaN(ms) && ms <= nowMs) return 'overdue';
  return 'upcoming';
}

export type BrowserNotificationSupportState =
  | 'granted'
  | 'default'
  | 'denied'
  | 'unsupported';

export function getNotificationPermissionState(): BrowserNotificationSupportState {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<BrowserNotificationSupportState> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function getBlockedNotificationInstructions(): string {
  return 'Notifications are blocked in your browser. Click the lock/settings icon next to the URL bar, set Notifications to Allow, and reload this page.';
}

export interface NotificationDeliveryResult {
  delivered: boolean;
  via: 'sw' | 'window' | 'blocked' | 'unsupported';
  error?: string;
}

/**
 * Delivers a notification via the active Service Worker registration when available
 * (best support on Chrome/Android/PWA), falling back to the window Notifications API.
 */
export async function deliverBrowserNotification(params: {
  title: string;
  body: string;
  tag: string;
}): Promise<NotificationDeliveryResult> {
  const perm = getNotificationPermissionState();
  if (perm === 'unsupported') return { delivered: false, via: 'unsupported' };
  if (perm !== 'granted') return { delivered: false, via: 'blocked' };

  const options: NotificationOptions = {
    body: params.body,
    tag: params.tag,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
  };

  // Prefer active Service Worker registration (does not conflict with vite-plugin-pwa)
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const reg = await Promise.race([
        navigator.serviceWorker.getRegistration(),
        new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 1500)),
      ]);
      if (reg && reg.active && typeof reg.showNotification === 'function') {
        await reg.showNotification(params.title, options);
        return { delivered: true, via: 'sw' };
      }
    } catch {
      // Fall back to window Notification constructor
    }
  }

  try {
    const n = new Notification(params.title, options);
    n.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore
      }
      n.close();
    };
    return { delivered: true, via: 'window' };
  } catch (err) {
    return {
      delivered: false,
      via: 'window',
      error: err instanceof Error ? err.message : 'Notification API failed.',
    };
  }
}
