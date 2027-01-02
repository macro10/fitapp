import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { setReaction } from '../../api';
import { FeedList } from '../friends/FeedPost';
import { toDateKey } from '../../utils/bodyWeight';

let mockGender = null;
jest.mock('../../api', () => ({ setReaction: jest.fn(), getFeedWorkout: jest.fn() }));
jest.mock('../../contexts/PreferencesContext', () => ({
  usePreferences: () => ({ gender: mockGender }),
  useWeightUnit: () => 'lb',
}));

const today = () => toDateKey(new Date());
const ITEM = {
  workout_id: 1, user: { id: 7, username: 'noah' }, name: 'Legs Workout', total_sets: 14, total_volume: 0, exercise_count: 3,
  kudos_count: 0, reactions: {}, my_reaction: null, comment_count: 0, latest_comment: null, is_own: false, headline: null,
  muscles: { main: ['legs'], secondary: [] },
};
const RECORD = { exercise_name: 'Barbell Squat', kind: 'heaviest', value: 275, unit: 'lb', gain: 10, set: null, more_lifts: 2 };
const HIDDEN = { exercise_name: 'Pull Up', kind: 'e1rm', value: null, unit: 'lb', gain: null, set: null, more_lifts: 0 };
const item = (over) => ({ ...ITEM, workout_day: today(), saved_at: new Date().toISOString(), ...over });
const list = (items, props) => <MemoryRouter><FeedList items={items} more={false} {...props} /></MemoryRouter>;
const workoutLink = () => screen.getAllByRole('link').find((a) => a.getAttribute('href') === '/friends/workouts/1');

beforeEach(() => { mockGender = null; });

test('a record post: title and time, the big value with the rest under it, lift, gain, more records', () => {
  mockGender = 'male';
  render(list([item({ headline: RECORD })]));
  const post = screen.getByTestId('feed-item');
  expect(post).toHaveTextContent('just now');
  const panel = within(post).getByTestId('record-panel');
  expect(within(panel).getByTestId('record-value')).toHaveTextContent(/^275$/);
  expect(panel).toHaveTextContent('up 10 lb');
  expect(within(panel).getByTestId('more-records')).toHaveTextContent('+2 more');
  expect(within(panel).getByTestId('body-map')).toBeInTheDocument();
  expect(workoutLink()).toHaveAccessibleName(/noah.*Legs Workout.*just now.*Barbell Squat, heaviest yet, 275 lb, 10 lb more than before/);
});

test('the link lies over the positioned panel, the friend\'s name over the link', () => {
  render(list([item({ headline: RECORD })]));
  expect(workoutLink()).toHaveClass('after:absolute', 'after:inset-0', 'after:z-[1]');
  expect(screen.getByRole('link', { name: 'noah' })).toHaveClass('relative', 'z-10');
});

test('no figure chosen: a panel without a map', () => {
  render(list([item({ headline: RECORD })]));
  expect(screen.getByTestId('record-panel')).toBeInTheDocument();
  expect(screen.queryByTestId('body-map')).toBeNull();
});

test('a hidden value: the lift and "strongest yet", no number in the panel or read out with it', () => {
  render(list([item({ headline: HIDDEN, total_sets: 0, exercise_count: 0 })]));
  const panel = screen.getByTestId('record-panel');
  expect(panel).toHaveTextContent('strongest yet');
  expect(panel.textContent).not.toMatch(/\d/);
  expect(screen.queryByTestId('record-value')).toBeNull();
  expect(workoutLink()).toHaveAccessibleName(/Pull Up, strongest yet/);
  expect(workoutLink()).not.toHaveAccessibleName(/\d/);
});

test('a routine line: workout, sets, time and one reaction that stays under the finger and in focus', async () => {
  setReaction.mockResolvedValue({ kudos_count: 1, reactions: { fire: 1 }, my_reaction: 'fire', reacted_by: [] });
  const routine = item();
  const { rerender } = render(list([routine]));
  expect(screen.getByTestId('feed-item')).toHaveTextContent(/14 sets, just now/);
  const react = screen.getByRole('button', { name: "React to noah's Legs Workout" });
  expect(react).toHaveAttribute('aria-pressed', 'false');
  react.focus();
  await act(async () => { fireEvent.click(react); });
  expect(setReaction).toHaveBeenLastCalledWith(1, 'fire');
  rerender(list([{ ...routine, kudos_count: 1, reactions: { fire: 1 }, my_reaction: 'fire' }])); // as the kept Feed does
  expect(react).toBeInTheDocument();
  expect(react).toHaveFocus();
  expect(react).toHaveAttribute('aria-pressed', 'true');
  await act(async () => { fireEvent.click(react); });
  expect(setReaction).toHaveBeenLastCalledWith(1, null);
});

test('a failed reaction on a line goes back and says so', async () => {
  setReaction.mockRejectedValue(new Error('x'));
  render(list([item()]));
  const react = screen.getByRole('button', { name: /^React/ });
  await act(async () => { fireEvent.click(react); });
  expect(react).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByRole('alert')).toHaveTextContent("Couldn't update your reaction");
});

test('own ones have no reaction button, as a line or a post', () => {
  render(list([item({ is_own: true }), item({ workout_id: 2, is_own: true, headline: RECORD })]));
  expect(screen.queryByRole('button', { name: /react/i })).toBeNull();
  expect(screen.getAllByRole('button')).toEqual([screen.getByRole('button', { name: 'Comment on your Legs Workout' })]); // the post's only
});

test('a reaction or a comment makes a post without a panel', () => {
  render(list([item({ kudos_count: 1, reactions: { strong: 1 } })]));
  expect(screen.queryByTestId('record-panel')).toBeNull();
  expect(screen.getByTestId('feed-item-stats')).toHaveTextContent('14 sets');
  expect(screen.getByRole('button', { name: 'Reactions: 1 person' })).toBeInTheDocument();
});

test('an older server answer still shows', () => {
  render(list([{ workout_id: 1, user: ITEM.user, name: 'Legs Workout', workout_day: today(), exercise_count: 3, total_sets: 14 }]));
  expect(screen.getByTestId('feed-item')).toHaveTextContent('14 sets, today');
});

test('"You\'re all caught up" only at the end of a list with workouts', () => {
  const { rerender } = render(list([item()], { more: true }));
  expect(screen.queryByText("You're all caught up")).toBeNull();
  rerender(list([item()]));
  expect(screen.getByText("You're all caught up")).toBeInTheDocument();
  rerender(list([]));
  expect(screen.queryByText("You're all caught up")).toBeNull();
});

describe('double tap', () => {
  const tapAt = (clientY) => fireEvent.click(workoutLink(), { detail: 1, clientX: 50, clientY });
  const doubleTap = async (y) => { await act(async () => { tapAt(y); }); await act(async () => { tapAt(y); }); };
  const wait = (ms) => act(async () => { jest.advanceTimersByTime(ms); });
  const showPost = (over) => {
    render(list([item(over)]));
    const panel = screen.queryByTestId('record-panel');
    if (panel) panel.getBoundingClientRect = () => ({ top: 100, bottom: 400 });
  };
  beforeEach(() => {
    jest.useFakeTimers();
    setReaction.mockReset();
    setReaction.mockResolvedValue({ kudos_count: 1, reactions: { fire: 1 }, my_reaction: 'fire', reacted_by: [] });
  });
  afterEach(() => jest.useRealTimers());

  test('on the panel gives Fire, and the flame pops once', async () => {
    showPost({ headline: RECORD });
    await doubleTap(200);
    expect(setReaction.mock.calls).toEqual([[1, 'fire']]);
    expect(within(screen.getByTestId('record-panel')).getByTestId('flame-pop')).toBeInTheDocument();
    await wait(899);
    expect(screen.getByTestId('flame-pop')).toBeInTheDocument();
    await wait(1);
    expect(screen.queryByTestId('flame-pop')).toBeNull();
  });

  test('on a post without a panel, with a reaction already: only the flame', async () => {
    showPost({ kudos_count: 1, reactions: { strong: 1 }, my_reaction: 'strong' });
    expect(screen.queryByTestId('record-panel')).toBeNull();
    await doubleTap(20);
    expect(screen.getByTestId('flame-pop')).toBeInTheDocument();
    expect(setReaction).not.toHaveBeenCalled();
  });

  test.each([['above the panel', {}, 20], ['on an own post', { is_own: true }, 200]])('not %s', async (_, over, y) => {
    showPost({ headline: RECORD, ...over });
    await doubleTap(y);
    expect(screen.queryByTestId('flame-pop')).toBeNull();
    expect(setReaction).not.toHaveBeenCalled();
  });
});

describe('as in the mockup', () => {
  const heaviest = {
    exercise_id: 1, exercise_name: 'Squat', kind: 'heaviest', value: 185, unit: 'lb', gain: 10, more_records: 0, more_lifts: 0,
    set: { weight: 185, reps: 8, weight_unit: 'lb', uses_body_weight: false },
  };
  const latest = { user: { id: 7, username: 'Maya' }, text: 'Pull-ups next week?' };

  test('the heaviest weight shows its reps, on the panel and read out', () => {
    render(list([item({ headline: heaviest })]));
    expect(screen.getByTestId('record-value')).toHaveTextContent(/^185$/);
    expect(screen.getByText('lb × 8')).toBeInTheDocument();
    expect(screen.getByText(/heaviest yet, 185 lb × 8, 10 lb more than before/)).toBeInTheDocument();
  });

  test('the latest comment comes under the actions; "View all" only from two', () => {
    render(list([
      item({ comment_count: 3, latest_comment: latest }), item({ workout_id: 2, comment_count: 1, latest_comment: latest }),
    ]));
    const [comment, single] = screen.getAllByTestId('latest-comment');
    const button = screen.getAllByRole('button', { name: /^Comment on/ })[0];
    expect(button.compareDocumentPosition(comment) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(comment).toHaveTextContent('View all 3 comments');
    expect(single).not.toHaveTextContent('View all');
  });

  test('a workout of only cardio says so once', () => {
    const cardio = { name: 'Cardio Workout', total_sets: 0, total_volume: '0.00', cardio_duration_sec: 1800 };
    render(list([item(cardio), item({ ...cardio, workout_id: 2, comment_count: 1, latest_comment: latest })]));
    const [line, post] = screen.getAllByTestId('feed-item');
    for (const shown of [line, post]) {
      expect(shown).toHaveTextContent('30 min');
      expect(shown).not.toHaveTextContent('min cardio');
    }
  });
});

test('a line stays one after the viewer\'s own tap, whoever else the answer shows, and says a later failure; opened again it is a post', async () => {
  let fail;
  setReaction.mockReset();
  setReaction
    .mockResolvedValueOnce({ kudos_count: 2, reactions: { fire: 2 }, my_reaction: 'fire', reacted_by: [] })
    .mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }));
  const routine = item();
  const answered = { ...routine, kudos_count: 2, reactions: { fire: 2 }, my_reaction: 'fire' };
  const { rerender, unmount } = render(list([routine]));
  const react = screen.getByRole('button', { name: "React to noah's Legs Workout" });
  react.focus();
  await act(async () => { fireEvent.click(react); });
  await act(async () => { fireEvent.click(react); });
  rerender(list([answered])); // as the kept Feed does
  expect(react).toBeInTheDocument();
  expect(react).toHaveFocus();
  await act(async () => { fail(new Error('offline')); });
  expect(screen.getByRole('alert')).toHaveTextContent("Couldn't update your reaction");
  expect(screen.queryByTestId('people-line')).toBeNull();
  unmount();
  render(list([answered]));
  expect(screen.getByTestId('people-line')).toBeInTheDocument();
});

test('two moments of one week on different days have keys of their own', () => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  const moment = { crew_name: 'Iron', starts_on: '2026-12-07', trained_days: 3, target: 3 };
  render(list([], { moments: [{ ...moment, day: '2026-12-09' }, { ...moment, day: '2026-12-08' }] }));
  const sameKey = log.mock.calls.filter(([text]) => /same key/.test(text));
  log.mockRestore();
  expect(screen.getAllByRole('link')).toHaveLength(2);
  expect(sameKey).toEqual([]);
});

test('large text: lift and gain are capped by the screen\'s width, a long lift name without a number more so', () => {
  const { unmount } = render(list([item({ headline: RECORD })]));
  expect(screen.getByTestId('record-lift').parentElement).toHaveClass('text-[length:min(1rem,5vw)]');
  unmount();
  render(list([item({ headline: HIDDEN }), item({ workout_id: 2, headline: { ...HIDDEN, exercise_name: 'Wide Neutral Grip Pull Up', is_custom: true } })]));
  const [short, long] = screen.getAllByTestId('record-lift');
  expect(short).toHaveClass('text-[length:min(2rem,8.5vw)]');
  expect(long).toHaveClass('text-[length:min(1.5rem,6.5vw)]');
});

test.each([['the panel', 0], ['the header', 50]])('a double tap on %s of your own post opens the workout once: no reaction, no flame', (_, clientY) => {
  jest.useFakeTimers();
  setReaction.mockClear();
  const visited = new Set();
  const Where = () => { const { key, pathname } = useLocation(); visited.add(`${key} ${pathname}`); return <p>at {pathname}</p>; };
  render(<MemoryRouter><FeedList items={[item({ is_own: true, headline: RECORD })]} more={false} /><Where /></MemoryRouter>);
  const tap = () => fireEvent.click(workoutLink(), { detail: 1, clientX: 0, clientY });
  tap();
  expect(screen.getByText('at /')).toBeInTheDocument();
  act(() => { jest.advanceTimersByTime(150); });
  tap();
  expect(screen.queryByTestId('flame-pop')).toBeNull();
  act(() => { jest.advanceTimersByTime(2000); });
  expect(screen.getByText('at /friends/workouts/1')).toBeInTheDocument();
  expect(visited.size).toBe(2);
  expect(setReaction).not.toHaveBeenCalled();
  jest.useRealTimers();
});
