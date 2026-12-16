import { fireEvent, render, screen } from '@testing-library/react';
import OverallProgressTab from '../tabs/OverallProgressTab';

jest.mock('../cards/HabitGoalCard', () => ({ onGoal }) => <button onClick={() => onGoal(3)}>habit</button>);
jest.mock('../cards/StrengthGoalsCard', () => () => <div>strength</div>);
jest.mock('../cards/ConsistencyCard', () => ({ goal }) => <div>consistency {String(goal)}</div>);
jest.mock('../cards/MuscleBalanceCard', () => () => <div>muscles</div>);
jest.mock('../cards/RecentRecordsCard', () => () => <div>records</div>);

test('the Habit Goal comes first, and no card can widen the page', () => {
  const { container } = render(<OverallProgressTab />);
  expect(container).toHaveTextContent(/^habitstrengthconsistency nullmusclesrecords$/);
  expect(screen.getByText('habit').parentElement).toHaveClass('grid', 'grid-cols-1');
});

test('Consistency gets the Habit Goal for its line', () => {
  render(<OverallProgressTab />);
  fireEvent.click(screen.getByText('habit'));
  expect(screen.getByText('consistency 3')).toBeInTheDocument();
});
