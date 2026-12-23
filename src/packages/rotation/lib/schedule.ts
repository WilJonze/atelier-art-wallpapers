import type { DailyScheduleConfig } from './types';

export function computeNextRunDate(
  hour: number,
  minute: number,
  now: Date = new Date()
): Date {
  const next = new Date(now.getTime());
  next.setHours(hour, minute, 0, 0);
  if (next.getTime() <= now.getTime()) {
    next.setDate(next.getDate() + 1);
  }
  return next;
}

export function formatTime12Hour(hour: number, minute: number): string {
  const normalizedHour = ((hour % 24) + 24) % 24;
  const period = normalizedHour >= 12 ? 'PM' : 'AM';
  const displayHour = normalizedHour % 12 === 0 ? 12 : normalizedHour % 12;
  const displayMinute = String(Math.max(0, Math.min(59, minute))).padStart(2, '0');
  return `${displayHour}:${displayMinute} ${period}`;
}

export function formatCountdown(targetDate: Date, now: Date = new Date()): string {
  const diffMs = Math.max(0, targetDate.getTime() - now.getTime());
  const totalMinutes = Math.round(diffMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours <= 0 && minutes <= 1) return 'in less than a minute';
  if (hours <= 0) return `in ${minutes}m`;
  if (minutes === 0) return `in ${hours}h`;
  return `in ${hours}h ${minutes}m`;
}

export function describeSchedule(config: DailyScheduleConfig): string {
  if (!config.enabled) return 'Daily auto-change paused';
  const screenLabel =
    config.target === 'both'
      ? 'Home & Lock'
      : config.target === 'lock'
        ? 'Lock Screen'
        : 'Home Screen';
  return `Daily at ${formatTime12Hour(config.hour, config.minute)} · ${screenLabel}`;
}
