import { render, screen, within } from '@testing-library/react';
import { fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { NavigationProvider, useNav, useSheetState } from '../../../contexts/NavigationContext';
import { StatDetailSheet } from '../stat-detail-sheet';

const userEvent = { click: async (el) => fireEvent.click(el) };

const full = {
  title: 'This week',
  value: '3',
  unit: 'workouts',
  meaning: 'Workouts logged since Monday.',
  trend: { data: [{ x: '2026-12-07', value: 100 }, { x: '2026-12-14', value: 200 }], label: 'Volume', unit: 'lb', formatValue: (v) => `${v} lb`, zero: true },
  items: [{ id: 1, date: '2026-12-21', detail: 'Chest Workout', value: '5,000 lb', to: '/workouts/1' }],
  itemsLabel: 'Workouts',
  comparison: 'Last week: 2 workouts',
  action: { label: 'Edit goal', to: '/goals/4' },
};

function Opener(props) {
  const [open, setOpen] = useSheetState('stat:test');
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Open stat</button>
      <StatDetailSheet open={open} onOpenChange={setOpen} {...props} />
    </>
  );
}

function Back({ name }) {
  const { back } = useNav();
  return <><p>{name}</p><button type="button" onClick={back}>Back</button></>;
}

const renderSheet = (props = full) => render(
  <MemoryRouter initialEntries={['/progress']}><NavigationProvider seed={false}>
    <Routes>
      <Route path="/progress" element={<Opener {...props} />} />
      <Route path="/workouts/:id" element={<Back name="workout page" />} />
      <Route path="/goals/:id" element={<Back name="goal form" />} />
    </Routes>
  </NavigationProvider></MemoryRouter>,
);

const sections = () => [...document.querySelectorAll('[data-section]')].map((el) => el.dataset.section);

test('shows the sections in a fixed order', async () => {
  renderSheet();
  await userEvent.click(screen.getByRole('button', { name: 'Open stat' }));
  const sheet = await screen.findByRole('dialog', { name: 'This week' });
  expect(sections()).toEqual(['value', 'meaning', 'trend', 'items', 'comparison', 'action']);
  expect(within(sheet).getByText('3')).toBeInTheDocument();
  expect(within(sheet).getByText('workouts')).toBeInTheDocument();
  expect(within(sheet).getByText('Workouts logged since Monday.')).toBeInTheDocument();
  expect(within(sheet).getByText('Last week: 2 workouts')).toBeInTheDocument();
});

test('leaves out empty sections', async () => {
  renderSheet({ title: 'Average', value: '2.5', unit: 'days a week', meaning: 'Full weeks only.', items: [], trend: { ...full.trend, data: [] } });
  await userEvent.click(screen.getByRole('button', { name: 'Open stat' }));
  await screen.findByRole('dialog', { name: 'Average' });
  expect(sections()).toEqual(['value', 'meaning']);
});

test('a row links to its page and the sheet reopens on the way back', async () => {
  renderSheet();
  await userEvent.click(screen.getByRole('button', { name: 'Open stat' }));
  const sheet = await screen.findByRole('dialog', { name: 'This week' });
  await userEvent.click(within(sheet).getByRole('link', { name: /Chest Workout/ }));
  expect(await screen.findByText('workout page')).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(await screen.findByRole('dialog', { name: 'This week' })).toBeInTheDocument();
});

test('the action links to its page', async () => {
  renderSheet();
  await userEvent.click(screen.getByRole('button', { name: 'Open stat' }));
  const sheet = await screen.findByRole('dialog', { name: 'This week' });
  await userEvent.click(within(sheet).getByRole('link', { name: 'Edit goal' }));
  expect(await screen.findByText('goal form')).toBeInTheDocument();
});

test('an action can be a button', async () => {
  const onClick = jest.fn();
  renderSheet({ ...full, action: { label: 'Do it', onClick } });
  await userEvent.click(screen.getByRole('button', { name: 'Open stat' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Do it' }));
  expect(onClick).toHaveBeenCalled();
});

test('loading and error states for data fetched on open', async () => {
  const onRetry = jest.fn();
  const { unmount } = renderSheet({ ...full, items: undefined, loading: true });
  await userEvent.click(screen.getByRole('button', { name: 'Open stat' }));
  expect(await screen.findByRole('status')).toBeInTheDocument();
  unmount();
  renderSheet({ ...full, items: undefined, error: new Error('x'), onRetry });
  await userEvent.click(screen.getByRole('button', { name: 'Open stat' }));
  await userEvent.click(await screen.findByRole('button', { name: /Retry/ }));
  expect(onRetry).toHaveBeenCalled();
});

describe('scroll position', () => {
  // jsdom has no layout: keep scrollTop as a plain value
  const desc = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
  beforeAll(() => Object.defineProperty(HTMLElement.prototype, 'scrollTop', {
    configurable: true, get() { return this.keptTop ?? 0; }, set(v) { this.keptTop = v; },
  }));
  afterAll(() => { delete HTMLElement.prototype.scrollTop; Object.defineProperty(Element.prototype, 'scrollTop', desc); });
  const body = (sheet) => sheet.querySelector('[data-section="value"]').closest('.overflow-y-auto');

  test('the sheet reopens scrolled as it was left through a row', async () => {
    renderSheet();
    await userEvent.click(screen.getByRole('button', { name: 'Open stat' }));
    let sheet = await screen.findByRole('dialog', { name: 'This week' });
    body(sheet).scrollTop = 200;
    await userEvent.click(within(sheet).getByRole('link', { name: /Chest Workout/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Back' }));
    sheet = await screen.findByRole('dialog', { name: 'This week' });
    expect(body(sheet).scrollTop).toBe(200);
  });

  test('closed and opened again it starts at the top', async () => {
    renderSheet();
    await userEvent.click(screen.getByRole('button', { name: 'Open stat' }));
    let sheet = await screen.findByRole('dialog', { name: 'This week' });
    body(sheet).scrollTop = 200;
    await userEvent.click(within(sheet).getByRole('link', { name: /Chest Workout/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Back' }));
    sheet = await screen.findByRole('dialog', { name: 'This week' });
    await userEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    await userEvent.click(screen.getByRole('button', { name: 'Open stat' }));
    sheet = await screen.findByRole('dialog', { name: 'This week' });
    expect(body(sheet).scrollTop).toBe(0);
  });
});

describe('table (opt-in)', () => {
  const table = [{ label: '100%', value: '177 lb' }, { label: '90%', value: '159.5 lb' }, { label: '80%', value: '141.5 lb' }];

  test('renders its rows in order, between the trend and the items', async () => {
    renderSheet({ ...full, table, tableLabel: 'Percentages of Est. 1RM' });
    await userEvent.click(screen.getByRole('button', { name: 'Open stat' }));
    const sheet = await screen.findByRole('dialog', { name: 'This week' });
    expect(sections()).toEqual(['value', 'meaning', 'trend', 'table', 'items', 'comparison', 'action']);
    const list = within(sheet).getByRole('list', { name: 'Percentages of Est. 1RM' });
    expect(within(list).getAllByTestId('table-row').map((row) => row.textContent)).toEqual(['100%177 lb', '90%159.5 lb', '80%141.5 lb']);
  });

  test('nothing without rows: not passed, or empty', async () => {
    const { unmount } = renderSheet();
    await userEvent.click(screen.getByRole('button', { name: 'Open stat' }));
    await screen.findByRole('dialog', { name: 'This week' });
    expect(sections()).not.toContain('table');
    expect(screen.queryByTestId('table-row')).not.toBeInTheDocument();
    unmount();
    renderSheet({ ...full, table: [], tableLabel: 'Percentages of Est. 1RM' });
    await userEvent.click(screen.getByRole('button', { name: 'Open stat' }));
    await screen.findByRole('dialog', { name: 'This week' });
    expect(sections()).not.toContain('table');
  });
});
