import { act, render, screen } from '@testing-library/react';
import { useKeptData } from '../../hooks/useKeptData';
import { keepSteady } from '../steadyScroll';
import { setKept } from '../keptPages';

// jsdom has no layout: every row is 100 px high and the page is scrolled to `scrollY`
const ROW = 100;
const rows = () => [...document.querySelectorAll('li')];
let scrollY;

beforeEach(() => {
  scrollY = 200;
  Object.defineProperty(window, 'scrollY', { configurable: true, get: () => scrollY });
  window.scrollBy = jest.fn((x, y) => { scrollY += y; });
  document.elementFromPoint = (x, y) => rows()[Math.floor((y + scrollY) / ROW)] ?? null;
  jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
    return { top: rows().indexOf(this) * ROW - scrollY };
  });
});
afterEach(() => {
  jest.restoreAllMocks();
  delete window.scrollY;
  delete window.scrollBy;
  delete document.elementFromPoint;
});

function List({ fetch }) {
  const { data = [] } = useKeptData('list', fetch);
  return <ul>{data.map((name) => <li key={name}>{name}</li>)}</ul>;
}
const NAMES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'];
const refreshTo = async (names) => {
  setKept('list', NAMES);
  render(<List fetch={async () => names} />);
  await act(async () => {});
  expect(screen.getAllByRole('listitem')).toHaveLength(names.length);
};

test('a row added above by a quiet refresh does not move what is on screen', async () => {
  await refreshTo(['new', ...NAMES]);
  expect(window.scrollBy.mock.calls).toEqual([[0, ROW]]);
  expect(document.documentElement.style.overflowAnchor).toBe('');
});

test('a row removed above does not either', async () => {
  await refreshTo(NAMES.slice(1));
  expect(window.scrollBy.mock.calls).toEqual([[0, -ROW]]);
});

test('when the topmost visible row goes, the next one stays in place', async () => {
  await refreshTo(NAMES.filter((name) => name !== 'c'));
  expect(scrollY).toBe(100);
});

test('a row added below, or a page at the top, is not scrolled', async () => {
  await refreshTo([...NAMES, 'new']);
  scrollY = 0;
  const change = jest.fn();
  keepSteady(change);
  expect(change).toHaveBeenCalledTimes(1);
  expect(window.scrollBy).not.toHaveBeenCalled();
});
