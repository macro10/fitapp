import { render, screen } from '@testing-library/react';
import AreaSetsChart, { chartFit, numberPlace } from '../charts/AreaSetsChart';

const weeks = [3, 3, 4.5, 5, 0, 6, 8, 10.5].map((sets, i) => ({ ends_on: `2025-11-${String(i + 1).padStart(2, '0')}`, sets }));

describe('numberPlace (em)', () => {
  const clear = (bar, usual) => {
    const { bottom } = numberPlace(bar, usual);
    return usual <= bottom || usual >= bottom + 1.25;
  };
  it('puts the number inside a tall bar and above a short one', () => {
    expect(numberPlace(8, null)).toMatchObject({ inside: true });
    expect(numberPlace(8, null).bottom).toBeLessThan(8 - 1.25);
    expect(numberPlace(0.5, null)).toEqual({ inside: false, bottom: 0.65 });
  });
  it('never lets the usual line cross a number, whatever the bar height', () => {
    for (let usual = 0.1; usual <= 8; usual += 0.1) {
      for (let bar = 0.15; bar <= 8; bar += 0.05) expect([bar, usual, clear(bar, usual)]).toEqual([bar, usual, true]);
    }
  });
  it('lifts the number of a short bar over a line just above it', () => {
    expect(numberPlace(1, 1.5)).toEqual({ inside: false, bottom: 1.65 });
  });
  it('goes above a bar it is too wide for, however tall, and still never across the line', () => {
    expect(numberPlace(8, null, false)).toEqual({ inside: false, bottom: 8.15 });
    expect(numberPlace(4, 4.5, false)).toEqual({ inside: false, bottom: 4.65 });
    for (let usual = 0.1; usual <= 8; usual += 0.1) {
      for (let bar = 0.15; bar <= 8; bar += 0.05) {
        const { inside, bottom } = numberPlace(bar, usual, false);
        expect([bar, usual, inside, usual <= bottom || usual >= bottom + 1.25]).toEqual([bar, usual, false, true]);
        expect(bottom + 1.25).toBeLessThanOrEqual(8 + 1.55);
      }
    }
  });
  it('stays within the room above the scale', () => {
    for (let bar = 0.15; bar <= 8; bar += 0.05) expect(numberPlace(bar, 8).bottom + 1.25).toBeLessThanOrEqual(8 + 1.55);
  });
});

describe('chartFit', () => {
  const numbers = weeks.map((week) => week.sets);
  it('shows everything when not measured or wide (390 px phone: 27 em)', () => {
    const all = numbers.map(() => true);
    expect(chartFit(null, numbers)).toEqual({ compact: false, middleDate: true, fits: all, shown: all });
    expect(chartFit(27, numbers, 12)).toEqual({ compact: false, middleDate: true, fits: all, shown: all });
  });
  it('keeps decimals on a 320 px phone at normal text (21 em), where they still fit', () => {
    expect(chartFit(21.3, numbers).compact).toBe(false);
  });
  it('at 200% text on 320 px (8 em): tighter columns, first and last date only', () => {
    expect(chartFit(8, numbers, 24)).toMatchObject({ compact: true, middleDate: false });
  });
  it('a number fits its bar only with 2 px to spare on each side', () => {
    // 27 em: columns of 2.79 em; "10.5" is 1.98 em wide
    expect(chartFit(27, numbers, 12).fits[7]).toBe(true);
    // 8 em at 24 px: columns of 0.71 em; "3" is 0.42 em, "11" 0.84 em
    const narrow = chartFit(8, [3, 3, 4, 5, 0, 6, 8, 11], 24);
    expect(narrow.fits[0]).toBe(true);
    expect(narrow.fits[7]).toBe(false);
    // "3" fits a 0.71 em column with 2 px each side at 24 px, not when 2 px is a quarter em
    expect(chartFit(8, [3, 3, 4, 5, 0, 6, 8, 3], 8).fits[7]).toBe(false);
  });
  it('shows every number while neighbours stay 6 px apart', () => {
    expect(chartFit(8, [3, 3, 4.5, 5, 0, 6, 8, 9], 24).shown).toEqual(numbers.map(() => true));
  });
  it('"8" and "10.5" 2 px apart: only the last bar and the tallest other clear of it', () => {
    expect(chartFit(8, [3, 3, 4.5, 5, 0, 6, 8, 10.5], 24).shown).toEqual([false, false, false, false, false, true, false, true]);
  });
  it('the tallest bar next to the last one would touch it: the tallest one clear of the last instead', () => {
    expect(chartFit(8, [3, 3, 4.5, 5, 10.5, 12.5, 13, 11], 24).shown)
      .toEqual([false, false, false, false, false, true, false, true]);
  });
  it('the tallest other is one whose number does not touch the last one', () => {
    expect(chartFit(8, [3, 3, 4.5, 5, 10.5, 11.5, 12.5, 10.5], 24).shown)
      .toEqual([false, false, false, false, false, true, false, true]);
  });
});

describe('AreaSetsChart', () => {
  it('names the usual as a whole number in a legend, away from the bars', () => {
    render(<AreaSetsChart weeks={weeks} usualSets={4.9} />);
    const chart = screen.getByRole('img');
    expect(chart).toHaveTextContent('usual 5');
    expect(chart).not.toHaveTextContent('4.9');
    expect(chart.querySelector('[data-usual-line]')).toBeEmptyDOMElement();
    expect(chart).toHaveTextContent('10.5'); // bars keep their real values
    expect(chart.querySelectorAll('[data-number]')).toHaveLength(8);
  });
  it('at 200% text on 320 px the bars keep their real values, the last number above its bar', () => {
    const width = jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(192);
    const style = jest.spyOn(window, 'getComputedStyle').mockReturnValue({ fontSize: '24px' });
    render(<AreaSetsChart weeks={weeks} usualSets={4.9} />);
    const numbers = [...screen.getByRole('img').querySelectorAll('[data-number]')];
    expect(numbers.map((number) => number.textContent)).toEqual(['6', '10.5']);
    expect(numbers[1]).toHaveAttribute('data-number', 'above');
    expect(numbers[1]).toHaveClass('text-foreground');
    width.mockRestore();
    style.mockRestore();
  });
  it('has no legend or line without a usual', () => {
    render(<AreaSetsChart weeks={weeks} usualSets={null} />);
    expect(screen.getByRole('img')).not.toHaveTextContent('usual');
    expect(document.querySelector('[data-usual-line]')).toBeNull();
  });
});

describe('numbers of neighbours keep 6 px between their boxes', () => {
  const width = 8 * 0.9 + 7 * 0.67; // columns 0.9 em wide, not compact: two-digit neighbours are 0.45 em apart
  const only = (...indexes) => Array.from({ length: 8 }, (_, i) => indexes.includes(i));

  test('7.2 px apart (16 px text): all shown', () => {
    expect(chartFit(width, [12, 12, 12, 12, 12, 12, 12, 12], 16).shown).toEqual(only(0, 1, 2, 3, 4, 5, 6, 7));
  });

  test('5.4 px apart (12 px text): only the last bar\'s number and the tallest other bar\'s', () => {
    expect(chartFit(width, [10, 11, 25, 12, 13, 14, 15, 16], 12).shown).toEqual(only(2, 7));
  });

  test("the other number is the tallest bar's that stays 6 px clear of the last one", () => {
    expect(chartFit(width, [10, 11, 12, 13, 14, 15, 99, 16], 12).shown).toEqual(only(5, 7));
  });

  test('one-digit numbers have room at the same size', () => {
    expect(chartFit(width, [1, 2, 3, 4, 5, 6, 7, 8], 12).shown).toEqual(only(0, 1, 2, 3, 4, 5, 6, 7));
  });
});
