import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { CommentsSection, OPEN_COMMENTS } from '../friends/Comments';
import { FEED_KEY, commentsKey } from '../../utils/keptFriends';
import { clearKept, getKept, setKept } from '../../utils/keptPages';
import { afterSlide } from '../../utils/pageMotion';
import * as api from '../../api';

jest.mock('../../api', () => ({ getComments: jest.fn(), postComment: jest.fn(), deleteComment: jest.fn() }));

jest.mock('../../utils/pageMotion', () => ({ ...jest.requireActual('../../utils/pageMotion'), afterSlide: jest.fn() }));

const ging = { id: 2, username: 'Ging' };
const me = { id: 1, username: 'me' };
const comment = (id, text, extra = {}) => ({
  id, text, user: ging, created_at: new Date().toISOString(), can_delete: false, ...extra,
});
const never = () => new Promise(() => {});

const open = () => render(<MemoryRouter><CommentsSection workoutId={9} /></MemoryRouter>);
const field = () => screen.getByRole('textbox', { name: 'Write a comment' });
const sendButton = () => screen.getByRole('button', { name: /^Send(ing…)?$/ });
const type = (text) => fireEvent.change(field(), { target: { value: text } });
const rows = () => within(screen.getByRole('list', { name: 'Comments' })).getAllByRole('listitem');
const settle = () => act(async () => {});

beforeEach(() => {
  jest.resetAllMocks();
  clearKept();
  window.scrollBy = jest.fn();
  api.getComments.mockResolvedValue([comment(1, 'Nice work'), comment(2, 'One\nTwo <b>x</b>', { user: me, can_delete: true })]);
});

test('lists them oldest first as plain text; delete only where allowed', async () => {
  open();
  expect(screen.getByRole('status', { name: 'Loading comments' })).toBeInTheDocument();
  await screen.findByText('Nice work');
  expect(rows()[0]).toHaveTextContent('GingJust nowNice work');
  expect(rows()[1].querySelector('p').textContent).toBe('One\nTwo <b>x</b>');
  expect(screen.getAllByRole('button', { name: /^Delete comment/ })).toHaveLength(1);
});

test('none yet', async () => {
  api.getComments.mockResolvedValue([]);
  open();
  expect(await screen.findByText('No comments yet.')).toBeInTheDocument();
});

test('a failed load has its own Retry and still lets you write', async () => {
  api.getComments.mockRejectedValueOnce(new Error('offline'));
  open();
  const retry = await screen.findByRole('button', { name: 'Retry loading comments' });
  expect(field()).toBeInTheDocument();
  fireEvent.click(retry);
  expect(await screen.findByText('Nice work')).toBeInTheDocument();
});

test('an older server without comments shows no section', async () => {
  api.getComments.mockRejectedValue({ response: { status: 404 } });
  open();
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Comments' })).not.toBeInTheDocument());
});

test('counter from 160 characters; over 200 or only spaces cannot be sent', async () => {
  open();
  await settle();
  expect(sendButton()).toBeDisabled();
  type('   ');
  expect(sendButton()).toBeDisabled();
  type('a'.repeat(159));
  expect(screen.queryByText(/\/200/)).not.toBeInTheDocument();
  type('💪'.repeat(200));
  expect(screen.getByText(/200\/200/)).toBeInTheDocument();
  expect(sendButton()).toBeEnabled();
  type('a'.repeat(201));
  expect(sendButton()).toBeDisabled();
});

test('sends, shows it once the server has it, empties the field, keeps the focus and says so', async () => {
  let answer;
  api.postComment.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
  open();
  await screen.findByText('Nice work');
  field().focus();
  type(' Great \n');
  fireEvent.keyDown(field(), { key: 'Enter' });
  expect(api.postComment).not.toHaveBeenCalled();
  fireEvent.keyDown(field(), { key: 'Enter', ctrlKey: true });
  expect(api.postComment).toHaveBeenCalledWith(9, 'Great', expect.stringMatching(/^[0-9a-f-]{36}$/), null);
  expect(sendButton()).toHaveAccessibleName('Sending…');
  fireEvent.click(sendButton());
  expect(api.postComment).toHaveBeenCalledTimes(1);
  expect(rows()).toHaveLength(2);

  await act(async () => answer(comment(3, 'Great', { user: me, can_delete: true })));
  expect(rows()[2]).toHaveTextContent('Great');
  expect(field()).toHaveValue('');
  expect(field()).toHaveFocus();
  expect(screen.getByText('Comment sent')).toHaveAttribute('role', 'status');
});

test('a failed send keeps the text; the retry has the same id, another text a new one', async () => {
  api.postComment.mockRejectedValue(new Error('offline'));
  open();
  await settle();
  const submit = async () => {
    fireEvent.click(sendButton());
    await settle();
    return api.postComment.mock.calls[api.postComment.mock.calls.length - 1][2];
  };
  type('Great');
  const first = await submit();
  expect(screen.getByRole('alert')).toHaveTextContent("Couldn't send your comment. Try again.");
  expect(field()).toHaveValue('Great');
  expect(await submit()).toBe(first);
  type('Great!');
  expect(await submit()).not.toBe(first);
});

test('too many: the server says it', async () => {
  api.postComment.mockRejectedValue({ response: { status: 429, data: { error: { message: 'Try again in a minute.' } } } });
  open();
  await settle();
  type('Great');
  fireEvent.click(sendButton());
  expect(await screen.findByRole('alert')).toHaveTextContent('Try again in a minute.');
});

test('what was typed, and its id, survive leaving the page but not a logout', async () => {
  api.postComment.mockRejectedValue(new Error('offline'));
  const { unmount } = open();
  await settle();
  type('Great');
  fireEvent.click(sendButton());
  await settle();
  unmount();
  const again = open();
  expect(field()).toHaveValue('Great');
  fireEvent.click(sendButton());
  await settle();
  expect(api.postComment.mock.calls[1][2]).toBe(api.postComment.mock.calls[0][2]);
  again.unmount();
  clearKept();
  open();
  expect(field()).toHaveValue('');
  await settle();
});

test('what is typed while sending stays', async () => {
  let answer;
  api.postComment.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
  open();
  await settle();
  type('Great');
  fireEvent.click(sendButton());
  type('Great, and');
  await act(async () => answer(comment(3, 'Great')));
  expect(field()).toHaveValue('Great, and');
});

test('after a failed load, a sent comment loads the list', async () => {
  api.getComments.mockRejectedValueOnce(new Error('offline')).mockResolvedValue([comment(3, 'Great')]);
  api.postComment.mockResolvedValue(comment(3, 'Great'));
  open();
  await screen.findByRole('button', { name: 'Retry loading comments' });
  type('Great');
  fireEvent.click(sendButton());
  await waitFor(() => expect(rows()).toHaveLength(1));
});

test('an answer after a logout changes nothing', async () => {
  let answer;
  api.postComment.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
  const { unmount } = open();
  await settle();
  type('Great');
  fireEvent.click(sendButton());
  unmount();
  clearKept();
  setKept(commentsKey(9), []);
  await act(async () => answer(comment(3, 'Great')));
  expect(getKept(commentsKey(9))).toEqual([]);
});

const confirmDelete = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Delete comment by me' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
  await settle();
};

test.each([['deleted', undefined], ['already gone', { response: { status: 404 } }]])(
  'a comment %s goes after the confirm; focus lands on the heading and the Feed knows', async (_, failure) => {
    if (failure) api.deleteComment.mockRejectedValue(failure);
    else api.deleteComment.mockResolvedValue(undefined);
    setKept(FEED_KEY, { items: [{ workout_id: 9, comment_count: 2, latest_comment: {} }] });
    open();
    await screen.findByText('Nice work');
    fireEvent.click(screen.getByRole('button', { name: 'Delete comment by me' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(api.deleteComment).not.toHaveBeenCalled();
    await confirmDelete();
    expect(api.deleteComment).toHaveBeenCalledWith(9, 2);
    expect(rows()).toHaveLength(1);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Comments' })).toHaveFocus());
    expect(getKept(FEED_KEY).items[0]).toMatchObject({ comment_count: 1, latest_comment: { text: 'Nice work' } });
  }
);

test('a failed delete says so and the comment stays', async () => {
  api.deleteComment.mockRejectedValue(new Error('offline'));
  open();
  await screen.findByText('Nice work');
  await confirmDelete();
  expect(screen.getByRole('alert')).toHaveTextContent("Couldn't delete the comment. Try again.");
  expect(rows()).toHaveLength(2);
});

describe('an answer that comes after leaving the page', () => {
  let answer;
  const leaveWhileSending = async () => {
    api.postComment.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
    const page = open();
    await settle();
    type('Great');
    fireEvent.click(sendButton());
    page.unmount();
  };

  test('empties the field of the page opened since', async () => {
    await leaveWhileSending();
    open();
    await settle();
    await act(async () => answer(comment(3, 'Great', { user: me })));
    expect(rows()).toHaveLength(3);
    expect(field()).toHaveValue('');
  });

  test('keeps what was typed since, also after another back', async () => {
    await leaveWhileSending();
    const page = open();
    await settle();
    type('Something new');
    await act(async () => answer(comment(3, 'Great', { user: me })));
    expect(field()).toHaveValue('Something new');
    page.unmount();
    open();
    expect(field()).toHaveValue('Something new');
  });
});

test('the same words sent again on purpose are a new comment', async () => {
  let answer;
  api.postComment.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
  api.postComment.mockResolvedValue(comment(4, 'Great', { user: me }));
  open();
  await settle();
  type('Great');
  fireEvent.click(sendButton());
  type('Great 2');
  await act(async () => answer(comment(3, 'Great', { user: me })));
  type('Great');
  fireEvent.click(sendButton());
  await settle();
  const [first, second] = api.postComment.mock.calls;
  expect(second[2]).not.toBe(first[2]);
});

test('only a friend\'s name opens their page: not a stranger\'s, not your own', async () => {
  api.getComments.mockResolvedValue([
    comment(1, 'Nice work', { is_friend: true }),
    comment(2, 'Strong', { user: { id: 3, username: 'ana' }, is_friend: false }),
    comment(3, 'Thanks', { user: me, is_friend: false, can_delete: true }),
  ]);
  open();
  await screen.findByText('Nice work');
  expect(screen.getAllByRole('link')).toHaveLength(1);
  expect(within(rows()[0]).getByRole('link', { name: 'Ging' })).toHaveAttribute('href', '/friends/people/2');
});

test('opened at the comments, the page scrolls to them only after the slide, and not once it is left', async () => {
  const cancel = jest.fn();
  const scrolled = [];
  const original = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function scrollIntoView(options) { scrolled.push([this, options]); };
  afterSlide.mockReturnValue(cancel);
  const { unmount } = render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<Link to="/w" state={OPEN_COMMENTS}>go</Link>} />
        <Route path="/w" element={<CommentsSection workoutId={9} />} />
      </Routes>
    </MemoryRouter>
  );
  fireEvent.click(screen.getByText('go'));
  await screen.findByText('Nice work');
  expect(afterSlide).toHaveBeenCalledTimes(1);
  expect(scrolled).toEqual([]);
  act(() => afterSlide.mock.calls[0][0]());
  expect(scrolled).toEqual([[screen.getByRole('region', { name: 'Comments' }), { block: 'start' }]]);
  unmount();
  expect(cancel).toHaveBeenCalledTimes(1);
  Element.prototype.scrollIntoView = original;
});

describe('an answer older than a send or delete leaves the Feed post alone', () => {
  const old = [comment(1, 'Nice work'), comment(2, 'Mine', { user: me, can_delete: true })];
  const great = comment(3, 'Great', { user: me, can_delete: true });
  const post = () => getKept(FEED_KEY).items[0];
  const deferred = () => {
    let resolve;
    const promise = new Promise((r) => { resolve = r; });
    return { promise, resolve };
  };
  const send = async () => {
    api.postComment.mockResolvedValue(great);
    type('Great');
    fireEvent.click(sendButton());
    await settle();
  };
  let first;

  beforeEach(() => {
    first = deferred();
    api.getComments.mockReset();
    api.getComments.mockReturnValueOnce(first.promise);
    setKept(FEED_KEY, { items: [{ workout_id: 9, comment_count: 2, latest_comment: old[1] }] });
  });

  test('sent during the first load', async () => {
    const second = deferred();
    api.getComments.mockReturnValueOnce(second.promise);
    open();
    await send();
    expect(post()).toMatchObject({ comment_count: 3, latest_comment: great });
    await act(async () => first.resolve(old));
    expect(post()).toMatchObject({ comment_count: 3, latest_comment: great });
    expect(getKept(commentsKey(9))).toBeUndefined();
    await act(async () => second.resolve([...old, great]));
    expect(rows()).toHaveLength(3);
    expect(post()).toMatchObject({ comment_count: 3, latest_comment: great });
  });

  test('sent during a reload, closed before the old answer', async () => {
    setKept(commentsKey(9), old);
    const { unmount } = open();
    await send();
    unmount();
    await act(async () => first.resolve(old));
    expect(post()).toMatchObject({ comment_count: 3, latest_comment: great });
    expect(getKept(commentsKey(9))).toHaveLength(3);
  });

  test('deleted during a reload, closed before the old answer', async () => {
    api.deleteComment.mockResolvedValue();
    setKept(commentsKey(9), old);
    const { unmount } = open();
    fireEvent.click(screen.getByRole('button', { name: /^Delete comment/ }));
    fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: /^Delete/ }));
    await settle();
    expect(post()).toMatchObject({ comment_count: 1, latest_comment: old[0] });
    unmount();
    await act(async () => first.resolve(old));
    expect(post()).toMatchObject({ comment_count: 1, latest_comment: old[0] });
  });
});
