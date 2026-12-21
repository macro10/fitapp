import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import Layout from '../Layout';
import { ScrollKeeper } from '../../contexts/NavigationContext';

jest.mock('../../api', () => ({
  getSocialBadge: async () => ({ incoming_requests: 0, new_kudos: 0 }),
  markSocialSeen: async () => undefined,
}));

let go;
function Where() {
  go = useNavigate();
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}

const open = (initialEntries = ['/']) => render(
  <MemoryRouter initialEntries={initialEntries}>
    <Where />
    <Routes>
      <Route path="/" element={<Layout />}>
        <Route index element={null} />
        <Route path="analytics" element={null} />
        <Route path="friends" element={null} />
      </Route>
      <Route path="*" element={null} />
    </Routes>
    <ScrollKeeper />
  </MemoryRouter>
);
const visit = (...args) => act(async () => { go(...args); });
const tap = (name) => act(async () => { fireEvent.click(screen.getByRole('link', { name })); });
const where = () => screen.getByTestId('where').textContent;

beforeEach(() => {
  window.scrollY = 0;
  window.scrollTo = jest.fn((x, y) => { window.scrollY = typeof x === 'object' ? x.top : y; });
});
afterEach(() => jest.restoreAllMocks());

test('back shows the page where it was left; a newly opened page starts at the top', async () => {
  open(['/workouts/1']);
  expect(window.history.scrollRestoration).toBe('manual');
  window.scrollY = 640;
  await visit('/exercises/5');
  expect(window.scrollY).toBe(0);
  window.scrollY = 200;
  await visit(-1);
  expect(window.scrollY).toBe(640);
  await visit('/exercises/5');
  expect(window.scrollY).toBe(0);
});

test('left more than 30 minutes ago: starts at the top', async () => {
  const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
  open(['/workouts/1']);
  window.scrollY = 640;
  await visit('/exercises/5');
  now.mockReturnValue(1_000_000 + 31 * 60 * 1000);
  await visit(-1);
  expect(window.scrollY).toBe(0);
});

test('an entry of the same page (an open sheet) leaves the scroll alone, both ways', async () => {
  open(['/workouts/1?a=1']);
  window.scrollY = 640;
  await visit('/workouts/1?a=1', { state: { layer: 'menu' } });
  await visit(-1);
  expect(window.scrollTo).not.toHaveBeenCalled();
});

test('back from a tab goes Home, however the tabs were switched, and tabs keep their place', async () => {
  open(['/before', '/']);
  window.scrollY = 300;
  await tap('Progress');
  expect(window.scrollY).toBe(0);
  window.scrollY = 150;
  await tap('Friends');
  await tap('Progress');
  expect(window.scrollY).toBe(150);
  await visit(-1);
  expect(where()).toBe('/');
  expect(window.scrollY).toBe(300);
});

test('tapping Home returns to the entry below, so back from there leaves the tabs', async () => {
  open(['/before', '/']);
  await tap('Progress');
  await tap('Friends');
  await tap('Home');
  expect(where()).toBe('/');
  await visit(-1);
  expect(where()).toBe('/before');
});

test('Progress opened directly: Home works and back leaves as usual', async () => {
  open(['/before', '/analytics']);
  await tap('Friends');
  await tap('Home');
  expect(where()).toBe('/');
  await visit(-1);
  expect(where()).toBe('/before');
});

test.each([[false, 'smooth'], [true, 'auto']])('tapping the current tab scrolls up (Reduce Motion: %s)', async (calm, behavior) => {
  jest.spyOn(window, 'matchMedia').mockReturnValue({ matches: calm });
  open(['/before', '/analytics']);
  window.scrollY = 500;
  await tap('Progress');
  expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior });
  await visit(-1);
  expect(where()).toBe('/before');
});
