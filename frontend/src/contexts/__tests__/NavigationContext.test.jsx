import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import { NavigationProvider, useNav, useScreenState, useLastTab, useTabScreen } from '../NavigationContext';
import { clearKept } from '../../utils/keptPages';
import { parentOf } from '../../utils/navParents';

let nav;
let lastTab;
let tabs;
function Probe() {
  nav = useNav();
  lastTab = useLastTab();
  tabs = { home: useTabScreen('/'), progress: useTabScreen('/analytics'), friends: useTabScreen('/friends') };
  const { pathname } = useLocation();
  return <p data-testid="where">{pathname}</p>;
}

function Segments() {
  const [range, setRange] = useScreenState('range', '3M');
  return <button type="button" onClick={() => setRange('6M')}>range {range}</button>;
}

// A child page that scrolls the window as soon as it is shown (like Comments opened by "Comment on")
function Jumpy() {
  useEffect(() => { window.scrollY = 900; }, []);
  return null;
}

const open = (initialEntries, { seed = true } = {}) => render(
  <MemoryRouter initialEntries={initialEntries} initialIndex={initialEntries.length - 1}>
    <NavigationProvider seed={seed}>
      <Probe />
      <Routes>
        <Route path="/a" element={<Segments />} />
        <Route path="/jumpy" element={<Jumpy />} />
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

describe('tab memory', () => {
  it('each tab returns to its last screen; Home is the default; tabs not yet visited show their root', async () => {
    open(['/']);
    expect(tabs).toEqual({ home: '/', progress: '/analytics', friends: '/friends' });
    await run(() => nav.go('/friends'));
    await run(() => nav.go('/friends/manage'));
    await run(() => nav.go('/workouts/5'));
    expect(tabs).toEqual({ home: '/workouts/5', progress: '/analytics', friends: '/friends/manage' });
  });

  it('forgets the screens on logout', async () => {
    open(['/']);
    await run(() => nav.go('/friends/manage'));
    await run(() => clearKept());
    await run(() => nav.go('/'));
    expect(tabs.friends).toBe('/friends');
  });
});

describe('scroll keeping', () => {
  it('keeps the place of the page below even when the child page scrolls the window at once', async () => {
    open(['/']);
    window.scrollY = 500;
    await run(() => nav.go('/jumpy'));
    await run(() => nav.back({ slide: false }));
    expect(window.scrollTo).toHaveBeenLastCalledWith(0, 500);
  });
});
