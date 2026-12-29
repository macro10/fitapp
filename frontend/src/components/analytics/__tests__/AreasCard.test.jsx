// "Last 7 days" on Progress: opens on the Next Area, selects in place, changes a Set Goal at once.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { BrowserRouter, Route, Routes, useParams } from 'react-router-dom';
import MuscleBalanceCard from '../cards/MuscleBalanceCard';
import { PreferencesProvider } from '../../../contexts/PreferencesContext';
import { NavigationProvider } from '../../../contexts/NavigationContext';
import { getMuscleBalance, getProfile, saveSetGoal } from '../../../api';
import { clearKept } from '../../../utils/keptPages';
import { newDraft, saveDraft } from '../../../utils/workoutDrafts';
import { withLevel } from '../../../utils/setGoals';

jest.mock('../../../api', () => ({ getMuscleBalance: jest.fn(), saveSetGoal: jest.fn(), getProfile: jest.fn(), updateProfile: jest.fn() }));
jest.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true }) }));

const Area = () => <h1>Area {useParams().group}</h1>;
const group = (muscle_group, recent_sets, days_since, suggested = true) =>
  ({ muscle_group, state: 'usual', recent_sets, days_since, level: 'normal', goal: 10, suggested });
const BALANCE = {
  groups: [group('chest', 12, 2), group('back', 6, 5), group('shoulders', 8, 2), group('arms', 9, 1), group('legs', 0, 8), group('core', 5, 5)],
  order: ['legs', 'core', 'back', 'shoulders', 'chest', 'arms'],
  next_area: 'legs',
};
const renderCard = async (balance = BALANCE) => {
  getMuscleBalance.mockResolvedValue(balance);
  window.history.replaceState(null, '', '/analytics');
  const view = render(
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
  await screen.findByRole('list', { name: 'Muscle groups' });
  return view;
};
const rows = () => within(screen.getByRole('list', { name: 'Muscle groups' })).getAllByRole('button');
const row = (name) => rows().find((r) => r.getAttribute('aria-label').startsWith(name));
const title = () => screen.getByRole('heading', { level: 3 }).textContent;
const side = () => screen.getByRole('button', { name: 'Back' }).getAttribute('aria-pressed') === 'true' ? 'back' : 'front';
const chooseLevel = (name) => {
  fireEvent.click(screen.getByRole('button', { name: /^Set goal/ }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name }));
};

beforeEach(() => {
  clearKept();
  localStorage.setItem('gender', 'female');
  getProfile.mockResolvedValue({ weight_unit: 'lb', gender: 'female' });
});
afterEach(() => {
  localStorage.clear();
  jest.resetAllMocks();
  delete document.elementFromPoint;
});

test('opens on the Next Area, rows in training order with sets, goal and days', async () => {
  await renderCard();
  expect(screen.getByRole('heading', { name: 'Last 7 days' })).toBeInTheDocument();
  expect(screen.getByText('1 of 6 goals met')).toBeInTheDocument();
  expect(title()).toBe('Legs next');
  expect(screen.getByText('0 of 10 sets, last done 8 days ago')).toBeInTheDocument();
  expect(row('Legs')).toHaveAttribute('aria-pressed', 'true');
  expect(rows().map((r) => r.getAttribute('aria-label'))).toEqual([
    'Legs, 0 of 10 sets, 8 days ago', 'Core, 5 of 10 sets, 5 days ago', 'Back, 6 of 10 sets, 5 days ago',
    'Shoulders, 8 of 10 sets, 2 days ago', 'Chest, 12 of 10 sets, 2 days ago', 'Arms, 9 of 10 sets, Yesterday',
  ]);
});

test('a row selects in place and turns the body only when needed', async () => {
  const { container } = await renderCard();
  fireEvent.click(row('Back'));
  expect([title(), side()]).toEqual(['Back, 4 sets to go', 'back']);
  expect(container.querySelector('[data-group="back"]').style.fill).toBe('hsl(var(--foreground))');
  expect(container.querySelector('[data-group="chest"]').style.fill).toMatch(/--primary\)\) 100%/);
  fireEvent.click(row('Arms'));
  expect([title(), side()]).toEqual(['Arms, 1 set to go', 'back']);
  fireEvent.click(row('Chest'));
  expect([title(), side()]).toEqual(['Chest goal met', 'front']);
  expect(window.location.pathname).toBe('/analytics');
});

test('a tap beside a muscle selects the nearest one; the body is not read out', async () => {
  const { container } = await renderCard();
  document.elementFromPoint = (x) => container.querySelector(`[data-group="${x >= 108 ? 'core' : 'none'}"]`);
  const map = screen.getByTestId('body-map');
  fireEvent.click(map, { clientX: 100, clientY: 100 });
  expect(title()).toBe('Core, 5 sets to go');
  expect(map).toHaveAttribute('aria-hidden', 'true');
});

test('a tap far from any muscle changes nothing', async () => {
  const { container } = await renderCard();
  document.elementFromPoint = (x) => container.querySelector(`[data-group="${x >= 130 ? 'core' : 'none'}"]`);
  fireEvent.click(screen.getByTestId('body-map'), { clientX: 100, clientY: 100 });
  expect(title()).toBe('Legs next');
});

test('the selection is still there after the Area page', async () => {
  await renderCard();
  fireEvent.click(row('Back'));
  fireEvent.click(screen.getByRole('link', { name: 'Back progress' }));
  expect(await screen.findByRole('heading', { name: 'Area back' })).toBeInTheDocument();
  await act(async () => { window.history.back(); await new Promise((resolve) => setTimeout(resolve, 50)); });
  expect(title()).toBe('Back, 4 sets to go');
  expect(side()).toBe('back');
});

test('the sheet marks the current level and names the suggested one', async () => {
  await renderCard();
  fireEvent.click(screen.getByRole('button', { name: 'Set goal Normal, 10 a week' }));
  const options = within(screen.getByRole('dialog', { name: 'Set goal for legs' })).getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed'));
  expect(options.map((o) => o.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false', 'false']);
  expect(options[1]).toHaveTextContent('Suggested');
  expect(screen.getAllByText(/Suggested/)).toHaveLength(1);
});

test('a new level shows before the server answers and stays on its group', async () => {
  saveSetGoal.mockReturnValue(new Promise(() => {}));
  await renderCard();
  chooseLevel(/^Off/);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(title()).toBe('Legs is off');
  expect(screen.getByText('1 of 5 goals met')).toBeInTheDocument();
  expect(rows()[5]).toBe(row('Legs'));
  await waitFor(() => expect(saveSetGoal).toHaveBeenCalledWith('legs', 'off', expect.any(String)));
});

test('a failed save brings the old level back and can be tried again', async () => {
  saveSetGoal.mockRejectedValueOnce(new Error('offline'));
  await renderCard();
  chooseLevel(/^Focus/);
  expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save your set goal for legs.");
  expect(screen.getByRole('button', { name: 'Set goal Normal, 10 a week' })).toBeInTheDocument();
  saveSetGoal.mockResolvedValueOnce(withLevel(BALANCE, 'legs', 'focus'));
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Retry' })); });
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Set goal Focus, 14 a week' })).toHaveFocus();
});

test('a failed save stands in the Set goal row, which still opens the sheet', async () => {
  saveSetGoal.mockRejectedValueOnce(new Error('offline'));
  await renderCard();
  chooseLevel(/^Focus/);
  await screen.findByRole('alert');
  const goal = screen.getByRole('button', { name: 'Set goal Normal, 10 a week' });
  expect(goal).toHaveTextContent("Couldn't save your set goal");
  expect(goal.parentElement).toContainElement(screen.getByRole('button', { name: 'Retry' }));
  fireEvent.click(row('Core')); // another group: the message says whose goal it was
  expect(screen.getByRole('button', { name: /^Set goal/ })).toHaveTextContent("Couldn't save legs goal");
  fireEvent.click(screen.getByRole('button', { name: /^Set goal/ }));
  expect(screen.getByRole('dialog', { name: 'Set goal for core' })).toBeInTheDocument();
});

test('sets only from helping other muscles: the row says so', async () => {
  await renderCard({ ...BALANCE, groups: BALANCE.groups.map((g) => (
    { arms: { ...g, recent_sets: 8.5, days_since: null }, core: { ...g, recent_sets: 0, days_since: null } }[g.muscle_group] ?? g
  )) });
  expect(row('Arms')).toHaveAccessibleName('Arms, 8.5 of 10 sets, From other lifts');
  expect(row('Arms')).toHaveTextContent('From other lifts');
  expect(row('Core')).toHaveTextContent('Not yet');
});

test('an answer does not undo a newer pick on another group', async () => {
  let answer;
  saveSetGoal.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; })).mockReturnValueOnce(new Promise(() => {}));
  await renderCard();
  chooseLevel(/^Off/);
  fireEvent.click(row('Core'));
  chooseLevel(/^Maintain/);
  await act(async () => { answer(withLevel(BALANCE, 'legs', 'off')); });
  expect(screen.getByRole('button', { name: 'Set goal Maintain, 6 a week' })).toBeInTheDocument();
});

const later = () => {
  const call = {};
  call.promise = new Promise((resolve, reject) => { Object.assign(call, { resolve, reject }); });
  return call;
};
const twoSaves = () => {
  const saves = [later(), later()];
  saves.forEach((save) => saveSetGoal.mockReturnValueOnce(save.promise));
  return saves;
};
const settle = (work = () => {}) => act(async () => { work(); await new Promise((resolve) => setTimeout(resolve, 0)); });
const refresh = () => settle(() => { document.dispatchEvent(new Event('visibilitychange')); });
const goBack = () => act(async () => { window.history.back(); await new Promise((resolve) => setTimeout(resolve, 50)); });
const goal = () => screen.getByRole('button', { name: /^Set goal/ });

describe('a refresh never undoes a pick that is not saved yet', () => {
  test('asked before the pick, answered after it', async () => {
    await renderCard();
    const early = later();
    getMuscleBalance.mockReturnValueOnce(early.promise);
    await refresh();
    saveSetGoal.mockReturnValue(new Promise(() => {}));
    chooseLevel(/^Off/);
    await settle(() => early.resolve(BALANCE));
    expect(title()).toBe('Legs is off');
  });

  test('asked during the save', async () => {
    const [save] = twoSaves();
    await renderCard();
    chooseLevel(/^Off/);
    await refresh();
    expect(getMuscleBalance).toHaveBeenCalledTimes(2);
    expect(title()).toBe('Legs is off');
    await settle(() => save.resolve(withLevel(BALANCE, 'legs', 'off')));
    expect(title()).toBe('Legs is off');
  });

  test('two quick picks on one group', async () => {
    const [first, second] = twoSaves();
    await renderCard();
    chooseLevel(/^Off/);
    chooseLevel(/^Focus/);
    await refresh();
    expect(goal()).toHaveAccessibleName('Set goal Focus, 14 a week');
    await settle(() => first.resolve(withLevel(BALANCE, 'legs', 'off')));
    getMuscleBalance.mockResolvedValue(withLevel(BALANCE, 'legs', 'off'));
    await refresh();
    expect(goal()).toHaveAccessibleName('Set goal Focus, 14 a week');
    await settle(() => second.resolve(withLevel(BALANCE, 'legs', 'focus')));
    expect(goal()).toHaveAccessibleName('Set goal Focus, 14 a week');
  });

  test('quick picks on two groups', async () => {
    const [first] = twoSaves();
    await renderCard();
    chooseLevel(/^Off/);
    fireEvent.click(row('Core'));
    chooseLevel(/^Maintain/);
    await refresh();
    expect(goal()).toHaveAccessibleName('Set goal Maintain, 6 a week');
    expect(row('Legs')).toHaveAccessibleName(/goal off/);
    await settle(() => first.resolve(withLevel(BALANCE, 'legs', 'off')));
    getMuscleBalance.mockResolvedValue(withLevel(BALANCE, 'legs', 'off'));
    await refresh();
    expect(goal()).toHaveAccessibleName('Set goal Maintain, 6 a week');
    expect(row('Legs')).toHaveAccessibleName(/goal off/);
  });
});

test('when the second of two saves fails, the first pick stays', async () => {
  const [first, second] = twoSaves();
  await renderCard();
  chooseLevel(/^Off/);
  chooseLevel(/^Focus/);
  await settle(() => first.resolve(withLevel(BALANCE, 'legs', 'off')));
  await settle(() => second.reject(new Error('offline')));
  expect(screen.getByRole('alert')).toBeInTheDocument();
  expect(title()).toBe('Legs is off');
});

test.each(['before', 'after'])('a save that fails %s leaving the page is still shown on return', async (when) => {
  const [save, retry] = twoSaves();
  const fail = () => settle(() => save.reject(new Error('offline')));
  await renderCard();
  chooseLevel(/^Focus/);
  if (when === 'before') await fail();
  fireEvent.click(screen.getByRole('link', { name: 'Legs progress' }));
  await screen.findByRole('heading', { name: 'Area legs' });
  if (when === 'after') await fail();
  await goBack();
  expect(screen.getByRole('alert')).toHaveTextContent("Couldn't save your set goal for legs.");
  expect(goal()).toHaveAccessibleName('Set goal Normal, 10 a week');
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await settle(() => retry.resolve(withLevel(BALANCE, 'legs', 'focus')));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(goal()).toHaveAccessibleName('Set goal Focus, 14 a week');
});

describe('after a logout', () => {
  test('a failed save is forgotten', async () => {
    saveSetGoal.mockRejectedValueOnce(new Error('offline'));
    const { unmount } = await renderCard();
    chooseLevel(/^Focus/);
    await screen.findByRole('alert');
    await settle(clearKept);
    unmount();
    await renderCard();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  test.each(['works', 'fails'])('a waiting save is never sent when the one under way %s, and the next user sees nothing of it', async (how) => {
    const [first] = twoSaves();
    const { unmount } = await renderCard();
    chooseLevel(/^Off/);
    chooseLevel(/^Focus/);
    await settle();
    await settle(clearKept);
    unmount();
    await renderCard();
    await settle(() => (how === 'works' ? first.resolve(withLevel(BALANCE, 'legs', 'off')) : first.reject(new Error('offline'))));
    expect(saveSetGoal).toHaveBeenCalledTimes(1);
    expect(title()).toBe('Legs next');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  test('a save still under way does not hold up the next user', async () => {
    saveSetGoal.mockReturnValue(new Promise(() => {}));
    const { unmount } = await renderCard();
    chooseLevel(/^Off/);
    await settle();
    await settle(clearKept);
    unmount();
    await renderCard();
    chooseLevel(/^Focus/);
    await settle();
    expect(saveSetGoal).toHaveBeenLastCalledWith('legs', 'focus', expect.any(String));
  });
});

test('keeps room for the longest words, so the card does not grow with the selection', async () => {
  const { container } = await renderCard();
  const kept = () => [...container.querySelectorAll('[data-text]')].map((e) => e.dataset.text);
  const [longTitle, longSummary] = kept();
  rows().forEach((r) => {
    fireEvent.click(r);
    expect(title().length).toBeLessThanOrEqual(longTitle.length);
    expect(screen.getByRole('heading', { level: 3 }).nextElementSibling.textContent.length).toBeLessThanOrEqual(longSummary.length);
    expect(kept().slice(0, 2)).toEqual([longTitle, longSummary]);
  });
});

// Same structure as "[data-tap-aid]:has(~ * button)" in tools/ui_atlas/tap.py (jsdom may lack :has)
test('the body is a tap aid with real buttons after it, and every muscle on it has a row', async () => {
  const { container } = await renderCard();
  const map = screen.getByTestId('body-map');
  expect(map).toHaveAttribute('data-tap-aid');
  expect(map.parentElement.querySelector('[data-tap-aid] ~ * button')).toBe(screen.getByRole('button', { name: 'Front' }));
  const drawn = new Set([...container.querySelectorAll('[data-tap-aid] [data-group]')].map((e) => e.dataset.group));
  expect(drawn.size).toBeGreaterThan(0);
  drawn.forEach((name) => expect(row(name[0].toUpperCase() + name.slice(1))).toBeInTheDocument());
});

test('all goals met, and all off', async () => {
  const met = BALANCE.groups.map((g) => ({ ...g, recent_sets: 12 }));
  const { unmount } = await renderCard({ ...BALANCE, groups: met, next_area: null });
  expect(title()).toBe('All goals met');
  expect(screen.getByText('6 of 6 goals met')).toBeInTheDocument();
  fireEvent.click(row('Chest'));
  expect(title()).toBe('Chest goal met');
  unmount();
  clearKept();
  await renderCard({ ...BALANCE, groups: met.map((g) => ({ ...g, level: 'off', goal: null })), next_area: null });
  expect(title()).toBe('Legs is off');
  expect(screen.queryByText(/goals met/)).not.toBeInTheDocument();
});

test('starts a workout for the selected group', async () => {
  await renderCard();
  fireEvent.click(screen.getByRole('button', { name: 'Train legs' }));
  await waitFor(() => expect(window.location.search).toBe('?group=legs'));
});

test('with a workout in progress it adds to that one', async () => {
  const draft = newDraft();
  saveDraft({ ...draft, exercises: [{ id: 'x', exercise: 1, sets: 1, reps_per_set: [10], weights_per_set: [100], weight_unit: 'lb' }] });
  await renderCard();
  fireEvent.click(screen.getByRole('button', { name: 'Add legs' }));
  await waitFor(() => expect(window.location.search).toBe(`?draft=${draft.id}&group=legs`));
});
