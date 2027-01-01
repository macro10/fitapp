import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SessionHistory } from '../session-history';

// dates are worded against today's year
beforeEach(() => jest.useFakeTimers().setSystemTime(new Date(2026, 11, 20, 12)));
afterEach(() => jest.useRealTimers());

const rows = Array.from({ length: 9 }, (_, i) => ({
  id: i, date: `2026-11-${String(28 - i).padStart(2, '0')}`, detail: `detail ${i}`, metrics: { a: 100 + i, b: 1000 + i }, prKinds: i === 0 ? ['heaviest'] : [],
}));
const metrics = [
  { key: 'a', label: 'Top set', unit: 'lb', formatValue: (v) => `${v} lb` },
  { key: 'b', label: 'Volume', unit: 'lb', formatValue: (v) => `${v} vol` },
];

it('rows show date, value of the chosen metric and the detail line', () => {
  render(<SessionHistory rows={rows} metrics={metrics} label="Bench history" />);
  const items = screen.getAllByRole('listitem');
  expect(within(items[0]).getByText('Nov 28')).toBeInTheDocument();
  expect(within(items[0]).getByText('100 lb')).toBeInTheDocument();
  expect(within(items[0]).getByText('detail 0')).toBeInTheDocument();
  expect(within(items[0]).getByTestId('pr-trophy')).toBeInTheDocument();
  expect(within(items[1]).queryByTestId('pr-trophy')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('radio', { name: 'Volume' }));
  expect(within(screen.getAllByRole('listitem')[0]).getByText('1000 vol')).toBeInTheDocument();
});

it('shows 7, then all', () => {
  render(<SessionHistory rows={rows} metrics={metrics} />);
  expect(screen.getAllByRole('listitem')).toHaveLength(7);
  fireEvent.click(screen.getByRole('button', { name: 'Show all 9' }));
  expect(screen.getAllByRole('listitem')).toHaveLength(9);
});

it('compact: no chart, no switch; explicit value and dateLabel win', () => {
  render(<SessionHistory compact metrics={metrics} rows={[{ id: 1, date: '2026-11-28', dateLabel: 'Nov 24 – 30', value: '180 lb' }]} />);
  expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
  expect(screen.getByText('Nov 24 – 30')).toBeInTheDocument();
  expect(screen.getByText('180 lb')).toBeInTheDocument();
});

it('one metric: no switch', () => {
  render(<SessionHistory rows={rows} metrics={metrics.slice(0, 1)} />);
  expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
});

it('row action names the row', () => {
  const onRowAction = jest.fn();
  render(<SessionHistory compact rows={rows.slice(0, 2)} onRowAction={onRowAction} rowActionLabel="Delete" />);
  fireEvent.click(screen.getByRole('button', { name: 'Delete Nov 27' }));
  expect(onRowAction).toHaveBeenCalledWith(rows[1]);
});

it('empty text when no rows', () => {
  render(<SessionHistory rows={[]} emptyText="Nothing yet" />);
  expect(screen.getByText('Nothing yet')).toBeInTheDocument();
});

describe('link rows, titles, actions', () => {
  const { MemoryRouter } = require('react-router-dom');
  const { useState } = require('react');

  it('a row with `to` is a link and dateLabel is its title; no value without metrics', () => {
    render(<MemoryRouter><SessionHistory rows={[{ id: 1, date: '2026-11-23', dateLabel: 'Nov 23 – 29', detail: '2 workouts', to: '/recaps/2026-11-23' }]} /></MemoryRouter>);
    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', '/recaps/2026-11-23');
    expect(link).toHaveTextContent('Nov 23 – 292 workouts');
    expect(screen.queryByText('—')).not.toBeInTheDocument();
  });

  it('rowActionLabel can be a function and actionDisabled disables the action', () => {
    render(<SessionHistory rows={rows.slice(0, 1)} onRowAction={() => {}} actionDisabled rowActionLabel={(r, d) => `Remove ${d} #${r.id}`} />);
    expect(screen.getByRole('button', { name: 'Remove Nov 28 #0' })).toBeDisabled();
  });

  it('after the action takes its row out, focus moves to the next row action', () => {
    function List() {
      const [items, setItems] = useState(rows.slice(0, 3));
      return <SessionHistory rows={items} onRowAction={(r) => setItems((p) => p.filter((x) => x.id !== r.id))} />;
    }
    render(<List />);
    const first = screen.getByRole('button', { name: 'Delete Nov 28' });
    first.focus();
    fireEvent.click(first);
    expect(screen.getByRole('button', { name: 'Delete Nov 27' })).toHaveFocus();
  });
});

it('Link Rows let the value wrap under the date with enlarged text; other rows keep it on one line', () => {
  const linked = [{ id: 1, date: '2026-11-28', to: '/workouts/1', value: 'Est. 1RM 177.3\u00a0lb' }];
  const { unmount } = render(<MemoryRouter><SessionHistory rows={linked} linkRows compact /></MemoryRouter>);
  expect(screen.getByRole('link')).toHaveClass('flex', 'flex-wrap', 'min-w-0');
  const value = screen.getByText(/Est\. 1RM/);
  expect(value).toHaveClass('min-w-0');
  expect(value).not.toHaveClass('whitespace-nowrap');
  expect(value).not.toHaveClass('shrink-0');
  unmount();
  render(<SessionHistory rows={[{ id: 1, date: '2026-11-28', value: '180 lb' }]} compact />);
  expect(screen.getByText('180 lb')).toHaveClass('shrink-0', 'whitespace-nowrap');
});

// card-text 04: the value column is named once; the name stays in each link's accessible name
describe('valueHeader', () => {
  const linkRows = [
    { id: 1, date: '2026-11-28', detail: '9 · 8 · 8 @ 190 lb', value: '247 lb', valueLabel: 'Est. 1RM', to: '/workouts/30' },
    { id: 2, date: '2026-11-20', detail: '5 · 5 @ 175 lb', value: '204 lb', valueLabel: 'Est. 1RM', to: '/workouts/20' },
  ];
  it('shows the header once, hidden from screen readers; rows carry the label for them only', () => {
    render(<MemoryRouter><SessionHistory compact linkRows rows={linkRows} valueHeader="Est. 1RM" label="Recent sessions" /></MemoryRouter>);
    const headers = screen.getAllByTestId('value-header');
    expect(headers).toHaveLength(1);
    expect(headers[0]).toHaveTextContent('Est. 1RM');
    expect(headers[0]).toHaveAttribute('aria-hidden', 'true');
    const links = screen.getAllByRole('link');
    expect(links[0]).toHaveAccessibleName(/Nov 28.*Est\. 1RM 247 lb/);
    expect(links[0].querySelector('.sr-only')).toHaveTextContent('Est. 1RM');
    expect(screen.getAllByText('Est. 1RM', { ignore: '.sr-only' })).toHaveLength(1);
  });
  it('no header without valueHeader or without link rows', () => {
    const { rerender } = render(<MemoryRouter><SessionHistory compact linkRows rows={linkRows} label="Recent sessions" /></MemoryRouter>);
    expect(screen.queryByTestId('value-header')).not.toBeInTheDocument();
    rerender(<MemoryRouter><SessionHistory compact rows={linkRows} valueHeader="Est. 1RM" label="Recent sessions" /></MemoryRouter>);
    expect(screen.queryByTestId('value-header')).not.toBeInTheDocument();
  });
});

describe('oneLine + markBest (calmer-screens 01)', () => {
  const session = (id, day, rank) => ({
    id, date: `2026-12-${day}`, detail: '3 × 8 @ 195', to: `/workouts/${id}`,
    ...(rank == null ? {} : { value: String(rank), valueLabel: 'Est. 1RM', valueUnit: 'lb', rank }),
  });
  const list = [session(1, 19, 240), session(2, 12, 247), session(3, '05', 247), session(4, '01', 260), session(5, '00', null)];
  const show = (props) => render(<MemoryRouter><SessionHistory compact oneLine markBest label="Recent sessions" valueHeader="Est. 1RM (lb)" {...props} /></MemoryRouter>);

  it('a link row is one line: date, sets, bare number; name and unit only in the accessible name', () => {
    show({ linkRows: true, rows: list, limit: 3 });
    const link = screen.getAllByRole('link')[0];
    expect(link).toHaveAccessibleName('Dec 19 3 × 8 @ 195 Est. 1RM 240 lb');
    expect(link).toHaveAttribute('href', '/workouts/1');
    expect(within(link).getByText('lb')).toHaveClass('sr-only');
    expect(screen.getByTestId('value-header')).toHaveTextContent('Est. 1RM (lb)');
    expect(screen.getAllByTestId('session-row')[0].querySelector('[data-chevron]')).toBeInTheDocument();
  });

  it('exactly one trophy: the highest shown, a tie goes to the newest; after Show all the best of all', () => {
    show({ linkRows: true, rows: list, limit: 3 });
    expect(screen.getAllByTestId('pr-trophy')).toHaveLength(1);
    expect(screen.getAllByRole('link')[1]).toHaveAccessibleName('Dec 12 3 × 8 @ 195 Best Est. 1RM 247 lb');
    expect(screen.queryByText('PR')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show all 5' }));
    expect(screen.getAllByTestId('pr-trophy')).toHaveLength(1);
    expect(screen.getAllByRole('link')[3]).toHaveAccessibleName(/Best Est\. 1RM 260 lb$/);
    expect(screen.getAllByRole('link')[1]).not.toHaveAccessibleName(/Best/);
  });

  it('a row without a value shows none and never the trophy; no rank at all = no trophy', () => {
    show({ linkRows: true, rows: [session(5, '02', null), session(6, '01', null)] });
    expect(screen.queryByTestId('pr-trophy')).not.toBeInTheDocument();
    expect(screen.getAllByRole('link')[0]).toHaveAccessibleName('Dec 2 3 × 8 @ 195');
  });

  it('plain rows (logger History sheet) use the same line and header, without links; the metric never replaces the value', () => {
    show({ rows: list.map(({ to, ...row }) => ({ ...row, metrics: { a: 1 } })), metrics, compact: false });
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByTestId('value-header')).toBeInTheDocument();
    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Dec 193 × 8 @ 195Est. 1RM 240 lb');
    expect(items[4]).not.toHaveTextContent('1 lb');
    expect(screen.getAllByTestId('pr-trophy')).toHaveLength(1);
  });

  it('rows of other lists keep their PR mark', () => {
    render(<SessionHistory rows={rows} metrics={metrics} />);
    expect(screen.getByText('PR')).toBeInTheDocument();
  });
});
