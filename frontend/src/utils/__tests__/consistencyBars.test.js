// The week still running in the Consistency bars: in progress, not a missed week.
import { render, screen } from '@testing-library/react';
import { WeekBars } from '../../components/ui/week-bars';
import { weekBars, weekBarsLabel } from '../consistency';

const weeks = (counts) => counts.map((dayCount, i) => ({ week: `2026-W${49 + i}`, dayCount, goal: 3 }));

test('the running week under its goal is drawn as in progress, and the words say so', () => {
  const bars = weekBars(weeks([3, 2, 1]));
  const label = weekBarsLabel(bars, 3);
  expect(label).toMatch(/ This week is still open: 1 day so far\.$/);
  render(<WeekBars weeks={bars} goal={3} label={label} />);
  const [met, under, current] = screen.getAllByTestId('week-bar');
  expect([met, under, current].map((b) => b.dataset.state)).toEqual(['met', 'under', 'current']);
  expect(current.className).toContain('border-primary');
  expect(current.className).not.toBe(under.className);
});

test('a running week that already met its goal is solid like a met week; on a Break nothing is said about it', () => {
  const bars = weekBars(weeks([3, 3]));
  render(<WeekBars weeks={bars} goal={3} label="x" />);
  const [met, current] = screen.getAllByTestId('week-bar');
  expect(current.className).toBe(met.className);
  expect(weekBarsLabel(weekBars([{ week: '2026-W50', dayCount: 0, goal: 3, onBreak: true }]), 3)).not.toMatch(/This week/);
});
