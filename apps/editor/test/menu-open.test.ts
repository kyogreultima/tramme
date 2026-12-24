// @vitest-environment happy-dom
// Where a menu opens: under its button when the keyboard pressed it (no pointer there), at the
// pointer for a real click; Escape gives the focus back to the button.
import { describe, expect, it } from 'vitest';

const { closeMenu, menuState, openMenu } = await import('../src/ui/controls.tsx');

const button = () => {
  const b = document.createElement('button');
  document.body.append(b);
  b.getBoundingClientRect = () => ({ left: 120, top: 40, right: 200, bottom: 72, width: 80, height: 32, x: 120, y: 40, toJSON() {} }) as DOMRect;
  return b;
};
const items = [{ label: 'One', onClick: () => {} }];

describe('a menu opened', () => {
  it('from the keyboard opens under its button', () => {
    const b = button();
    openMenu({ clientX: 0, clientY: 0, currentTarget: b } as unknown as MouseEvent, items);
    expect(menuState.peek()).toMatchObject({ x: 120, y: 76 });
  });

  it('with the pointer opens where it was pressed', () => {
    const b = button();
    openMenu({ clientX: 333, clientY: 222, currentTarget: b } as unknown as MouseEvent, items);
    expect(menuState.peek()).toMatchObject({ x: 333, y: 222 });
  });

  it('closed with Escape gives the focus back to its button', () => {
    const b = button(), other = button();
    openMenu({ clientX: 0, clientY: 0, currentTarget: b } as unknown as MouseEvent, items);
    other.focus();
    closeMenu(true);
    expect(menuState.peek()).toBeNull();
    expect(document.activeElement).toBe(b);
  });
});
