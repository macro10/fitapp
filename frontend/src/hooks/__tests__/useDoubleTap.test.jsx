import { act, fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { useDoubleTap } from '../useDoubleTap';

const onDoubleTap = jest.fn();
function Page(props) {
  return <Link to="/open" onClick={useDoubleTap({ onDoubleTap, ...props })}>post</Link>;
}
const show = (props) => render(
  <MemoryRouter><Routes><Route path="/" element={<Page {...props} />} /><Route path="/open" element={<p>opened</p>} /></Routes></MemoryRouter>
);
const tap = (x = 0, init) => fireEvent.click(screen.getByText('post'), { detail: 1, clientX: x, clientY: 0, ...init });
const wait = (ms) => act(() => { jest.advanceTimersByTime(ms); });
const opened = () => !!screen.queryByText('opened');

beforeEach(() => { jest.useFakeTimers(); onDoubleTap.mockReset(); });
afterEach(() => jest.useRealTimers());

test('a single tap opens after 300 ms', () => {
  show();
  tap();
  wait(299);
  expect(opened()).toBe(false);
  wait(1);
  expect(opened()).toBe(true);
  expect(onDoubleTap).not.toHaveBeenCalled();
});

test('two taps within 300 ms and 30 px: a double tap, nothing opens, also with more taps after it', () => {
  show();
  tap(0);
  wait(299);
  tap(30);
  expect(onDoubleTap).toHaveBeenCalledTimes(1);
  wait(200);
  tap(30);
  wait(200);
  tap(30);
  wait(2000);
  expect(onDoubleTap).toHaveBeenCalledTimes(1);
  expect(opened()).toBe(false);
  tap();
  tap();
  expect(onDoubleTap).toHaveBeenCalledTimes(2); // ready again
});

test('two taps further apart are no double tap', () => {
  show();
  tap(0);
  tap(31);
  expect(onDoubleTap).not.toHaveBeenCalled();
  wait(300);
  expect(opened()).toBe(true);
});

test('a scroll after a tap is no second tap', () => {
  show();
  tap();
  ['pointerdown', 'pointermove', 'pointercancel'].forEach((type) => fireEvent(screen.getByText('post'), new MouseEvent(type, { bubbles: true })));
  expect(onDoubleTap).not.toHaveBeenCalled();
});

test.each([
  ['keyboard or screen reader', {}, { detail: 0 }],
  ['outside the area', { isInside: () => false }, {}],
  ['turned off', { enabled: false }, {}],
])('opens at once: %s', (_, props, init) => {
  show(props);
  tap(0, init);
  expect(opened()).toBe(true);
});

test.each([[{ ctrlKey: true }], [{ metaKey: true }], [{ shiftKey: true }], [{ altKey: true }], [{ button: 1 }]])('%p is left to the browser', (init) => {
  show();
  const stop = (event) => { stop.prevented = event.defaultPrevented; event.preventDefault(); }; // jsdom can't navigate
  window.addEventListener('click', stop);
  tap(0, init);
  window.removeEventListener('click', stop);
  expect(stop.prevented).toBe(false);
  wait(1000);
  expect(opened()).toBe(false);
});

test('leaving the page meanwhile cancels', () => {
  const click = jest.spyOn(HTMLElement.prototype, 'click');
  const view = show();
  tap();
  view.unmount();
  wait(1000);
  expect(click).not.toHaveBeenCalled();
  click.mockRestore();
});

test.each(['pointerdown', 'click'])('a %s anywhere else within the 300 ms cancels the open', (type) => {
  show();
  tap();
  wait(299);
  fireEvent(document.body, new MouseEvent(type, { bubbles: true }));
  wait(2000);
  expect(opened()).toBe(false);
  tap();
  wait(300);
  expect(opened()).toBe(true); // ready again
});

test('without onDoubleTap: a second tap starts the wait again, and it opens once', () => {
  show({ onDoubleTap: undefined });
  tap();
  wait(250);
  tap();
  wait(299);
  expect(opened()).toBe(false);
  wait(1);
  expect(opened()).toBe(true);
});

test('a second press that began within the wait is not overtaken by the open', () => {
  show();
  tap();
  wait(280);
  fireEvent(screen.getByText('post'), new MouseEvent('pointerdown', { bubbles: true }));
  wait(60);
  expect(opened()).toBe(false);
  tap();
  expect(onDoubleTap).toHaveBeenCalledTimes(1);
});
