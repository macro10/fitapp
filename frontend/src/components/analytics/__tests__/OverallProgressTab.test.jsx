import { render, screen } from '@testing-library/react';
import OverallProgressTab from '../tabs/OverallProgressTab';

jest.mock('../cards/HabitGoalCard', () => () => <div>habit</div>);
jest.mock('../cards/StrengthGoalsCard', () => () => <div>strength</div>);
jest.mock('../cards/VolumeProgressCard', () => () => <div>volume</div>);
jest.mock('../cards/WorkoutFrequencyCard', () => () => <div>sessions</div>);
jest.mock('../cards/TopWorkoutsCard', () => () => <div>top</div>);

test('the Habit Goal comes first, the other cards stay, and no card can widen the page', () => {
  const { container } = render(<OverallProgressTab />);
  expect(container).toHaveTextContent(/^habitstrengthvolumesessionstop$/);
  expect(screen.getByText('habit').parentElement).toHaveClass('grid', 'grid-cols-1');
});
