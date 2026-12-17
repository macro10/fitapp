import { commentLength, commentTime, newClientId, sendFailure, showAboveKeyboard } from '../comments';

test('length counts characters like the server: trimmed, an emoji is one', () => {
  expect(commentLength('  hi \n')).toBe(2);
  expect(commentLength('💪💪')).toBe(2);
});

test.each([
  ['2026-12-08T20:00:20', 'Just now'], // a server clock slightly ahead
  ['2026-12-08T19:59:30', 'Just now'],
  ['2026-12-08T19:55:00', '5 min ago'],
  ['2026-12-08T17:00:00', '3 h ago'],
  ['2026-12-07T21:00:00', '23 h ago'],
  ['2026-12-07T19:00:00', 'Yesterday'],
  ['2026-11-20T19:00:00', 'Nov 20'],
  ['nonsense', ''],
])('%s reads "%s"', (written, text) => {
  expect(commentTime(written, new Date(2026, 11, 8, 20))).toBe(text);
});

test('client ids are UUIDs and differ', () => {
  expect(newClientId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(newClientId()).not.toBe(newClientId());
});

test('failures: the server words 400 and 429, the rest is ours', () => {
  const answer = (status, error) => ({ response: { status, data: { error } } });
  expect(sendFailure(answer(429, { message: 'Slow down.' }))).toBe('Slow down.');
  expect(sendFailure(answer(400, { message: 'Invalid', fields: { text: ['Too long.'] } }))).toBe('Too long.');
  expect(sendFailure(answer(404, { message: 'Not found' }))).toMatch(/isn't available/);
  expect(sendFailure(new Error('offline'))).toBe("Couldn't send your comment. Try again.");
});

describe('showAboveKeyboard', () => {
  const at = (top, bottom) => ({ getBoundingClientRect: () => ({ top, bottom }) });
  let scrollBy;
  beforeEach(() => {
    scrollBy = jest.spyOn(window, 'scrollBy').mockImplementation(() => {});
    window.visualViewport = { offsetTop: 0, height: 400 };
  });
  afterEach(() => {
    delete window.visualViewport;
    scrollBy.mockRestore();
  });

  test('a field under the keyboard comes up', () => {
    showAboveKeyboard(at(500, 560), at(440, 490));
    expect(scrollBy).toHaveBeenCalledWith(0, 172);
  });
  test('a latest comment above the screen comes down', () => {
    showAboveKeyboard(at(80, 140), at(14, 70));
    expect(scrollBy).toHaveBeenCalledWith(0, -50);
  });
  test('a latest comment too tall to fit leaves the field in view', () => {
    showAboveKeyboard(at(328, 388), at(-500, 320));
    expect(scrollBy).not.toHaveBeenCalled();
  });
  test('nothing moves when both show', () => {
    showAboveKeyboard(at(300, 360), at(200, 290));
    expect(scrollBy).not.toHaveBeenCalled();
  });
});
