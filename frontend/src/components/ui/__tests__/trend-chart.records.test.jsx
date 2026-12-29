import { createEvent, fireEvent, render, screen } from '@testing-library/react';
import { TrendChart } from '../trend-chart';

jest.mock('recharts', () => {
  const { cloneElement } = require('react');
  return { ...jest.requireActual('recharts'), ResponsiveContainer: ({ children }) => cloneElement(children, { width: 400, height: 200 }) };
});

const data = [['2026-10-05', 175], ['2026-11-01', 180, true], ['2026-12-15', 178]].map(([x, value, record = false]) => ({ x, value, record }));
const draw = (props) => render(<TrendChart sessions data={data} label="Bench" formatValue={String} {...props} />).container;

test('a line without an area fill', () => {
  const box = draw();
  expect(box.querySelector('.recharts-line')).toBeInTheDocument();
  expect(box.querySelector('.recharts-area, linearGradient')).toBeNull();
  expect(box.querySelectorAll('circle')).toHaveLength(3);
});

test('recordDots marks the records only, and a lone point', () => {
  expect(draw({ recordDots: true }).querySelectorAll('circle')).toHaveLength(1);
  expect(draw({ recordDots: true, data: [data[0]] }).querySelectorAll('circle')).toHaveLength(1);
});

test('its own summary replaces the one made of the values', () => {
  draw({ summary: 'Bench: from 175 lb × 3' });
  expect(screen.getByRole('img', { name: 'Bench: from 175 lb × 3' })).toBeInTheDocument();
});

test("a held point shows its own set's day, not its place on the line", () => {
  const box = draw({ data: [...data.slice(0, 2), { ...data[2], day: '2026-12-09', spoken: '178 lb × 3' }] });
  expect(box).not.toHaveTextContent('Dec 9');
  const plot = box.querySelector('[data-part="plot"]');
  const press = createEvent.pointerDown(plot); // jsdom has no PointerEvent
  Object.entries({ isPrimary: true, button: 0, pointerType: 'touch', clientX: 5000 }).forEach(([key, value]) => Object.defineProperty(press, key, { value }));
  fireEvent(plot, press);
  expect(box).toHaveTextContent('178 lb × 3');
  expect(box).toHaveTextContent('Dec 9');
});
