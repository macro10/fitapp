import { act, fireEvent, render, screen } from '@testing-library/react';
import { BrowserRouter, MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { StrictMode, useEffect } from 'react';
import { NavigationProvider, useNav, useScreenState, useSheetState, useLastTab, useTabScreen } from '../NavigationContext';
import LeaveSummary from '../../components/LeaveSummary';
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

// --- bn-08: seed guard, bad links, overlays after a reload, logout, LeaveSummary ---
let browser; // the Router's navigate: a back or swipe by the browser, not by the app
let at;
function Browser() {
  browser = useNavigate();
  at = useLocation();
  return null;
}
const openWith = (initialEntries, extra = null, { strict = false } = {}) => {
  const tree = (
    <MemoryRouter initialEntries={initialEntries} initialIndex={initialEntries.length - 1}>
      <NavigationProvider>
        <Probe />
        <Browser />
        {extra}
        <Routes><Route path="*" element={null} /></Routes>
      </NavigationProvider>
    </MemoryRouter>
  );
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree);
};
const browserBack = async () => {
  const before = at.key;
  await run(() => browser(-1));
  return at.key !== before; // false: nothing below
};

describe('seeding', () => {
  it('puts one parent entry under a deep link, also under StrictMode', async () => {
    openWith(['/body-weight'], null, { strict: true });
    await run(() => {});
    expect(where()).toBe('/body-weight');
    expect(await browserBack()).toBe(true);
    expect(where()).toBe('/');
    expect(await browserBack()).toBe(false);
  });

  it('a link to an exercise that is not there leaves its workout once in history', async () => {
    openWith(['/log/d1/exercise/nope']);
    await run(() => {});
    await run(() => nav.replace('/log/d1')); // the logger's bad-key redirect
    expect(where()).toBe('/log/d1');
    expect(await browserBack()).toBe(false); // the seeded workout itself: no second entry of it below
  });
});

describe('overlays after a new load', () => {
  function Sheet() {
    const [open] = useSheetState('menu');
    const [range] = useScreenState('range', '3M');
    return <p data-testid="sheet">{open ? 'open' : 'closed'} {range}</p>;
  }
  afterEach(() => window.history.replaceState(null, '', '/'));

  it('a reload or a forward step back into the app keeps screen state but opens no sheet', async () => {
    window.history.replaceState({ usr: null, key: 'k1', idx: 0, screen: { 'overlay:menu': true, range: '6M' } }, '', '/analytics');
    render(<BrowserRouter><NavigationProvider><Sheet /></NavigationProvider></BrowserRouter>);
    await run(() => {});
    expect(screen.getByTestId('sheet').textContent).toBe('closed 6M');
  });
});

describe('logout', () => {
  it('forgets the last tab', async () => {
    openWith(['/']);
    await run(() => nav.go('/analytics'));
    expect(lastTab).toBe('/analytics');
    await run(() => clearKept());
    expect(lastTab).toBe('/');
    expect(sessionStorage.getItem('navLastTab')).toBeNull();
  });
  it('forgets screen state', async () => {
    let setRange;
    function Range() {
      const [range, set] = useScreenState('range', '3M');
      setRange = set;
      return <p data-testid="range">{range}</p>;
    }
    openWith(['/'], <Range />);
    await run(() => setRange('6M'));
    await run(() => nav.go('/analytics'));
    await run(() => clearKept());
    await run(() => nav.back());
    expect(where()).toBe('/');
    expect(screen.getByTestId('range').textContent).toBe('3M');
  });
});

describe('LeaveSummary', () => {
  const toSummary = async () => {
    openWith(['/analytics'], <LeaveSummary />);
    await run(() => nav.go('/log/d1'));
    await run(() => nav.replace('/workouts/9/summary'));
  };

  it('Done returns to the start tab', async () => {
    await toSummary();
    await run(() => nav.back({ to: '/analytics' }));
    expect(where()).toBe('/analytics');
  });

  it('back or swipe off the summary shows Home', async () => {
    await toSummary();
    await browserBack();
    expect(where()).toBe('/');
  });
});
