import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ComponentGallery from '../ComponentGallery';

test('the gallery renders every section', () => {
  render(<MemoryRouter><ComponentGallery /></MemoryRouter>);
  for (const name of [/stat tiles/i, /trend chart/i, /week days/i, /pr row/i, /choice group/i, /stat detail sheet/i]) {
    expect(screen.getAllByRole('heading', { name }).length).toBeGreaterThan(0);
  }
});

test('the short names section lists full and short names', () => {
  render(<MemoryRouter><ComponentGallery /></MemoryRouter>);
  const section = screen.getByRole('region', { name: 'Short names' });
  const row = (full) => within(section).getByRole('rowheader', { name: full }).closest('tr');
  expect(within(row('Barbell Bench Press - Medium Grip')).getByRole('cell', { name: 'Bench Press' })).toBeInTheDocument();
  // Shown together, both would be "Incline Bench Press": they keep the equipment word, only the grip goes
  expect(within(row('Barbell Incline Bench Press - Medium Grip')).getByRole('cell', { name: 'Barbell Incline Bench Press' })).toBeInTheDocument();
  expect(within(row('Smith Machine Incline Bench Press')).getByRole('cell', { name: 'Smith Machine Incline Bench Press' })).toBeInTheDocument();
  expect(within(row('Back and Shoulder Workout')).getByRole('cell', { name: 'Back + Shoulder' })).toBeInTheDocument();
  expect(within(row('Morning Workout')).getByRole('cell', { name: 'Morning Workout' })).toBeInTheDocument();
});
