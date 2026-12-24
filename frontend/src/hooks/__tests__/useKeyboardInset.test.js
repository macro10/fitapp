import { act, renderHook } from '@testing-library/react';
import { useKeyboardInset } from '../useKeyboardInset';

const original = Object.getOwnPropertyDescriptor(window, 'visualViewport');
afterEach(() => {
  if (original) Object.defineProperty(window, 'visualViewport', original);
  else delete window.visualViewport;
});

const fakeViewport = (height, offsetTop = 0) => {
  const listeners = {};
  const viewport = {
    height,
    offsetTop,
    addEventListener: (type, fn) => { listeners[type] = fn; },
    removeEventListener: (type) => { delete listeners[type]; },
  };
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
  return { viewport, listeners };
};

test('0 without a visual viewport, or while the hook is off', () => {
  delete window.visualViewport;
  expect(renderHook(() => useKeyboardInset(true)).result.current).toEqual({ inset: 0, height: null });
  fakeViewport(window.innerHeight - 300);
  expect(renderHook(() => useKeyboardInset(false)).result.current).toEqual({ inset: 0, height: null });
});

test('the part of the window the keyboard covers, followed as it opens and closes', () => {
  const { viewport, listeners } = fakeViewport(window.innerHeight);
  const { result, unmount } = renderHook(() => useKeyboardInset(true));
  expect(result.current).toEqual({ inset: 0, height: window.innerHeight });
  act(() => { viewport.height = window.innerHeight - 300; listeners.resize(); });
  expect(result.current).toEqual({ inset: 300, height: window.innerHeight - 300 });
  // the page panned under the keyboard (iOS): less of the bottom is covered
  act(() => { viewport.offsetTop = 100; listeners.scroll(); });
  expect(result.current.inset).toBe(200);
  act(() => { viewport.height = window.innerHeight; viewport.offsetTop = 0; listeners.resize(); });
  expect(result.current.inset).toBe(0);
  unmount();
  expect(listeners).toEqual({});
});
