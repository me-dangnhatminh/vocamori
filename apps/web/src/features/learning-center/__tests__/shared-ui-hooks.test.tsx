import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { useControllableState, useEscapeKey, useOutsideClick, useTheme } from '@vocamori/ui';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.systemTheme;
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe('shared UI hooks', () => {
  it('updates uncontrolled state and reports functional updates', () => {
    const onChange = vi.fn();
    const { result } = renderHook(() => useControllableState({ defaultValue: 1, onChange }));
    act(() => result.current[1]((previous) => previous + 2));
    expect(result.current[0]).toBe(3);
    expect(onChange).toHaveBeenCalledWith(3);
  });

  it('keeps controlled state with its owner while emitting changes', () => {
    const onChange = vi.fn();
    const { result, rerender } = renderHook(({ value }) => useControllableState({ value, defaultValue: 0, onChange }), {
      initialProps: { value: 2 },
    });
    act(() => result.current[1](5));
    expect(result.current[0]).toBe(2);
    expect(onChange).toHaveBeenCalledWith(5);
    rerender({ value: 5 });
    expect(result.current[0]).toBe(5);
  });

  it('handles Escape only while enabled and removes the listener on unmount', () => {
    const onEscape = vi.fn();
    const { rerender, unmount } = renderHook(({ enabled }) => useEscapeKey(enabled, onEscape), {
      initialProps: { enabled: true },
    });
    fireEvent.keyDown(window, { key: 'Enter' });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onEscape).toHaveBeenCalledOnce();
    rerender({ enabled: false });
    fireEvent.keyDown(window, { key: 'Escape' });
    unmount();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onEscape).toHaveBeenCalledOnce();
  });

  it('fires only for pointer events outside the protected elements', () => {
    const onOutside = vi.fn();
    function Example() {
      const inside = useRef<HTMLDivElement>(null);
      useOutsideClick(true, [inside], onOutside);
      return (
        <>
          <div ref={inside}>
            <button>Inside</button>
          </div>
          <button>Outside</button>
        </>
      );
    }
    const view = render(<Example />);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Inside' }));
    expect(onOutside).not.toHaveBeenCalled();
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Outside' }));
    expect(onOutside).toHaveBeenCalledOnce();
    view.unmount();
    fireEvent.pointerDown(document.body);
    expect(onOutside).toHaveBeenCalledOnce();
  });

  it('follows system color changes until the learner chooses a theme', () => {
    const scheme = Object.assign(new EventTarget(), { matches: false });
    vi.stubGlobal('matchMedia', () => scheme);
    const root = document.documentElement;
    root.dataset.theme = 'light';
    root.dataset.systemTheme = '';
    const { result } = renderHook(() => useTheme());
    const change = (matches: boolean) =>
      act(() => {
        scheme.matches = matches;
        scheme.dispatchEvent(new Event('change'));
      });
    change(true);
    expect(result.current.theme).toBe('dark');
    expect(root.dataset.theme).toBe('dark');
    expect(window.localStorage.getItem('lingora-theme')).toBeNull();
    act(() => result.current.setTheme('dark'));
    change(false);
    expect(result.current.theme).toBe('dark');
    act(() => result.current.setTheme('system'));
    expect(result.current.theme).toBe('light');
    change(true);
    expect(result.current.theme).toBe('dark');
  });

  it('hydrates a saved theme and shares persisted changes between controls', () => {
    window.localStorage.setItem('lingora-theme', 'dark');
    const { result } = renderHook(() => useTheme());
    const { result: other } = renderHook(() => useTheme());
    expect(result.current.theme).toBe('dark');
    expect(other.current.theme).toBe('dark');
    act(() => result.current.toggleTheme());
    expect(result.current.theme).toBe('light');
    expect(other.current.theme).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(window.localStorage.getItem('lingora-theme')).toBe('light');
  });
});
