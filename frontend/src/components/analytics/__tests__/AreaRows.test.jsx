import { render, screen } from '@testing-library/react';
import AreaRows from '../cards/areas/AreaRows';

test('a number with a decimal is set smaller, so it stays clear of its ring', () => {
  const group = (muscle_group, recent_sets) => ({ muscle_group, recent_sets, days_since: 1, level: 'normal', goal: 14, suggested: false });
  render(<AreaRows groups={[group('chest', 10.5), group('back', 10)]} selected="chest" onPick={() => {}} />);
  expect(screen.getByText('10.5')).toHaveClass('text-[0.6875rem]');
  expect(screen.getByText('10')).toHaveClass('text-sm');
});
