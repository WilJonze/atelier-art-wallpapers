import assert from 'node:assert/strict';
import test from 'node:test';
import { getCuratedHighlights } from '../../catalog';
import {
  computeNextRunDate,
  DEFAULT_SCHEDULE_CONFIG,
  describeSchedule,
  formatCountdown,
  formatTime12Hour,
  pickDailyArtwork,
} from '../schedule';

test('computeNextRunDate schedules same day when time is ahead and next day when time has passed', () => {
  const morning = new Date(2026, 11, 22, 6, 30, 0, 0);
  const sameDay = computeNextRunDate(7, 0, morning);
  assert.equal(sameDay.getDate(), 22);
  assert.equal(sameDay.getHours(), 7);
  assert.equal(formatCountdown(sameDay, morning), 'in 30m');

  const evening = new Date(2026, 11, 22, 20, 0, 0, 0);
  const nextDay = computeNextRunDate(7, 0, evening);
  assert.equal(nextDay.getDate(), 23);
  assert.equal(nextDay.getHours(), 7);
  assert.equal(formatCountdown(nextDay, evening), 'in 11h');
});

test('formatTime12Hour and describeSchedule produce readable labels', () => {
  assert.equal(formatTime12Hour(0, 5), '12:05 AM');
  assert.equal(formatTime12Hour(12, 0), '12:00 PM');
  assert.equal(formatTime12Hour(18, 30), '6:30 PM');

  assert.equal(
    describeSchedule(DEFAULT_SCHEDULE_CONFIG),
    'Daily at 7:00 AM · Home & Lock'
  );
  assert.equal(
    describeSchedule({ ...DEFAULT_SCHEDULE_CONFIG, target: 'lock', hour: 9, minute: 15 }),
    'Daily at 9:15 AM · Lock Screen'
  );
  assert.equal(
    describeSchedule({ ...DEFAULT_SCHEDULE_CONFIG, target: 'home', hour: 20, minute: 0 }),
    'Daily at 8:00 PM · Home Screen'
  );
  assert.equal(
    describeSchedule({ ...DEFAULT_SCHEDULE_CONFIG, enabled: false }),
    'Daily auto-change paused'
  );
});

test('pickDailyArtwork avoids recently applied artworks when unseen works remain', () => {
  const pool = getCuratedHighlights().slice(0, 3);
  const recentIds = [pool[0].id, pool[1].id];

  const pick = pickDailyArtwork(pool, recentIds, new Date(2026, 11, 22));
  assert.equal(pick?.id, pool[2].id);
});

test('pickDailyArtwork falls back to full pool once all artworks have been seen', () => {
  const pool = getCuratedHighlights().slice(0, 2);
  const pick = pickDailyArtwork(pool, pool.map((p) => p.id), new Date(2026, 11, 22));
  assert.ok(pick !== null);
  assert.ok(pool.some((p) => p.id === pick!.id));
});
