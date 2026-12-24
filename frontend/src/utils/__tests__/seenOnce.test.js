import { rememberSeen, wasSeen } from '../seenOnce';
import { isSetupHidden, rememberSetupHidden } from '../habitGoal';

beforeEach(() => localStorage.clear());

test('remembered per name and per user', () => {
  expect(wasSeen('hint', 'ann')).toBe(false);
  rememberSeen('hint', 'ann');
  expect(wasSeen('hint', 'ann')).toBe(true);
  expect(wasSeen('hint', 'bob')).toBe(false);
  expect(wasSeen('other', 'ann')).toBe(false);
});

test('the Weekly goal setup card\'s "Not now" is the same mechanism, under its old key', () => {
  rememberSetupHidden('ann');
  expect(localStorage.getItem('habitGoalSetupHidden:ann')).toBe('1');
  expect(isSetupHidden('ann')).toBe(true);
  expect(wasSeen('habitGoalSetupHidden', 'ann')).toBe(true);
});

test('storage that throws: nothing counts as seen, remembering does nothing, neither throws', () => {
  const get = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
  const set = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
  try {
    expect(() => rememberSeen('hint', 'ann')).not.toThrow();
    expect(wasSeen('hint', 'ann')).toBe(false);
  } finally {
    get.mockRestore();
    set.mockRestore();
  }
});
