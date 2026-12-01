// What counts as a subscription or a repeating bill: a monthly pattern alone is not enough for a small charge or for a payee that looks like a person.
import { describe, expect, it } from 'vitest';
import { looksLikePerson, MIN_MONTHLY, recurringCharges } from '../src/core/recurring.js';

const TODAY = new Date(2026, 11, 1);
let n = 0;
const row = (description, date, amount, category, details = '') => ({ id: `r${(n += 1)}`, date, direction: 'out', amount, category, status: 'approved', description, details, stream: 'BCA' });
const items = (rows, hidden = []) => recurringCharges(rows, { today: TODAY, hidden }).items;
const names = (rows) => items(rows).map((i) => i.name);

describe('a payee that looks like a person', () => {
  it('is two or three plain words with no business word', () => {
    expect(looksLikePerson('UMAR ZULKIFLI')).toBe(true);
    expect(looksLikePerson('MELIS NURMAULANI')).toBe(true);
    expect(looksLikePerson('mis kelapa jeruk')).toBe(true);
    expect(looksLikePerson('Biznet Prepaid')).toBe(false); // a business word
    expect(looksLikePerson('WARUNG MBA INUL')).toBe(false);
    expect(looksLikePerson('Kopi Kenangan')).toBe(false);
    expect(looksLikePerson('Netflix')).toBe(false); // one word
    expect(looksLikePerson('GOJEK 123')).toBe(false); // a digit
  });
});

describe('the monthly pattern', () => {
  it('a small charge repeated each month (a drink at the same stall) is not a subscription', () => {
    expect(MIN_MONTHLY).toBe(25000);
    expect(names([row('mis kelapa jeruk', '2026-10-30', 12000, 'Food & Beverages'), row('mis kelapa jeruk', '2026-11-30', 12000, 'Food & Beverages')])).toEqual([]);
    expect(names([row('Es Teh Manis', '2026-09-30', 24999, 'Food & Beverages'), row('Es Teh Manis', '2026-10-30', 24999, 'Food & Beverages'), row('Es Teh Manis', '2026-11-30', 24999, 'Food & Beverages')])).toEqual([]);
  });
  it('a charge from 25,000 up still counts when it repeats', () => {
    expect(names([row('Kopi Kenangan', '2026-10-30', 40000, 'Food & Beverages'), row('Kopi Kenangan', '2026-11-30', 40000, 'Food & Beverages')])).toEqual(['Kopi Kenangan']);
  });
  it('a payee that looks like a person (a transfer each month) is not a subscription, however large', () => {
    const umar = (category) => ['2026-09-27', '2026-10-27', '2026-11-27'].map((d) => row('UMAR ZULKIFLI', d, 140000, category));
    expect(names(umar('Hobi'))).toEqual([]);
  });
  it('a bill category is trusted: small amounts and person names count (dues, phone credit, insurance)', () => {
    const dues = ['2026-08-30', '2026-09-30', '2026-10-30', '2026-11-30'].map((d) => row('MELIS NURMAULANI', d, 20000, 'Iuran & Kas'));
    expect(names(dues)).toEqual(['MELIS NURMAULANI']);
    expect(names(['2026-10-05', '2026-11-05'].map((d) => row('Telkomsel Data', d, 15000, 'Pulsa & Internet')))).toEqual(['Telkomsel Data']);
    expect(names(['2026-10-12', '2026-11-12'].map((d) => row('ANDI WIJAYA', d, 300000, 'Asuransi')))).toEqual(['ANDI WIJAYA']);
    expect(names(['2026-09-27', '2026-10-27', '2026-11-27'].map((d) => row('UMAR ZULKIFLI', d, 140000, 'Iuran & Kas')))).toEqual(['UMAR ZULKIFLI']);
  });
  it('a receipt that says it renews is not affected, nor is a repeating category with one charge', () => {
    expect(names([row('RINA SETIAWAN', '2026-11-10', 15000, 'Hobi', 'renews 10 Desember 2026')])).toEqual(['RINA SETIAWAN']);
    const one = items([row('Spotify Family', '2026-11-20', 80000, 'Langganan Digital')]);
    expect(one).toHaveLength(1);
    expect(one[0].basis).toBe('category');
  });
  it('what you marked "not a subscription" is still left out', () => {
    const rows = ['2026-10-12', '2026-11-12'].map((d) => row('Gym Fitness Plus', d, 300000, 'Langganan Digital'));
    expect(names(rows)).toEqual(['Gym Fitness Plus']);
    expect(items(rows, ['gym fitness plus'])).toEqual([]);
  });
});
