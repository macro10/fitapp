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

  test('two columns at most, one when the text is enlarged: a column is at least 6rem and at least 40% of the sheet', () => {
    renderSheet({ ...full, table, tableLabel: 'Percentages of Est. 1RM' });
    fireEvent.click(screen.getByRole('button', { name: 'Open stat' }));
    const list = screen.getByRole('list', { name: 'Percentages of Est. 1RM' });
    expect(list).toHaveClass('grid', 'grid-cols-[repeat(auto-fit,minmax(max(6rem,40%),1fr))]');
    expect(list.className).not.toMatch(/grid-cols-\d/);
  });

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

// card-text 04: a second list under its own heading (PR history), rows as Link Rows
describe('more + linkRows', () => {
  const more = [
    { id: 'a', date: '2026-11-28', detail: 'Est. 1RM · prev 240 lb', value: '247 lb', to: '/workouts/30' },
    { id: 'b', date: '2026-11-20', detail: 'Heaviest · prev 175 lb', value: '185 lb', to: '/workouts/20' },
  ];
  const openWith = (props) => {
    render(<MemoryRouter><NavigationProvider><Opener {...props} /></NavigationProvider></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Open stat' }));
    return screen.findByRole('dialog');
  };

  test('more: heading + rows after the items, each a Link Row with a chevron', async () => {
    const sheet = await openWith({ ...full, more, moreLabel: 'PR history', linkRows: true });
    const section = sheet.querySelector('[data-section="more"]');
    expect(within(section).getByRole('heading', { name: 'PR history' })).toBeInTheDocument();
    const rows = within(section).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[1]).toHaveTextContent('Heaviest · prev 175 lb');
    expect(within(rows[1]).getByRole('link')).toHaveAttribute('href', '/workouts/20');
    for (const row of rows) expect(row.querySelector('[data-chevron]')).toBeInTheDocument();
    expect(sheet.querySelector('[data-section="items"] [data-chevron]')).toBeInTheDocument();
    expect(sheet.querySelector('[data-section="items"]').compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test('the heading names the section and its list once; a row detail can carry fuller words for screen readers', async () => {
    const sheet = await openWith({ ...full, more: [{ ...more[1], detailLabel: 'Heaviest · previous best 175 lb' }], moreLabel: 'PR history', linkRows: true });
    const section = sheet.querySelector('[data-section="more"]');
    const heading = within(section).getByRole('heading', { name: 'PR history' });
    expect(section).toHaveAttribute('aria-labelledby', heading.id);
    expect(section).not.toHaveAttribute('aria-label');
    const list = within(section).getByRole('list', { name: 'PR history' });
    expect(list).toHaveAttribute('aria-labelledby', heading.id);
    expect(list).not.toHaveAttribute('aria-label');
    expect(within(section).getByText('Heaviest · prev 175 lb')).toHaveAttribute('aria-hidden', 'true');
    expect(within(section).getByText('Heaviest · previous best 175 lb')).toHaveClass('sr-only');
  });

  test('a list named like the sheet itself is not wrapped in a section of the same name', async () => {
    const sheet = await openWith({ title: 'PR history', value: '2', items: more, itemsLabel: 'PR history', linkRows: true });
    expect(sheet.querySelector('[data-section="items"]')).not.toHaveAttribute('aria-label');
    expect(within(sheet).getByRole('list', { name: 'PR history' })).toBeInTheDocument();
  });

  test('no more: no second section', async () => {
    const sheet = await openWith(full);
    expect(sheet.querySelector('[data-section="more"]')).not.toBeInTheDocument();
    expect(within(sheet).queryByRole('heading', { name: 'More' })).not.toBeInTheDocument();
  });
});

// calmer-screens 04: opt-in parts of the Est. 1RM sheet; a sheet that passes none of them is as before
describe('calmer parts (calmer-screens 04)', () => {
  const table = [
    { label: '100%', value: '177.3' }, { label: '95%', value: '168.5', extra: true }, { label: '90%', value: '159.5' },
  ];
  const calm = {
    title: 'Est. 1RM', name: 'e1rm', value: '177.3 lb', aside: 'All-time 180 lb', info: true,
    meaning: 'The heaviest single rep your best set implies.',
    table, tableLabel: 'Percentages of Est. 1RM, in lb', tableColumns: 1, tableMore: { label: 'Show every 5%', less: 'Show less' },
  };
  const open = async (props) => {
    renderSheet(props);
    await userEvent.click(screen.getByRole('button', { name: 'Open stat' }));
    return screen.findByRole('dialog');
  };

  test('aside sits beside the value', async () => {
    const sheet = await open(calm);
    expect(sheet.querySelector('[data-section="value"]')).toHaveTextContent('177.3 lbAll-time 180 lb');
  });

  test('info: the meaning is hidden until "What this number means" is pressed, then shown in place', async () => {
    const sheet = await open(calm);
    expect(within(sheet).queryByText(calm.meaning)).not.toBeInTheDocument();
    const info = within(sheet).getByRole('button', { name: 'What this number means' });
    expect(info).toHaveAttribute('aria-expanded', 'false');
    expect(info.className).toMatch(/h-11/);
    expect(info.className).toMatch(/w-11/);
    info.focus();
    await userEvent.click(info);
    expect(within(sheet).getByText(calm.meaning)).toBeInTheDocument();
    expect(info).toHaveAttribute('aria-expanded', 'true');
    expect(info).toHaveAttribute('aria-controls', sheet.querySelector('[data-section="meaning"]').id);
    expect(document.activeElement).toBe(info);
    await userEvent.click(info);
    expect(within(sheet).queryByText(calm.meaning)).not.toBeInTheDocument();
  });

  test('without info the meaning shows and there is no info button', async () => {
    const sheet = await open(full);
    expect(within(sheet).getByText(full.meaning)).toBeInTheDocument();
    expect(within(sheet).queryByRole('button', { name: 'What this number means' })).not.toBeInTheDocument();
  });

  test('tableMore: extra rows are one tap away, in place; the control keeps focus and becomes "Show less"', async () => {
    const sheet = await open(calm);
    const labels = () => within(sheet).getAllByTestId('table-row').map((r) => r.textContent);
    expect(labels()).toEqual(['100%177.3', '90%159.5']);
    const more = within(sheet).getByRole('button', { name: 'Show every 5%' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    more.focus();
    await userEvent.click(more);
    expect(labels()).toEqual(['100%177.3', '95%168.5', '90%159.5']);
    expect(more).toHaveTextContent('Show less');
    expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(document.activeElement).toBe(more);
    await userEvent.click(more);
    expect(labels()).toEqual(['100%177.3', '90%159.5']);
  });

  test('one column when asked; a table without tableMore shows every row and no control', async () => {
    const sheet = await open({ ...calm, tableMore: undefined });
    expect(within(sheet).getAllByTestId('table-row')).toHaveLength(3);
    expect(within(sheet).queryByRole('button', { name: /Show/ })).not.toBeInTheDocument();
    expect(sheet.querySelector('[data-section="table"]').className).not.toMatch(/grid-cols/);
  });

  test('links: rows with chevrons to a page or to another sheet, named in full', async () => {
    const onOpen = jest.fn();
    const sheet = await open({ ...calm, links: [
      { id: 'current', label: 'Best set', detail: '8 × 140 lb', aside: 'Dec 19', to: '/workouts/50' },
      { id: 'prs', detail: 'PR history', aside: '2', onOpen },
    ] });
    const rows = [...sheet.querySelectorAll('[data-section="links"] li')];
    expect(rows).toHaveLength(2);
    rows.forEach((r) => expect(r.querySelector('[data-chevron]')).toBeInTheDocument());
    expect(within(sheet).getByRole('link', { name: 'Best set, 8 × 140 lb, Dec 19' })).toHaveAttribute('href', '/workouts/50');
    const prs = within(sheet).getByRole('button', { name: 'PR history, 2' });
    expect(prs).toHaveAttribute('aria-haspopup', 'dialog');
    await userEvent.click(prs);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(sections()).toEqual(['value', 'table', 'links']);
  });

  test('expanded table and shown info are kept per history entry: back from a row shows them again', async () => {
    const sheet = await open({ ...calm, links: [{ id: 'current', label: 'Best set', detail: '8 × 140 lb', aside: 'Dec 19', to: '/workouts/50' }] });
    await userEvent.click(within(sheet).getByRole('button', { name: 'Show every 5%' }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'What this number means' }));
    await userEvent.click(within(sheet).getByRole('link', { name: /^Best set/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Back' }));
    const again = await screen.findByRole('dialog');
    expect(within(again).getAllByTestId('table-row')).toHaveLength(3);
    expect(within(again).getByText(calm.meaning)).toBeInTheDocument();
  });
});
