// Small interface details of docs/UI-DIRECTION.md kept true in the stylesheet (the real-browser side is scripts/polish-check.mjs).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/ui/styles.css', import.meta.url), 'utf8');
const settings = readFileSync(new URL('../src/ui/settings.js', import.meta.url), 'utf8');
const rule = (selector) => { const m = css.match(new RegExp(`(^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`)); return m ? m[2] : ''; };

describe('interface details', () => {
  it('lines figures up everywhere, and a tap is a tap', () => {
    const body = rule('body');
    expect(body).toMatch(/font-variant-numeric:\s*tabular-nums/);
    expect(body).toMatch(/touch-action:\s*manipulation/);
  });
  it('balances titles and tidies the ends of paragraphs', () => {
    expect(css).toMatch(/h1,\s*h2,\s*h3\s*\{\s*text-wrap:\s*balance/);
    expect(css).toMatch(/\.lead,\s*\.hint\s*\{\s*text-wrap:\s*pretty/);
  });
  it('gives rows, chips and tabs press feedback', () => {
    for (const sel of ['button.rowi:active', '.chip:active', '.chip-btn:active', '.nav button:active', 'button.lrow:active']) expect(css, sel).toContain(sel);
  });
  it('eases a pop-up in and keeps its scrolling inside it', () => {
    expect(css).toMatch(/@starting-style\s*\{\s*\.modal\.open\s*\{\s*opacity:\s*0/);
    expect(css).toMatch(/@starting-style\s*\{\s*\.modal\.open \.sheet\s*\{\s*transform:\s*translateY/);
    expect(rule('.sheet')).toMatch(/overscroll-behavior:\s*contain/);
    expect(css).toMatch(/\.modal \{[^}]*overscroll-behavior:\s*contain/);
  });
  it('keeps what only a background showed visible in Windows High Contrast', () => {
    const block = css.slice(css.indexOf('@media (forced-colors: active)'));
    for (const part of ['.seg.thumb::before', '.bar', '.bar i', '.chip', '.badge', '.switch input', '.switch input:checked']) expect(block, part).toContain(part);
  });
  it('draws every on / off setting as a switch, and only those', () => {
    const switches = settings.match(/<label class="check switch">/g) || [];
    expect(switches.length).toBe(2); // the push events, auto-approve of a rule (the e-mail and calendar options are gone)
    expect(settings).not.toMatch(/<label class="check"><input type="checkbox" name="(weekly|monthly|payday|bill|close)_email"/);
  });
  it('has no colour literal outside the token blocks (a colour is a token, so a theme change reaches it)', () => {
    const outsideTokens = css
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/:root[^{]*\{[^}]*\}/g, '') // the token blocks: light, and both copies of dark (one sits inside a media query)
      .replace(/url\("[^"]*"\)/g, '');
    const literals = [...outsideTokens.matchAll(/#[0-9a-fA-F]{3,8}\b|rgba?\(/g)].map((m) => outsideTokens.slice(Math.max(0, m.index - 40), m.index + 24).replace(/\s+/g, ' '));
    expect(literals).toEqual([]);
  });
  it('keeps the page, the tab bar, the top bar and the round button clear of the phone\'s side cut-outs (landscape)', () => {
    for (const rule of ['#view { padding-left: max(16px, env(safe-area-inset-left))', '.nav { padding-left: max(4px, env(safe-area-inset-left))', '.appbar { padding-left: max(16px, env(safe-area-inset-left))', '.fab { right: max(16px, env(safe-area-inset-right))']) expect(css).toContain(rule);
  });
  it('lets the names of a switch wrap inside their cell (very large text must not push a cell out of the screen)', () => {
    expect(css).toContain('.seg { grid-auto-columns: minmax(0, 1fr); }');
    expect(css).toContain('.seg button { min-width: 0; overflow-wrap: anywhere; }');
    expect(css).toContain('.seg.wrap { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }');
  });
  it('gives the amount of an account tile its own full-width row, and lets it shrink in a narrow tile (a balance of nine digits must not touch the tile edge)', () => {
    expect(css).toContain('.acct .cat-ic { grid-row: 1; }');
    expect(css).toContain('.acct b { grid-column: 1 / -1; font-size: 16px; font-size: clamp(12px, 12.5cqw, 16px); }');
    expect(css).toContain('.acct { container-type: inline-size; }');
  });
  it('lets a long number in a month tile shrink to fit (the usual numbers keep their size)', () => {
    expect(css).toContain('.tile { container-type: inline-size; }');
    expect(css).toContain('.tile b.long { font-size: clamp(12px, 12.5cqw, 18px); }');
  });
  it('hides the skip link until the keyboard reaches it', () => {
    expect(css).toContain('transform: translateY(-300%)');
    expect(css).toContain('.skip:focus-visible { transform: none; }');
  });
  it('keeps the switch big enough to touch and the off track dark enough to see', () => {
    const track = rule('.switch input');
    expect(track).toMatch(/width:\s*48px/);
    expect(track).toMatch(/background:\s*var\(--muted\)/);
    expect(rule('.check')).toMatch(/min-height:\s*44px/);
  });
});
