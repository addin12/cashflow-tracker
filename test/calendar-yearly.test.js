// A yearly plan stays in the calendar up to its date; everything else keeps the 45-day window.
import { describe, expect, it } from 'vitest';
import { CAL_DAYS, calendarEvents } from '../src/core/calevents.js';

const today = new Date(2026, 11, 1);
const events = (recurringItems) => calendarEvents({ plans: [], recurringItems, cards: [], payday: 28, today }).filter((k) => !k.includes('Gajian'));
const item = (name, nextDate, daysLeft, extra = {}) => ({ name, amount: 1200000, nextDate, daysLeft, ...extra });

describe('yearly plans in the calendar', () => {
  it('a yearly plan 200 days away is there', () => {
    expect(CAL_DAYS).toBe(45);
    expect(events([item('Domain karjimut', '2027-06-19', 200, { cycle: 'year' })])).toEqual(['2027-06-19|Domain karjimut · Rp1.200.000']);
  });
  it('a plan inside the window is there once, not twice', () => {
    expect(events([item('iCloud', '2026-12-20', 19, { cycle: 'year' })])).toEqual(['2026-12-20|iCloud · Rp1.200.000']);
  });
  it('a monthly subscription beyond the window and a yearly plan already past are not added', () => {
    expect(events([item('Netflix', '2027-03-01', 90), item('Old plan', '2026-11-20', -11, { cycle: 'year' })])).toEqual([]);
  });
});
