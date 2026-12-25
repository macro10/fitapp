// "Areas" on Progress: the six muscle groups under the state they are in, each a link to its Area page.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { BrowserRouter, Route, Routes, useParams } from 'react-router-dom';
import MuscleBalanceCard from '../cards/MuscleBalanceCard';
import { PreferencesProvider } from '../../../contexts/PreferencesContext';
import { NavigationProvider } from '../../../contexts/NavigationContext';
import { getMuscleBalance, getProfile } from '../../../api';

jest.mock('../../../api', () => ({ getMuscleBalance: jest.fn(), getProfile: jest.fn(), updateProfile: jest.fn() }));
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true }) }));

const Area = () => <h1>Area {useParams().group}</h1>;
const renderCard = (groups) => {
  getMuscleBalance.mockResolvedValue({ groups });
  window.history.replaceState(null, '', '/analytics');
  return render(
    <BrowserRouter>
      <NavigationProvider seed={false}>
        <PreferencesProvider>
          <Routes>
            <Route path="/analytics" element={<MuscleBalanceCard />} />
            <Route path="/areas/:group" element={<Area />} />
          </Routes>
        </PreferencesProvider>
      </NavigationProvider>
    </BrowserRouter>
  );
};

beforeEach(() => {
  localStorage.setItem('gender', 'female');
  getProfile.mockResolvedValue({ weight_unit: 'lb', gender: 'female' });
});
afterEach(() => jest.clearAllMocks());

const group = (muscle_group, state) => ({ muscle_group, state, recent_sets: 1, usual_sets: 4, last_trained: null, days_since: null });
const USUAL_WEEK = [
  group('chest', 'above'), group('back', 'usual'), group('shoulders', 'less'),
  group('arms', 'less'), group('legs', 'resting'), group('core', 'none'),
];
const states = async () => [...(await screen.findByRole('list', { name: 'Areas by state' })).children].map((li) => li.textContent);

test('titled "Areas", against the last 7 days', async () => {
  renderCard(USUAL_WEEK);
  expect(await screen.findByRole('heading', { name: 'Areas' })).toBeInTheDocument();
  expect(screen.getByText('last 7 days vs your usual')).toBeInTheDocument();
  expect(screen.queryByText('Muscle balance')).not.toBeInTheDocument();
});

test('the groups stand under their state; a state without a group is left out', async () => {
  renderCard(USUAL_WEEK);
  expect(await states()).toEqual([
    'More than usualChest', 'As usualBack', 'Less than usualShouldersArms', 'RestingLegs', 'Not trained yetCore',
  ]);
  expect(screen.queryByText('Just started')).not.toBeInTheDocument();
});

test('the states keep their order, whatever order the groups come in', async () => {
  renderCard([
    group('chest', 'none'), group('back', 'new'), group('shoulders', 'resting'),
    group('arms', 'less'), group('legs', 'usual'), group('core', 'above'),
  ]);
  expect(await states()).toEqual([
    'More than usualCore', 'As usualLegs', 'Less than usualArms', 'RestingShoulders', 'Just startedBack', 'Not trained yetChest',
  ]);
});

test('every state has a decorative swatch beside its label', async () => {
  renderCard(USUAL_WEEK);
  const list = await screen.findByRole('list', { name: 'Areas by state' });
  [...list.children].forEach((li) => expect(li.querySelector('[aria-hidden="true"]')).not.toBeNull());
  expect(list.children[0].querySelector('[aria-hidden="true"]')).toHaveClass('bg-primary');
});

test('each group is a link to its Area page, named with its state, tall enough to tap', async () => {
  renderCard(USUAL_WEEK);
  const list = await screen.findByRole('list', { name: 'Areas by state' });
  const links = within(list).getAllByRole('link');
  expect(links.map((a) => [a.getAttribute('aria-label'), a.getAttribute('href')])).toEqual([
    ['Chest, more than usual', '/areas/chest'], ['Back, as usual', '/areas/back'],
    ['Shoulders, less than usual', '/areas/shoulders'], ['Arms, less than usual', '/areas/arms'],
    ['Legs, resting', '/areas/legs'], ['Core, not trained yet', '/areas/core'],
  ]);
  links.forEach((a) => expect(a).toHaveClass('min-h-[44px]'));
});

test('a link opens the Area page as a screen', async () => {
  renderCard(USUAL_WEEK);
  fireEvent.click(await screen.findByRole('link', { name: 'Legs, resting' }));
  expect(await screen.findByRole('heading', { name: 'Area legs' })).toBeInTheDocument();
});
