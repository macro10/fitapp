// The exercise screen's More sheet: step, typed weight (+ other unit) and superset behind one button.
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { NavigationProvider } from '../../../contexts/NavigationContext';
import { ExerciseScreen } from '../ExerciseScreen';
import { closeMore, moreSheet, openMore, stepRadio, stepRadios, typeWeight, weightField, weightValue } from '../../../testUtils/loggerMore';

// the How to button needs the exercise catalog: not part of this
jest.mock('../../exercises/HowTo', () => ({ HowToButton: () => null }));

const bench = { id: 1, name: 'Bench Press', muscle_group: 'chest' };
const row = { id: 3, name: 'Row', muscle_group: 'back' };
const pullUp = { id: 7, name: 'Pull-up', muscle_group: 'back', body_weight_share: 100 };
const lastSession = { reps_per_set: [5, 5], weights_per_set: [205, 205], weight_unit: 'lb', date: '2026-12-01' };

const handlers = () => ({
  onLogSet: jest.fn(), onUpdateSet: jest.fn(), onRemoveSet: jest.fn(), onRestoreSet: jest.fn(),
  onDone: jest.fn(), onBack: jest.fn(), onAddSuperset: jest.fn(), onSelectMember: jest.fn(), onFinishMember: jest.fn(),
});

const show = (props = {}) => {
  const h = handlers();
  render(
    <MemoryRouter>
      <NavigationProvider>
        <ExerciseScreen exercise={bench} sets={[]} defaultWeight="100" {...h} {...props} />
      </NavigationProvider>
    </MemoryRouter>
  );
  return h;
};

const wheelHas = (label) => within(screen.getByTestId('weight-wheel')).queryAllByText(label, { exact: true }).length > 0;

test('the screen has one More button and none of the controls it holds', () => {
  show();
  const more = screen.getByRole('button', { name: 'More' });
  expect(more.className).toMatch(/\bh-11\b/); // 44 px
  expect(screen.queryByRole('radiogroup', { name: 'Weight step' })).toBeNull();
  expect(screen.queryByRole('button', { name: /crease weight by/ })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Type weight' })).toBeNull();
  expect(screen.queryByRole('spinbutton')).toBeNull();
  expect(screen.queryByTestId('other-unit-hint')).toBeNull();
  expect(screen.queryByRole('button', { name: /superset/i })).toBeNull();
  expect(moreSheet()).toBeNull();
  expect(weightValue()).toBe('100');
});

test('More opens a sheet with the step choice, the typed weight with its other unit, and the superset action', () => {
  show();
  const sheet = openMore();
  expect(stepRadios().map((r) => r.getAttribute('aria-label') ?? r.textContent)).toEqual(['0.5', '2.5', '5']);
  expect(stepRadio('5')).toHaveAttribute('aria-checked', 'true');
  expect(weightField()).toHaveValue(100);
  expect(sheet.getByTestId('other-unit-hint')).toHaveTextContent('≈ 45.4 kg');
  expect(sheet.getByRole('button', { name: /superset/i })).toBeInTheDocument();
  closeMore();
  expect(moreSheet()).toBeNull();
});

test('a typed weight: Enter uses it (snapped, step switched to fit) and closes the sheet', () => {
  const h = show();
  typeWeight('142.4');
  expect(moreSheet()).toBeNull();
  expect(weightValue()).toBe('142.5');
  expect(wheelHas('142.5')).toBe(true);
  expect(stepRadio('2.5')).toHaveAttribute('aria-checked', 'true');
  closeMore();
  fireEvent.click(screen.getByRole('button', { name: 'Log set 1' }));
  expect(h.onLogSet).toHaveBeenCalledWith({ reps: 10, weight: 142.5 });
});

test('closing the sheet uses a weight still being typed; Escape drops it; an empty field changes nothing', () => {
  show();
  fireEvent.change(weightField(), { target: { value: '225' } });
  expect(weightValue()).toBe('100'); // not before it is confirmed
  closeMore();
  expect(weightValue()).toBe('225');

  fireEvent.change(weightField(), { target: { value: '300' } });
  fireEvent.keyDown(weightField(), { key: 'Escape' });
  closeMore();
  expect(weightValue()).toBe('225');

  typeWeight('');
  expect(weightValue()).toBe('225');
});

test('leaving the field shows the weight in the other unit before the sheet closes', () => {
  show();
  const input = weightField();
  fireEvent.change(input, { target: { value: '200' } });
  fireEvent.blur(input);
  expect(moreSheet()).not.toBeNull();
  expect(weightField()).toHaveValue(200);
  expect(screen.getByTestId('other-unit-hint')).toHaveTextContent('≈ 90.7 kg');
});

test('the step choice changes the wheel and snaps the weight onto it', () => {
  show({ defaultWeight: '102.5' });
  expect(stepRadio('2.5')).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(stepRadio('5'));
  expect(stepRadio('5')).toHaveAttribute('aria-checked', 'true');
  expect(weightField()).toHaveValue(105);
  closeMore();
  expect(weightValue()).toBe('105');
  expect(wheelHas('102.5')).toBe(false);
});

test('a typed weight then a step tap, without leaving the field: the step wins and the typed weight lands on its grid', () => {
  show(); // 100 lb, step 5
  fireEvent.change(weightField(), { target: { value: '101' } });
  fireEvent.click(stepRadio('5')); // no blur before it (iOS keeps the keyboard up)
  expect(stepRadio('5')).toHaveAttribute('aria-checked', 'true');
  expect(weightField()).toHaveValue(100);

  fireEvent.change(weightField(), { target: { value: '103' } });
  fireEvent.click(stepRadio('2.5'));
  expect(stepRadio('2.5')).toHaveAttribute('aria-checked', 'true');
  expect(weightField()).toHaveValue(102.5);
  closeMore();
  expect(weightValue()).toBe('102.5');
  expect(wheelHas('102.5')).toBe(true);
});

test('the other-unit line follows what is being typed; nothing usable typed: no line', () => {
  show();
  const hint = () => screen.getByTestId('other-unit-hint').textContent;
  fireEvent.change(weightField(), { target: { value: '7' } });
  expect(hint()).toBe('≈ 3.2 kg');
  expect(weightValue()).toBe('100'); // the wheel waits for the confirmation
  fireEvent.change(weightField(), { target: { value: '225.5' } });
  expect(hint()).toBe('≈ 102.3 kg');
  fireEvent.change(weightField(), { target: { value: '' } });
  expect(hint()).toBe('');
  fireEvent.change(weightField(), { target: { value: '60' } });
  fireEvent.keyDown(weightField(), { key: 'Escape' });
  openMore();
  expect(hint()).toBe('≈ 45.4 kg'); // dropped: back to the wheel's weight
});

test('kg: the other-unit line follows the typed weight in lb', () => {
  show({ unit: 'kg', defaultWeight: '60' });
  fireEvent.change(weightField(), { target: { value: '100' } });
  expect(screen.getByTestId('other-unit-hint')).toHaveTextContent('≈ 220.5 lb');
});

test('tapping outside the sheet uses a weight still being typed', async () => {
  jest.useFakeTimers();
  try {
    show();
    openMore();
    act(() => { jest.runOnlyPendingTimers(); }); // the sheet starts listening for outside presses
    fireEvent.change(weightField(), { target: { value: '150' } });
    fireEvent.pointerDown(document.body);
    act(() => { jest.runOnlyPendingTimers(); });
    expect(moreSheet()).toBeNull();
    expect(weightValue()).toBe('150');
  } finally {
    jest.useRealTimers();
  }
});

test('the typed field is brought fully into view when it gets the focus', () => {
  const scrollIntoView = jest.fn();
  const original = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = scrollIntoView;
  try {
    show();
    fireEvent.focus(weightField());
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
    expect(scrollIntoView.mock.instances[0]).toBe(weightField());

    // the keyboard opens after the focus (the screen gets shorter): still fully in view
    weightField().focus();
    scrollIntoView.mockClear();
    fireEvent(window, new Event('resize'));
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
    expect(scrollIntoView.mock.instances[0]).toBe(weightField());
    closeMore();
    scrollIntoView.mockClear();
    fireEvent(window, new Event('resize'));
    expect(scrollIntoView).not.toHaveBeenCalled();
  } finally {
    Element.prototype.scrollIntoView = original;
  }
});

test('More carries the small sliders icon and stays 44 px', () => {
  show();
  const more = screen.getByRole('button', { name: 'More' });
  expect(more.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
  expect(more.className).toMatch(/\bh-11\b/);
});

test('kg: its own steps, the other unit in lb', () => {
  show({ unit: 'kg', defaultWeight: '60' });
  expect(stepRadios().map((r) => r.getAttribute('aria-label') ?? r.textContent)).toEqual(['0.5', '1.25', '2.5']);
  expect(openMore().getByRole('spinbutton', { name: 'Weight (kg)' })).toHaveValue(60);
  expect(screen.getByTestId('other-unit-hint')).toHaveTextContent('≈ 132.3 lb');
});

test('Bodyweight Exercise: the field is the added weight', () => {
  show({ exercise: pullUp, defaultWeight: '0' });
  expect(openMore().getByRole('spinbutton', { name: 'Added weight (lb)' })).toHaveValue(0);
  typeWeight('25');
  expect(weightValue()).toBe('25');
});

test('the superset action closes the sheet and asks for a partner', () => {
  const h = show();
  expect(screen.queryByRole('list', { name: 'Superset' })).toBeNull();
  fireEvent.click(openMore().getByRole('button', { name: /superset/i }));
  expect(h.onAddSuperset).toHaveBeenCalledTimes(1);
  expect(moreSheet()).toBeNull();
});

describe('in a superset', () => {
  const members = [bench, row];

  test('the screen keeps a marker that is not tappable', () => {
    show({ members, activeMember: 0, finishedMembers: [false, true] });
    const marker = within(screen.getByRole('list', { name: 'Superset' }));
    expect(marker.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Bench Press', '·Row (finished)']);
    expect(marker.queryAllByRole('button')).toEqual([]);
    expect(marker.getByText('Bench Press')).toHaveAttribute('aria-current', 'step');
  });

  test('switching, finishing and adding members are in the sheet', () => {
    const h = show({ members, activeMember: 0 });
    const sheet = openMore();
    const list = within(sheet.getByRole('list', { name: 'Superset' }));
    expect(list.getAllByRole('button').map((b) => b.textContent)).toEqual(['Bench Press', 'Row']);
    fireEvent.contextMenu(list.getByRole('button', { name: 'Row' }));
    expect(h.onFinishMember).toHaveBeenCalledWith(1, { held: false });
    expect(moreSheet()).not.toBeNull();
    fireEvent.click(list.getByRole('button', { name: 'Row' }));
    expect(h.onSelectMember).toHaveBeenCalledWith(1);
    expect(moreSheet()).toBeNull();
    fireEvent.click(openMore().getByRole('button', { name: /^add/i }));
    expect(h.onAddSuperset).toHaveBeenCalledTimes(1);
  });

  test('a plain button finishes the current member: no hold needed', () => {
    const h = show({ members, activeMember: 0 });
    const button = openMore().getByRole('button', { name: 'Finish Bench Press' });
    expect(button.className).toMatch(/min-h-\[44px\]/);
    fireEvent.click(button);
    expect(h.onFinishMember).toHaveBeenCalledWith(0, { held: false });
    expect(moreSheet()).toBeNull();
  });

  test('no finish button for the last member still going', () => {
    show({ members, activeMember: 0, finishedMembers: [false, true] });
    expect(openMore().queryByRole('button', { name: /^finish/i })).toBeNull();
  });
});

describe('logged sets and the Last time card', () => {
  const sets = [{ id: 's1', reps: 5, weight: 200 }];

  test('with the card showing, rows do not repeat last time', () => {
    show({ sets, lastSession });
    expect(screen.getByRole('button', { name: /^last time/i })).toBeInTheDocument();
    expect(screen.getAllByTestId('logged-set').map((r) => r.textContent)).toEqual(['5 × 200 lb']);
    expect(screen.queryByTestId('last-set')).toBeNull();
    expect(screen.queryByText(/\(last/)).toBeNull();
  });
});

test('the sheet stays clear of the on-screen keyboard', () => {
  const listeners = {};
  const viewport = {
    height: window.innerHeight, offsetTop: 0,
    addEventListener: (type, fn) => { listeners[type] = fn; }, removeEventListener: (type) => { delete listeners[type]; },
  };
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
  try {
    show();
    openMore();
    act(() => { viewport.height = window.innerHeight - 300; listeners.resize(); });
    expect(moreSheet().style.bottom).toBe('300px');
    expect(moreSheet().style.maxHeight).toBe(`${window.innerHeight - 300}px`);
  } finally {
    delete window.visualViewport;
  }
});
