import { useSyncExternalStore } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { PostActions } from '../friends/PostActions';
import { useReactions } from '../friends/Reactions';
import { FEED_KEY } from '../../utils/keptFriends';
import { clearKept, getKept, setKept, subscribeKept } from '../../utils/keptPages';
import * as api from '../../api';

jest.mock('../../api', () => ({
  getComments: jest.fn(), postComment: jest.fn(), deleteComment: jest.fn(), getFeedWorkout: jest.fn(),
}));

const ging = { id: 2, username: 'Ging' };
const me = { id: 1, username: 'me' };
const comment = (id, text, extra = {}) => ({
  id, text, user: ging, created_at: `2026-12-08T16:0${id}:00Z`, can_delete: false, parent_id: null, is_friend: true, ...extra,
});
const two = [comment(1, 'Nice work'), comment(2, 'Strong one')];
const settle = () => act(async () => {});

function Post({ item }) {
  const { pathname } = useLocation();
  return <><p>at {pathname}</p><PostActions item={item} reactions={useReactions(item.workout_id, item)} /></>;
}
function Feed() {
  const feed = useSyncExternalStore(subscribeKept, () => getKept(FEED_KEY));
  return feed ? <Post item={feed.items[0]} /> : null; // none once the test is over
}
const show = (comments, extra = {}) => {
  const item = {
    workout_id: 9, name: 'Chest Workout', user: ging, is_own: false, reactions: {}, my_reaction: null, kudos_count: 0,
    comment_count: comments.length, latest_comment: comments[comments.length - 1] ?? null, ...extra,
  };
  setKept(FEED_KEY, { items: [item] });
  api.getComments.mockResolvedValue(comments);
  return render(<MemoryRouter><Feed /></MemoryRouter>);
};
const button = () => screen.getByRole('button', { name: /^Comment on / });
const press = (element) => {
  element.focus();
  fireEvent.click(element);
};
const sheet = () => screen.getByRole('dialog', { name: 'Comments' });
const field = () => within(sheet()).getByRole('textbox');
const close = async () => {
  fireEvent.click(within(sheet()).getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
};

beforeEach(() => {
  jest.resetAllMocks();
  clearKept();
  window.scrollBy = jest.fn();
  window.scrollTo = jest.fn();
});

test('opens over the post, loads only then, and gives the focus back without moving the page', async () => {
  show(two);
  await settle();
  expect(api.getComments).not.toHaveBeenCalled();
  expect(button()).toHaveTextContent(/^2$/);
  press(button());
  expect(within(sheet()).getByRole('status', { name: 'Loading comments' })).toBeInTheDocument();
  expect(await within(sheet()).findByText('Nice work')).toBeInTheDocument();
  expect(api.getComments).toHaveBeenCalledTimes(1);
  expect(screen.getByText('at /')).toBeInTheDocument();
  expect(within(sheet()).getByRole('heading', { name: 'Comments' })).toHaveFocus(); // no keyboard
  expect(within(sheet()).queryByRole('link')).not.toBeInTheDocument();
  await close();
  expect(button()).toHaveFocus();
  expect(window.scrollBy).not.toHaveBeenCalled();
  expect(window.scrollTo).not.toHaveBeenCalled();
});

test('the latest comment opens the same sheet', async () => {
  show(two);
  press(screen.getByTestId('latest-comment'));
  await within(sheet()).findByText('Nice work');
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  expect(field()).not.toHaveFocus();
  fireEvent.keyDown(sheet(), { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(screen.getByTestId('latest-comment')).toHaveFocus();
});

test('none yet: the field has the focus', async () => {
  show([]);
  expect(button()).toHaveTextContent(/^$/);
  press(button());
  expect(field()).toHaveFocus();
  expect(await within(sheet()).findByText('No comments yet. Be the first.')).toBeInTheDocument();
});

test('none yet on your own', async () => {
  show([], { is_own: true });
  press(button());
  expect(await within(sheet()).findByText('No comments yet.')).toBeInTheDocument();
  expect(within(sheet()).queryByRole('group', { name: 'Quick answers' })).not.toBeInTheDocument();
});

test('after sending, the post has the new count and comment', async () => {
  show(two);
  press(button());
  await within(sheet()).findByText('Nice work');
  api.postComment.mockResolvedValue(comment(3, 'Strong!', { user: me }));
  fireEvent.click(within(sheet()).getByRole('button', { name: 'Strong!' }));
  await settle();
  await close();
  expect(button()).toHaveTextContent(/^3$/);
  expect(screen.getByTestId('latest-comment')).toHaveTextContent('me: Strong! View all 3 comments');
});

test('comments that came since the Feed loaded reach the post', async () => {
  show(two);
  api.getComments.mockResolvedValue([...two, comment(3, 'Late one')]);
  press(button());
  await within(sheet()).findByText('Late one');
  await close();
  expect(button()).toHaveTextContent(/^3$/);
  expect(screen.getByTestId('latest-comment')).toHaveTextContent('Late one');
});

test('a workout that is gone', async () => {
  show(two);
  api.getComments.mockRejectedValue({ response: { status: 404 } });
  press(button());
  expect(await within(sheet()).findByText('Workout not available')).toBeInTheDocument();
  expect(within(sheet()).queryByRole('textbox')).not.toBeInTheDocument();
});

test('a failed load can be retried', async () => {
  show(two);
  api.getComments.mockRejectedValueOnce(new Error('offline'));
  press(button());
  fireEvent.click(await within(sheet()).findByRole('button', { name: 'Retry loading comments' }));
  expect(await within(sheet()).findByText('Nice work')).toBeInTheDocument();
});

describe('with the keyboard', () => {
  let viewport;
  beforeEach(() => {
    viewport = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0, scale: 1 });
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
  });
  afterEach(() => { delete window.visualViewport; });

  test('the sheet stands on it', async () => {
    show(two);
    press(button());
    await within(sheet()).findByText('Nice work');
    act(() => {
      viewport.height = window.innerHeight - 300;
      viewport.dispatchEvent(new Event('resize'));
    });
    expect(sheet().style.bottom).toBe('300px');
    expect(parseInt(sheet().style.maxHeight, 10)).toBeLessThanOrEqual(window.innerHeight - 300);
  });

  test('only the list scrolls: to the newest comment, or to the one being answered', async () => {
    show(two);
    press(button());
    await within(sheet()).findByText('Nice work');
    const list = screen.getByTestId('comments-scroll');
    const at = (element, top, bottom) => { element.getBoundingClientRect = () => ({ top, bottom }); };
    const [first, last] = within(sheet()).getAllByRole('listitem');
    at(list, 100, 300);
    at(first, 20, 80);
    at(last, 350, 400);
    act(() => field().focus());
    expect(list.scrollTop).toBe(108); // the last one's end, and 8 px of air
    list.scrollTop = 200;
    act(() => screen.getByRole('heading', { name: 'Comments' }).focus());
    fireEvent.click(within(first).getByRole('button', { name: 'Reply to Ging' }));
    expect(list.scrollTop).toBe(112);
    expect(window.scrollBy).not.toHaveBeenCalled();
  });
});
