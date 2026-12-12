// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { clear, h, markup, setChildren } from '../../../src/ui/dom';

describe('h()', () => {
  it('builds elements with class, testid, attributes and children', () => {
    const el = h('div', { class: ['a', false, 'b'], testid: 'x', 'aria-label': 'שלום', hidden: true }, 'טקסט', 5, null, [h('span', null, 'ב')]);
    expect(el.className).toBe('a b');
    expect(el.getAttribute('data-testid')).toBe('x');
    expect(el.getAttribute('aria-label')).toBe('שלום');
    expect(el.hasAttribute('hidden')).toBe(true);
    expect(el.textContent).toBe('טקסט5ב');
  });

  it('wires on* handlers and skips falsy attributes', () => {
    const fn = vi.fn();
    const el = h('button', { onclick: fn, disabled: false, title: undefined, 'data-x': 0 });
    el.click();
    expect(fn).toHaveBeenCalledTimes(1);
    expect(el.hasAttribute('disabled')).toBe(false);
    expect(el.hasAttribute('title')).toBe(false);
    expect(el.getAttribute('data-x')).toBe('0');
  });

  it('applies style objects and custom properties', () => {
    const el = h('i', { style: { width: '10px', '--n': 4 } });
    expect(el.style.width).toBe('10px');
    expect(el.style.getPropertyValue('--n')).toBe('4');
  });

  it('clear/setChildren/markup', () => {
    const el = h('div', null, 'a', 'b');
    setChildren(el, h('p', null, 'x'));
    expect(el.children).toHaveLength(1);
    clear(el);
    expect(el.childNodes).toHaveLength(0);
    expect(markup('<svg></svg>', 'z').className).toBe('ico z');
  });
});
