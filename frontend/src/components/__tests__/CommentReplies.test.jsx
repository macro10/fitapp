import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CommentsSection, OPEN_COMMENTS } from '../friends/Comments';
import { CommentList } from '../friends/CommentList';
import { FEED_KEY, commentsKey } from '../../utils/keptFriends';
import { clearKept, getKept, setKept } from '../../utils/keptPages';
import * as api from '../../api';

jest.mock('../../api', () => ({
  getComments: jest.fn(), postComment: jest.fn(), deleteComment: jest.fn(), likeComment: jest.fn(), unlikeComment: jest.fn(),
}));

const noah = { id: 2, username: 'Noah' };
const kim = { id: 3, username: 'Kim' };
const me = { id: 1, username: 'me' };
const comment = (id, user, text, extra = {}) => ({
  id, text, user, created_at: new Date().toISOString(), can_delete: user === me, is_friend: false,
  parent_id: null, reply_to: null, like_count: 0, liked_by_me: false, ...extra,
});
const LIST = [
  comment(1, noah, 'Nice work', { like_count: 2 }),
  comment(2, me, 'Second', { like_count: 1 }),
  comment(3, kim, 'Agreed', { parent_id: 1, reply_to: noah }),
  comment(4, me, 'Thanks', { parent_id: 1, reply_to: kim }),
  comment(5, kim, 'Hidden one', { parent_id: 1, reply_to: null }),
];

const settle = () => act(async () => {});
const open = async (props) => {
  render(<MemoryRouter><CommentsSection workoutId={9} ownerId={7} {...props} /></MemoryRouter>);
  await settle();
};
const button = (name) => screen.getByRole('button', { name });
const field = () => screen.getByRole('textbox');
const click = async (name) => { fireEvent.click(button(name)); await settle(); };
const type = (text) => fireEvent.change(field(), { target: { value: text } });
const replies = () => within(screen.getByRole('list', { name: 'Replies to Noah' })).getAllByRole('listitem');
const gone = { response: { status: 404, data: { error: { code: 'comment_gone', message: 'x' } } } };

beforeEach(() => {
  jest.resetAllMocks();
  clearKept();
  window.scrollBy = jest.fn();
  api.getComments.mockResolvedValue(LIST);
});

test('replies stand under their comment; the answered name only when it is not the comment\'s writer', async () => {
  await open();
  expect(replies().map((r) => r.querySelector('p').textContent)).toEqual(['Agreed', 'To Kim Thanks', 'Hidden one']);
  expect(screen.getByRole('list', { name: 'Comments' }).children).toHaveLength(2);
});

test('Reply names who is answered, focuses the field and adds the reply under its comment', async () => {
  api.postComment.mockResolvedValue(comment(6, me, 'Yes', { parent_id: 1, reply_to: noah }));
  await open();
  await click('Reply to Noah');
  expect(field()).toHaveFocus();
  expect(field()).toHaveAccessibleName('Write a reply to Noah');
  type('Yes');
  await click('Send');
  expect(api.postComment).toHaveBeenCalledWith(9, 'Yes', expect.any(String), 1);
  expect(replies()[3]).toHaveTextContent('Yes');
  expect(field()).toHaveAccessibleName('Write a comment');
  expect(screen.getByText('Reply sent')).toBeInTheDocument();
});

test('the x makes it a plain comment again, with the text; that is another attempt', async () => {
  api.postComment.mockRejectedValue(new Error('offline'));
  await open();
  await click('Reply to Noah');
  type('Yes');
  await click('Send');
  await click('Send');
  await click('Cancel reply');
  expect(field()).toHaveValue('Yes');
  await click('Send');
  const [first, second, third] = api.postComment.mock.calls;
  expect(second).toEqual(first);
  expect(third[3]).toBe(null);
  expect(third[2]).not.toBe(first[2]);
});

test('answering a comment that is gone says so and keeps the text', async () => {
  api.postComment.mockRejectedValue(gone);
  await open();
  api.getComments.mockResolvedValue([LIST[1]]);
  await click('Reply to Noah');
  type('Yes');
  await click('Send');
  expect(screen.getByRole('alert')).toHaveTextContent('That comment is gone.');
  expect(field()).toHaveValue('Yes');
  expect(button('Send')).toBeEnabled();
  expect(screen.queryByText('Nice work')).not.toBeInTheDocument();
});

test('a heart changes at once; taps are saved one by one', async () => {
  const answers = [];
  const wait = () => new Promise((resolve) => { answers.push(resolve); });
  api.likeComment.mockImplementation(wait);
  api.unlikeComment.mockImplementation(wait);
  await open();
  await click('Like comment by Noah, 2 likes');
  expect(button('Like comment by Noah, 3 likes')).toHaveAttribute('aria-pressed', 'true');
  await click('Like comment by Noah, 3 likes');
  expect(button('Like comment by Noah, 2 likes')).toHaveAttribute('aria-pressed', 'false');
  expect(api.unlikeComment).not.toHaveBeenCalled();
  await act(async () => answers[0]({ like_count: 3, liked_by_me: true }));
  expect(api.unlikeComment).toHaveBeenCalledWith(9, 1);
  await act(async () => answers[1]({ like_count: 2, liked_by_me: false }));
  expect(button('Like comment by Noah, 2 likes')).toHaveAttribute('aria-pressed', 'false');
  expect(api.likeComment).toHaveBeenCalledTimes(1);
});

test('a heart goes back when it cannot be saved', async () => {
  api.likeComment.mockRejectedValue(new Error('offline'));
  await open();
  await click('Like comment by Noah, 2 likes');
  expect(button('Like comment by Noah, 2 likes')).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByRole('alert')).toHaveTextContent("Couldn't save your like");
});

test('no heart on your own, only its count; on your own workout the others keep theirs', async () => {
  api.getComments.mockResolvedValue(LIST.map((c) => ({ ...c, can_delete: true })));
  await open({ ownerId: 1, isOwn: true });
  expect(screen.queryByRole('button', { name: /^Like comment by me/ })).not.toBeInTheDocument();
  expect(screen.getByText('1 like')).toBeInTheDocument();
  expect(button('Like comment by Noah, 2 likes')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Strong!' })).not.toBeInTheDocument();
});

test('a quick answer is sent at once, as a reply too; a retry does not double; hidden while typing', async () => {
  api.postComment.mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(comment(6, me, 'Strong!', { parent_id: 1, reply_to: noah }));
  await open();
  await click('Reply to Noah');
  await click('Strong!');
  await click('Strong!');
  const [first, second] = api.postComment.mock.calls;
  expect(first).toEqual([9, 'Strong!', expect.any(String), 1]);
  expect(second).toEqual(first);
  expect(replies()[3]).toHaveTextContent('Strong!');
  expect(screen.queryByRole('button', { name: 'Cancel reply' })).not.toBeInTheDocument();
  type('H');
  expect(screen.queryByRole('button', { name: 'Strong!' })).not.toBeInTheDocument();
});

test('deleting a comment with replies says so, takes them along and keeps the Feed\'s count right', async () => {
  api.getComments.mockResolvedValue(LIST.map((c) => ({ ...c, can_delete: true })));
  api.deleteComment.mockResolvedValue();
  setKept(FEED_KEY, { items: [{ workout_id: 9, comment_count: 5, latest_comment: LIST[4] }] });
  await open({ ownerId: 1, isOwn: true });
  await click('Delete comment by Noah');
  expect(screen.getByText(/Its replies are removed too\./)).toBeInTheDocument();
  await click('Delete');
  expect(getKept(commentsKey(9)).map((c) => c.id)).toEqual([2]);
  expect(getKept(FEED_KEY).items[0]).toMatchObject({ comment_count: 1, latest_comment: { id: 2 } });
});

test('an older server: plain comments without hearts and Reply', async () => {
  api.getComments.mockResolvedValue([{ id: 1, user: noah, text: 'Nice work', created_at: LIST[0].created_at, can_delete: false }]);
  await open();
  expect(screen.getByText('Nice work')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^(Like|Reply)/ })).not.toBeInTheDocument();
});

describe('review fixes', () => {
  afterEach(() => jest.restoreAllMocks());
  const THREAD = [
    comment(1, noah, 'Nice work', { can_delete: true, like_count: 2 }),
    comment(3, kim, 'Agreed', { parent_id: 1, reply_to: noah, can_delete: true }),
    comment(2, me, 'Second'),
  ];
  const remove = async (name) => { await click(`Delete comment by ${name}`); await click('Delete'); };

  test('a late answer to an earlier comment leaves the newer attempt its id', async () => {
    let answerFirst;
    api.postComment
      .mockReturnValueOnce(new Promise((resolve) => { answerFirst = resolve; }))
      .mockRejectedValueOnce(new Error('answer lost'))
      .mockResolvedValueOnce(comment(21, me, 'B'));
    await open();
    type('A');
    await click('Send');
    cleanup();
    await open();
    type('B');
    await click('Send');
    await act(async () => answerFirst(comment(20, me, 'A')));
    expect(field()).toHaveValue('B');
    await click('Send');
    const ids = api.postComment.mock.calls.map((call) => call[2]);
    expect(ids).toHaveLength(3);
    expect(ids[2]).toBe(ids[1]);
    expect(ids[1]).not.toBe(ids[0]);
  });

  test.each(['Kim', 'Noah'])('deleting the comment by %s ends the reply to Kim under it, not the text', async (name) => {
    api.getComments.mockResolvedValue(THREAD);
    api.deleteComment.mockResolvedValue();
    await open();
    await click('Reply to Kim');
    type('Hi');
    await remove(name);
    expect(field()).toHaveAccessibleName('Write a comment');
    expect(field()).toHaveValue('Hi');
  });

  test('deleting another comment keeps the reply', async () => {
    api.getComments.mockResolvedValue(THREAD);
    api.deleteComment.mockResolvedValue();
    await open();
    await click('Reply to Noah');
    await remove('Kim');
    expect(field()).toHaveAccessibleName('Write a reply to Noah');
  });

  test('a reply to a thread that is gone takes the whole thread away', async () => {
    api.getComments.mockResolvedValueOnce(THREAD).mockResolvedValue([THREAD[2]]);
    api.postComment.mockRejectedValue(gone);
    await open();
    await click('Reply to Kim');
    type('Hi');
    await click('Send');
    expect(screen.queryByText('Nice work')).toBeNull();
    expect(screen.getByText('Second')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('That comment is gone.');
    expect(field()).toHaveValue('Hi');
  });

  test('a heart on a comment that is gone reloads the list instead of asking to try again', async () => {
    api.getComments.mockResolvedValueOnce(LIST).mockResolvedValue([THREAD[2]]);
    api.likeComment.mockRejectedValue({ response: { status: 404 } });
    await open();
    await click('Like comment by Noah, 2 likes');
    expect(api.getComments).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Nice work')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Comments' })).toHaveFocus();
  });

  describe('scrolling', () => {
    let resized;
    const RealObserver = global.ResizeObserver;
    beforeEach(() => {
      resized = [];
      global.ResizeObserver = class {
        constructor(callback) { resized.push(callback); }
        observe() {}
        unobserve() {}
        disconnect() {}
      };
      // The field is below the window, the new reply above it
      jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
        const [top, bottom] = this.matches('li li') && this.textContent.includes('Yes') ? [-300, -250]
          : this.matches('form') ? [900, 950] : [800, 850];
        return { top, bottom, left: 0, right: 0, width: 0, height: bottom - top };
      });
    });
    afterEach(() => { global.ResizeObserver = RealObserver; });
    const resize = () => act(() => resized.forEach((callback) => callback([])));
    const FIELD = [0, 950 - (window.innerHeight - 12)];

    test('a sent reply is scrolled into view and stays there until the field is used', async () => {
      api.postComment.mockResolvedValue(comment(6, me, 'Yes', { parent_id: 1, reply_to: noah }));
      await open();
      await click('Reply to Noah');
      type('Yes');
      await click('Send');
      expect(window.scrollBy).toHaveBeenLastCalledWith(0, -364);
      resize(); // "Reply to" left the field
      expect(window.scrollBy).toHaveBeenLastCalledWith(0, -364);
      type('More');
      resize();
      expect(window.scrollBy).toHaveBeenLastCalledWith(...FIELD);
    });

    test('a sent comment shows the field with it', async () => {
      api.postComment.mockResolvedValue(comment(6, me, 'Yes'));
      await open();
      act(() => field().focus());
      type('Yes');
      await click('Send');
      expect(window.scrollBy).toHaveBeenLastCalledWith(...FIELD);
    });

    test('the list on its own: no location state, no window scrolling, the field where it is put', async () => {
      const scrollTo = jest.fn();
      const list = (start) => (
        <MemoryRouter initialEntries={[{ pathname: '/', state: OPEN_COMMENTS }]}>
          <CommentList workoutId={9} ownerId={7} start={start} scrollTo={scrollTo}>
            {(parts) => <><div>{parts.list}</div><footer data-testid="foot">{parts.field}</footer></>}
          </CommentList>
        </MemoryRouter>
      );
      render(list(null));
      await settle();
      expect(document.body).toHaveFocus();
      expect(within(screen.getByTestId('foot')).getByRole('textbox')).toBe(field());
      cleanup();
      render(list('write'));
      await settle();
      expect(field()).toHaveFocus();
      expect(scrollTo).toHaveBeenCalledWith(field().form, expect.any(HTMLLIElement));
      expect(window.scrollBy).not.toHaveBeenCalled();
    });
  });

  test('what is typed has its own direction', async () => {
    await open();
    expect(field()).toHaveAttribute('dir', 'auto');
  });

  test('a second delete in a row is announced again', async () => {
    let finish;
    api.getComments.mockResolvedValue(THREAD);
    api.deleteComment.mockResolvedValueOnce().mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    await open();
    await remove('Kim');
    expect(screen.getByRole('status')).toHaveTextContent('Comment deleted');
    await remove('Noah');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    await act(async () => finish());
    expect(screen.getByRole('status')).toHaveTextContent('Comment deleted');
  });
});
