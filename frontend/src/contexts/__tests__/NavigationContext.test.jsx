import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { NavigationProvider, useNav, useScreenState, useLastTab } from '../NavigationContext';
import { parentOf } from '../../utils/navParents';

let nav;
let lastTab;
function Probe() {
  nav = useNav();
  lastTab = useLastTab();
  const { pathname } = useLocation();
  return <p data-testid="where">{pathname}</p>;
}

function Segments() {
  const [range, setRange] = useScreenState('range', '3M');
  return <button type="button" onClick={() => setRange('6M')}>range {range}</button>;
}

const open = (initialEntries, { seed = true } = {}) => render(
  <MemoryRouter initialEntries={initialEntries} initialIndex={initialEntries.length - 1}>
    <NavigationProvider seed={seed}>
      <Probe />
      <Routes>
        <Route path="/a" element={<Segments />} />
        <Route path="*" element={null} />
      </Routes>
    </NavigationProvider>
  </MemoryRouter>
);
const run = (fn) => act(async () => { fn(); });
const where = () => screen.getByTestId('where').textContent;

beforeEach(() => {
  sessionStorage.clear();
  window.scrollTo = jest.fn();
});

describe('route table of parents', () => {
  it('knows nested screens and has none for tabs', () => {
    expect(parentOf('/workouts/5')).toBe('/');
    expect(parentOf('/workouts/5/summary')).toBe('/');
    expect(parentOf('/friends/workouts/3')).toBe('/friends');
    expect(parentOf('/friends/manage')).toBe('/friends');
    expect(parentOf('/')).toBeNull();
    expect(parentOf('/analytics')).toBeNull();
  });
});

describe('redirects replace', () => {
  it('leaves no step: back after a replace skips the replaced screen', async () => {
    open(['/', '/workouts/5']);
    await run(() => nav.replace('/auth'));
    expect(where()).toBe('/auth');
    await run(() => nav.back());
    expect(where()).toBe('/');
  });
});

describe('deep links', () => {
  it('a fresh load on a nested screen seeds its parent, so back stays in the app', async () => {
    open(['/friends/workouts/3']);
    expect(where()).toBe('/friends/workouts/3');
    await run(() => nav.back());
    expect(where()).toBe('/friends');
    await run(() => nav.back()); // nothing below the parent tab: stays
    expect(where()).toBe('/friends');
  });

  it('without seeding, back with no in-app history replaces to the parent', async () => {
    open(['/workouts/5'], { seed: false });
    await run(() => nav.back());
    expect(where()).toBe('/');
  });

  it('a fallback wins over the parent', async () => {
    open(['/workouts/5'], { seed: false });
    await run(() => nav.back({ fallback: '/analytics' }));
    expect(where()).toBe('/analytics');
  });
});

describe('summary Done', () => {
  const finish = async (start, between = []) => {
    open([start]);
    for (const path of between) await run(() => nav.go(path)); // eslint-disable-line no-await-in-loop
    await run(() => nav.go('/log/d1'));
    await run(() => nav.replace('/workouts/9/summary')); // finish -> summary
    await run(() => nav.back({ to: lastTab }));
  };

  it('returns to the tab the workout started from, with no step into summary or logger', async () => {
    await finish('/analytics');
    expect(where()).toBe('/analytics');
    await run(() => nav.back());
    expect(where()).toBe('/analytics'); // nothing below the tab
  });

  it('replaces to the start tab when another screen is right below', async () => {
    await finish('/friends', ['/friends/workouts/3']);
    expect(where()).toBe('/friends');
    await run(() => nav.back());
    expect(where()).toBe('/friends'); // went back to the tab's own entry: nothing below it
  });
});

describe('screen state', () => {
  it('survives going back to the entry, and a new entry starts fresh', async () => {
    open(['/', '/a']);
    fireEvent.click(screen.getByRole('button', { name: 'range 3M' }));
    await run(() => nav.go('/b'));
    await run(() => nav.back());
    expect(screen.getByRole('button', { name: 'range 6M' })).toBeInTheDocument();
    await run(() => nav.go('/a'));
    expect(screen.getByRole('button', { name: 'range 3M' })).toBeInTheDocument();
  });
});
