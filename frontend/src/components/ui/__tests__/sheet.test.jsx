import React from 'react';
import { act, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ConfirmSheet, Sheet, SheetContent, SheetDescription, SheetTitle } from '../sheet';

const HEIGHT = 300;
let now;

beforeEach(() => {
  now = 1000;
  jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(HEIGHT);
});
afterEach(() => jest.restoreAllMocks());

// Fires an event `ms` after the previous one.
function fireAfter(ms, name, target, init) {
  now += ms;
  const event = createEvent[name](target, init);
  Object.defineProperty(event, 'timeStamp', { value: now });
  // jsdom drops touch lists and has no PointerEvent
  if (init.touches) {
    Object.defineProperty(event, 'touches', { value: init.touches });
    Object.defineProperty(event, 'changedTouches', { value: init.touches.length ? init.touches : [{ clientX: 0, clientY: 0 }] });
  }
  if (init.pointerType) {
    ['pointerType', 'clientX', 'clientY', 'button'].forEach((key) =>
      Object.defineProperty(event, key, { value: init[key] ?? 0 }));
  }
  fireEvent(target, event);
}

const at = (x, y) => ({ touches: [{ clientX: x, clientY: y }] });

// The sheet moves with the finger from the second point on (the first one decides what the gesture is).
function touch(target, points, { ms = 200 } = {}) {
  const [[x, y], ...moves] = points;
  fireAfter(0, 'touchStart', target, at(x, y));
  moves.forEach(([mx, my]) => fireAfter(ms, 'touchMove', target, at(mx, my)));
}
const letGo = (target, ms = 200) => fireAfter(ms, 'touchEnd', target, { touches: [] });
const nextFrame = () => act(() => new Promise((resolve) => requestAnimationFrame(() => resolve())));

function Example({ onOpenChange, children }) {
  return (
    <Sheet open onOpenChange={onOpenChange}>
      <SheetContent>
        <SheetTitle>Title</SheetTitle>
        <SheetDescription>Text</SheetDescription>
        {children}
      </SheetContent>
    </Sheet>
  );
}

// `refuse` keeps the sheet open, as a sheet that is saving does
function setup({ children, refuse = false } = {}) {
  const onOpenChange = jest.fn();
  function Host() {
    const [open, setOpen] = React.useState(true);
    return (
      <Sheet open={open} onOpenChange={(next) => { onOpenChange(next); if (!refuse) setOpen(next); }}>
        <SheetContent>
          <SheetTitle>Title</SheetTitle>
          <SheetDescription>Text</SheetDescription>
          {children}
        </SheetContent>
      </Sheet>
    );
  }
  render(<Host />);
  return { onOpenChange, sheet: screen.getByRole('dialog') };
}

describe('dragging a sheet', () => {
  test('follows the finger from anywhere in the content', () => {
    const { sheet } = setup();
    touch(screen.getByText('Text'), [[50, 100], [50, 110], [50, 160]]);
    expect(sheet.style.transform).toBe('translateY(50px)');
  });

  test('springs back after a short, slow drag', () => {
    const { sheet, onOpenChange } = setup();
    const text = screen.getByText('Text');
    touch(text, [[50, 100], [50, 110], [50, 160]]);
    letGo(text);
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(sheet.style.transform).toBe('');
    expect(sheet.style.transition).toMatch(/transform/);
  });

  test('closes past a third of its height, from where the finger let go', () => {
    let closedAt;
    const onOpenChange = jest.fn(() => { closedAt = screen.getByRole('dialog').style.transform; });
    render(<Example onOpenChange={onOpenChange} />);
    const text = screen.getByText('Text');
    touch(text, [[50, 100], [50, 110], [50, 230]]);
    letGo(text);
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(closedAt).toBe('translateY(120px)');
  });

  test('a flick closes, however short', () => {
    const { onOpenChange } = setup();
    const text = screen.getByText('Text');
    touch(text, [[50, 100], [50, 110], [50, 150]], { ms: 16 });
    letGo(text, 10);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  test('a pause before letting go is not a flick', () => {
    const { onOpenChange } = setup();
    const target = screen.getByText('Text');
    touch(target, [[50, 10], [50, 20], [50, 70]], { ms: 20 });
    letGo(target, 150);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  test('keeps following when the element under the finger is replaced, as when content loads', () => {
    const { sheet, onOpenChange } = setup({ children: <div data-testid="skeleton" /> });
    const target = screen.getByTestId('skeleton');
    touch(target, [[50, 10], [50, 20], [50, 60]]);
    target.remove();
    fireAfter(200, 'touchMove', target, at(50, 80));
    expect(sheet.style.transform).toBe('translateY(60px)');
    letGo(target);
    expect(sheet.style.transform).toBe('');
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  test('a flick back up keeps it open', () => {
    const { onOpenChange } = setup();
    const text = screen.getByText('Text');
    touch(text, [[50, 100], [50, 110], [50, 300]]);
    fireAfter(16, 'touchMove', text, at(50, 250));
    letGo(text, 10);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  test('springs back when the sheet refuses to close', async () => {
    const { sheet, onOpenChange } = setup({ refuse: true });
    const text = screen.getByText('Text');
    touch(text, [[50, 100], [50, 110], [50, 260]]);
    letGo(text);
    await nextFrame();
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(sheet.style.transform).toBe('');
  });

  test('a cancelled touch or a second finger springs back', () => {
    const { sheet, onOpenChange } = setup();
    const text = screen.getByText('Text');
    touch(text, [[50, 100], [50, 110], [50, 260]]);
    fireAfter(10, 'touchCancel', text, { touches: [] });
    expect(sheet.style.transform).toBe('');
    touch(text, [[50, 100], [50, 110], [50, 260]]);
    fireAfter(10, 'touchStart', text, { touches: [{ clientX: 0, clientY: 0 }, { clientX: 9, clientY: 9 }] });
    letGo(text);
    expect(sheet.style.transform).toBe('');
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  test.each([
    ['upwards', [50, 80]],
    ['sideways', [90, 110]],
  ])('leaves a move that starts %s to the browser', (_, second) => {
    const { sheet } = setup();
    touch(screen.getByText('Text'), [[50, 100], second, [50, 300]]);
    expect(sheet.style.transform).toBe('');
  });

  test('scrolls instead while the content is not at its top', () => {
    const { sheet } = setup({ children: <div data-testid="list"><p>Row</p></div> });
    screen.getByTestId('list').scrollTop = 40;
    touch(screen.getByText('Row'), [[50, 100], [50, 120], [50, 300]]);
    expect(sheet.style.transform).toBe('');
  });

  test.each([
    ['a range input', <input type="range" data-testid="control" />],
    ['a slider', <div role="slider" aria-valuenow={1} data-testid="control" />],
    ['a wheel', <div data-rwp-wrapper=""><i data-testid="control" /></div>],
  ])('leaves %s alone', (_, children) => {
    const { sheet } = setup({ children });
    touch(screen.getByTestId('control'), [[50, 100], [50, 120], [50, 300]]);
    expect(sheet.style.transform).toBe('');
  });

  test('leaves the focused field alone', () => {
    const { sheet } = setup({ children: <input aria-label="Name" /> });
    const field = screen.getByLabelText('Name');
    touch(field, [[50, 100], [50, 120]]);
    expect(sheet.style.transform).toBe('translateY(0px)'); // not focused: drags
    fireAfter(10, 'touchCancel', field, { touches: [] });
    field.focus();
    touch(field, [[50, 100], [50, 120], [50, 300]]);
    expect(sheet.style.transform).toBe('');
  });

  test('the mouse drags the handle only', () => {
    const { sheet, onOpenChange } = setup();
    const mouse = (y) => ({ pointerType: 'mouse', clientY: y });
    const text = screen.getByText('Text');
    fireAfter(0, 'pointerDown', text, mouse(100));
    fireAfter(200, 'pointerMove', text, mouse(250));
    expect(sheet.style.transform).toBe('');
    const handle = screen.getByTestId('sheet-handle');
    fireAfter(0, 'pointerDown', handle, mouse(100));
    fireAfter(200, 'pointerMove', handle, mouse(250));
    expect(sheet.style.transform).toBe('translateY(150px)');
    fireAfter(200, 'pointerUp', handle, mouse(250));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  test('Reduce Motion: follows the finger, returns without a slide', () => {
    jest.spyOn(window, 'matchMedia').mockReturnValue({ matches: true });
    const { sheet } = setup();
    const text = screen.getByText('Text');
    touch(text, [[50, 100], [50, 110], [50, 160]]);
    expect(sheet.style.transform).toBe('translateY(50px)');
    letGo(text);
    expect(sheet.style.transform).toBe('');
    expect(sheet.style.transition).toBe('none');
  });
});

test('dragging a confirmation down cancels it', () => {
  const onOpenChange = jest.fn();
  const onConfirm = jest.fn();
  render(
    <ConfirmSheet open onOpenChange={onOpenChange} title="Delete it?" description="Gone for good." confirmLabel="Delete" onConfirm={onConfirm} />
  );
  const text = screen.getByText('Gone for good.');
  touch(text, [[50, 100], [50, 110], [50, 260]]);
  letGo(text);
  expect(onOpenChange).toHaveBeenCalledWith(false);
  expect(onConfirm).not.toHaveBeenCalled();
});

describe('standard layout', () => {
  function Layout({ subtitle }) {
    const [open, setOpen] = React.useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>Open</button>
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent title="Weekly goal" subtitle={subtitle} footer={<button type="button">Save</button>}>
            <p>Pick a number</p>
          </SheetContent>
        </Sheet>
      </>
    );
  }
  const open = (props) => {
    render(<Layout {...props} />);
    const opener = screen.getByRole('button', { name: 'Open' });
    opener.focus();
    fireEvent.click(opener);
    return screen.getByRole('dialog', { name: 'Weekly goal' });
  };

  test('a long header scrolls by itself so it never pushes the content and pinned action off a short screen', () => {
    const sheet = open({ subtitle: 'Pick something you can keep.' });
    const header = sheet.querySelector('h2').parentElement;
    expect(header).toHaveClass('max-h-[35dvh]', 'overflow-y-auto', 'shrink-0');
  });

  test('title, subtitle, close, content, and the main action in the pinned footer', () => {
    const sheet = open({ subtitle: 'Pick something you can keep.' });
    expect(sheet).toHaveAccessibleDescription('Pick something you can keep.');
    expect(within(sheet).getByRole('heading', { name: 'Weekly goal' })).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: 'Close' })).toBeInTheDocument();
    expect(within(sheet).getByText('Pick a number')).toBeInTheDocument();
    expect(within(within(sheet).getByTestId('sheet-footer')).getByRole('button', { name: 'Save' })).toBeInTheDocument();
  });

  test('the subtitle is optional', () => {
    const sheet = open({});
    expect(sheet).not.toHaveAttribute('aria-describedby');
  });

  test('Close gives the focus back to what opened it', async () => {
    const sheet = open({});
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus();
  });
});

test('closing a confirmation leaves the page usable: no pointer-events lock, nothing aria-hidden', () => {
  const { rerender } = render(<><main>page</main><ConfirmSheet open onOpenChange={() => {}} title="Delete?" confirmLabel="Delete" onConfirm={() => {}} /></>);
  expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  act(() => rerender(<><main>page</main><ConfirmSheet open={false} onOpenChange={() => {}} title="Delete?" confirmLabel="Delete" onConfirm={() => {}} /></>));
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(document.body.style.pointerEvents).toBe('');
  expect(document.querySelectorAll('[aria-hidden="true"]')).toHaveLength(0);
});

test('leaving the screen with a confirmation open leaves the next screen usable: no pointer-events lock, nothing aria-hidden, no scroll lock', () => {
  const Screen = ({ withSheet }) => (
    <><main>page</main>{withSheet && <ConfirmSheet open onOpenChange={() => {}} title="Delete?" confirmLabel="Delete" onConfirm={() => {}} />}</>
  );
  const { rerender } = render(<Screen withSheet />);
  expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  act(() => rerender(<Screen withSheet={false} />)); // carried close: the screen goes away with the sheet still open
  expect(screen.queryByRole('alertdialog')).toBeNull();
  expect(document.body.style.pointerEvents).toBe('');
  expect(document.body.style.overflow).toBe('');
  expect(document.body).not.toHaveAttribute('data-scroll-locked');
  expect(document.querySelectorAll('[aria-hidden="true"]')).toHaveLength(0);
});
