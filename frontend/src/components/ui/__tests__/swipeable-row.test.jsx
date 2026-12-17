import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SwipeableRow } from '../swipeable-row';
import { drag, swipe, swipeOpen, tap, touchPhone } from '../../../test/swipe';

beforeEach(touchPhone);

const row = (name) => screen.getByRole('button', { name });
const deleteButton = (name = 'Delete A') => screen.queryByRole('button', { name });

function renderRows() {
  const handlers = {
    openA: jest.fn(), openB: jest.fn(), pressB: jest.fn(), openElsewhere: jest.fn(), pressElsewhere: jest.fn(),
    deleteA: jest.fn(), deleteB: jest.fn(),
  };
  render(
    <>
      {/* menus open on pointerdown, most other things on click */}
      <button type="button" onPointerDown={handlers.pressElsewhere} onClick={handlers.openElsewhere}>Elsewhere</button>
      <SwipeableRow onDelete={handlers.deleteA} actionLabel="Delete A">
        <button type="button" onClick={handlers.openA}>Row A</button>
      </SwipeableRow>
      <SwipeableRow onDelete={handlers.deleteB} actionLabel="Delete B">
        <button type="button" onPointerDown={handlers.pressB} onClick={handlers.openB}>Row B</button>
      </SwipeableRow>
    </>
  );
  return handlers;
}

test('a closed row offers no Delete to the keyboard or a screen reader', () => {
  renderRows();
  const buttons = screen.getAllByRole('button', { hidden: true }).map((b) => b.textContent);
  expect(buttons).toEqual(['Elsewhere', 'Row A', 'Row B']);
});

test('a half swipe rests open with a Delete that can be tapped, then the row is closed', async () => {
  const { deleteA } = renderRows();
  await swipeOpen(row('Row A'));
  expect(deleteA).not.toHaveBeenCalled();
  expect(deleteButton()).toHaveTextContent('Delete');

  tap(deleteButton());
  await waitFor(() => expect(deleteA).toHaveBeenCalledTimes(1));
  expect(deleteButton()).not.toBeInTheDocument();
});

test('a short swipe closes again', async () => {
  renderRows();
  await swipe(row('Row A'), { dx: -25 });
  expect(deleteButton()).not.toBeInTheDocument();
});

test('a full swipe shows it is about to delete, deletes on release and leaves the row closed', async () => {
  const { deleteA, openA } = renderRows();
  const armed = () => screen.getByTestId('swipe-action').getAttribute('data-armed');
  drag(row('Row A'), { dx: -150 });
  expect(armed()).toBe('false');
  fireEvent.pointerMove(row('Row A'), { clientX: 300 - 220, clientY: 100 });
  expect(armed()).toBe('true');
  expect(deleteA).not.toHaveBeenCalled();

  fireEvent.pointerUp(row('Row A'));
  fireEvent.click(row('Row A')); // a mouse sends a click after the drag
  await waitFor(() => expect(deleteA).toHaveBeenCalledTimes(1));
  expect(openA).not.toHaveBeenCalled();
  expect(deleteButton()).not.toBeInTheDocument();
});

test('going back before letting go of a full swipe does not delete', async () => {
  const { deleteA } = renderRows();
  drag(row('Row A'), { dx: -220 });
  fireEvent.pointerMove(row('Row A'), { clientX: 290, clientY: 100 });
  fireEvent.pointerUp(row('Row A'));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
  expect(deleteA).not.toHaveBeenCalled();
  expect(deleteButton()).not.toBeInTheDocument();
});

test('a gesture the browser takes over never deletes', async () => {
  const { deleteA } = renderRows();
  drag(row('Row A'), { dx: -250 });
  fireEvent.pointerCancel(row('Row A'));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
  expect(deleteA).not.toHaveBeenCalled();
  expect(deleteButton()).not.toBeInTheDocument();
});

test('a tap on an open row closes it without opening it; the next tap opens it', async () => {
  const { openA } = renderRows();
  await swipeOpen(row('Row A'));
  tap(row('Row A'));
  expect(deleteButton()).not.toBeInTheDocument();
  expect(openA).not.toHaveBeenCalled();
  tap(row('Row A'));
  expect(openA).toHaveBeenCalledTimes(1);
});

test('swiping another row closes the open one and opens the other', async () => {
  const { deleteB } = renderRows();
  await swipeOpen(row('Row A'));
  await swipeOpen(row('Row B'));
  expect(deleteButton('Delete A')).not.toBeInTheDocument();
  tap(deleteButton('Delete B'));
  await waitFor(() => expect(deleteB).toHaveBeenCalledTimes(1));
});

test.each([
  ['something else', 'Elsewhere', 'pressElsewhere', 'openElsewhere'],
  ['another row', 'Row B', 'pressB', 'openB'],
])('a tap on %s only closes the open row; the next tap works', async (_, name, press, open) => {
  const handlers = renderRows();
  await swipeOpen(row('Row A'));
  tap(row(name));
  expect(deleteButton()).not.toBeInTheDocument();
  expect(handlers[press]).not.toHaveBeenCalled();
  expect(handlers[open]).not.toHaveBeenCalled();
  tap(row(name));
  expect(handlers[press]).toHaveBeenCalledTimes(1);
  expect(handlers[open]).toHaveBeenCalledTimes(1);
});

test.each([
  ['a scroll', () => fireEvent.scroll(document)],
  ['swiping back', () => swipe(row('Row A'), { from: 150, dx: 60 })],
])('%s closes an open row', async (_, close) => {
  renderRows();
  await swipeOpen(row('Row A'));
  expect(deleteButton()).toBeInTheDocument();
  await close();
  expect(deleteButton()).not.toBeInTheDocument();
});

test.each([
  ['the right screen edge', { from: window.innerWidth - 10, dx: -250 }],
  ['the left screen edge', { from: 10, dx: -250 }],
  ['a vertical scroll', { dx: -60, dy: 200 }],
])('a gesture from %s does nothing', async (_, gesture) => {
  const { deleteA } = renderRows();
  await swipe(row('Row A'), gesture);
  expect(deleteA).not.toHaveBeenCalled();
  expect(deleteButton()).not.toBeInTheDocument();
});

test.each([
  ['a scroll', (el) => fireEvent.pointerCancel(el)],
  ['nothing, with a key pressed next', (el) => fireEvent.keyDown(el, { key: 'Enter' })],
])('a touch elsewhere that closes the row and turns into %s leaves the next click alone', async (_, next) => {
  const onClick = jest.fn();
  render(<><SwipeableRow onDelete={() => {}}><button>Row</button></SwipeableRow><button onClick={onClick}>Other</button></>);
  await swipeOpen(screen.getByText('Row'));
  const other = screen.getByText('Other');
  fireEvent.pointerDown(other, { clientX: 200, clientY: 300, button: 0 });
  next(other);
  fireEvent.click(other);
  expect(onClick).toHaveBeenCalledTimes(1);
});

test('a mouse let go outside the row ends the swipe', () => {
  render(<SwipeableRow onDelete={() => {}}><button>Row</button></SwipeableRow>);
  const row = screen.getByText('Row');
  fireEvent.pointerDown(row, { clientX: 300, clientY: 100, button: 0 });
  const move = new window.PointerEvent('pointermove', { bubbles: true, clientX: 100, clientY: 100, buttons: 0 });
  Object.defineProperty(move, 'pointerType', { value: 'mouse' });
  fireEvent(row, move);
  expect(screen.queryByTestId('swipe-action')).not.toBeInTheDocument();
});
