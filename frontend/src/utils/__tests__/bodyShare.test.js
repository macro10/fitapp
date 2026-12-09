import { shareCaption } from '../bodyShare';

test('captions at their steps', () => {
  expect(shareCaption(30)).toBe('like leg raises');
  expect(shareCaption(50)).toBe('like sit-ups');
  expect(shareCaption(70)).toBe('like push-ups');
  expect(shareCaption(90)).toBe('like squats');
  expect(shareCaption(100)).toBe('like pull-ups');
});

test('other steps take the nearest lower caption, none below 30', () => {
  expect(shareCaption(40)).toBe('like leg raises');
  expect(shareCaption(60)).toBe('like sit-ups');
  expect(shareCaption(80)).toBe('like push-ups');
  expect(shareCaption(10)).toBe('');
  expect(shareCaption(20)).toBe('');
  expect(shareCaption(null)).toBe('');
  expect(shareCaption(undefined)).toBe('');
});
