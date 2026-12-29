// Another lift or period gives the same chart fewer points: recharts can draw the old dots once more.
import { createEvent, fireEvent, render } from '@testing-library/react';
import { TrendChart } from '../trend-chart';

let mockDot;
jest.mock('recharts', () => {
  const { Children, cloneElement } = require('react');
  const actual = jest.requireActual('recharts');
  return {
    ...actual,
    ResponsiveContainer: ({ children }) => {
      const line = Children.toArray(children.props.children).find((c) => typeof c.props.dot === 'function');
      mockDot = line.props.dot;
      return cloneElement(children, { width: 400, height: 200 });
    },
  };
});

const DAYS = ['2026-10-05', '2026-10-12', '2026-10-19', '2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16'];
const points = (n) => DAYS.slice(0, n).map((x, i) => ({ x, value: 175 + i, record: i === n - 1, spoken: `${175 + i} lb` }));
const chart = (n, props) => <TrendChart sessions recordDots data={points(n)} label="Bench" formatValue={String} {...props} />;

function hold(box) {
  const plot = box.querySelector('[data-part="plot"]');
  const press = createEvent.pointerDown(plot); // jsdom has no PointerEvent
  Object.entries({ isPrimary: true, button: 0, pointerType: 'touch', clientX: 5000 }).forEach(([key, value]) => Object.defineProperty(press, key, { value }));
  fireEvent(plot, press);
}

test.each([2, 1, 0])('from 7 points to %i, also while the last one is held', (n) => {
  const { container, rerender } = render(chart(7));
  hold(container);
  expect(container.querySelector('[data-part="chart-marker"]')).toBeInTheDocument();
  rerender(chart(n));
  expect(container.querySelector('[data-part="chart-marker"]')).toBeNull();
  expect(container.querySelectorAll('circle')).toHaveLength(n ? 1 : 0);
  rerender(chart(7));
  expect(container.querySelectorAll('circle')).toHaveLength(1);
});

test.each([[{}], [{ recordDots: false }], [{ sessions: false }]])('a dot left over from longer data draws nothing (%j)', (props) => {
  render(chart(2, props));
  const { container } = render(<svg>{mockDot({ index: 6, cx: 10, cy: 10, payload: { label: '181 lb' } })}</svg>);
  expect(container.querySelector('circle, text')).toBeNull();
});
