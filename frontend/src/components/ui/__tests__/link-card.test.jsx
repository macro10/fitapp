import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { LinkCard, LinkRow, pressClass } from '../link-card';
import { Card, InfoCard } from '../card';
import { badgeVariants } from '../badge';

const at = (ui) => render(
  <MemoryRouter initialEntries={['/']}>
    <Routes>
      <Route path="/" element={ui} />
      <Route path="/workouts/7" element={<p>Workout page</p>} />
    </Routes>
  </MemoryRouter>,
);
const pressClasses = pressClass.split(' ');

describe.each([['LinkCard', LinkCard], ['LinkRow', LinkRow]])('%s', (_, Surface) => {
  it('tapping the surface opens its page; the link is named by the title', () => {
    at(<Surface to="/workouts/7" title="Chest Workout">3 exercises</Surface>);
    fireEvent.click(screen.getByRole('link', { name: 'Chest Workout' }));
    expect(screen.getByText('Workout page')).toBeInTheDocument();
  });

  it('titleAs wraps the link in a heading named by the title', () => {
    at(<Surface to="/workouts/7" title="Your week" titleAs="h2" />);
    const heading = screen.getByRole('heading', { level: 2, name: 'Your week' });
    expect(heading).toContainElement(screen.getByRole('link', { name: 'Your week' }));
    expect(heading).toHaveClass('tracking-normal'); // not the global tight heading tracking
  });

  it('an inline action fires without navigating', () => {
    const onMore = jest.fn();
    at(<Surface to="/workouts/7" title="Chest Workout" actions={<button type="button" onClick={onMore}>More actions</button>} />);
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    expect(onMore).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Workout page')).not.toBeInTheDocument();
  });

  it('has the shared press class and a chevron', () => {
    const { container } = at(<Surface to="/workouts/7" title="Chest Workout" />);
    expect(container.firstChild).toHaveClass(...pressClasses);
    expect(container.querySelector('[data-chevron]')).toBeInTheDocument();
  });

  it('chevron={false} hides the chevron but keeps the press class', () => {
    const { container } = at(<Surface to="/workouts/7" title="Chest Workout" chevron={false} />);
    expect(container.firstChild).toHaveClass(...pressClasses);
    expect(container.querySelector('[data-chevron]')).not.toBeInTheDocument();
  });
});

it('InfoCard (and Card, its alias) has no press class, hover or chevron', () => {
  expect(Card).toBe(InfoCard);
  const { container } = render(<InfoCard><p>Weekly goal</p></InfoCard>);
  for (const c of pressClasses) expect(container.firstChild).not.toHaveClass(c);
  expect(container.firstChild.className).not.toMatch(/hover:|active:/);
  expect(container.querySelector('[data-chevron]')).not.toBeInTheDocument();
});

it('badges have no hover colours', () => {
  for (const variant of ['default', 'secondary', 'destructive', 'outline']) {
    expect(badgeVariants({ variant })).not.toMatch(/hover:/);
  }
});

it('LinkCard is lifted at rest (shadow-card); InfoCard and LinkRow stay flat', () => {
  const { container } = at(<><LinkCard to="/workouts/7" title="A" /><InfoCard>B</InfoCard><LinkRow to="/workouts/7" title="C" /></>);
  const [linkCard, infoCard, linkRow] = container.children;
  expect(linkCard).toHaveClass('shadow-card');
  expect(infoCard).not.toHaveClass('shadow-card');
  expect(linkRow).not.toHaveClass('shadow-card');
});

describe.each([['LinkCard', LinkCard], ['LinkRow', LinkRow]])('%s with onOpen', (_, Surface) => {
  it('is one button named by the title that covers the surface and calls onOpen', () => {
    const onOpen = jest.fn();
    const { container } = at(<Surface onOpen={onOpen} title="Consistency">2.4 days / week</Surface>);
    const button = screen.getByRole('button', { name: 'Consistency' });
    expect(button).toHaveAttribute('type', 'button');
    expect(button).toHaveClass('surface-link', 'after:absolute', 'after:inset-0', 'focus-visible:after:ring-2');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(container.firstChild).toHaveClass(...pressClasses);
    fireEvent.click(button);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('an inline action does not call onOpen', () => {
    const onOpen = jest.fn();
    const onMore = jest.fn();
    at(<Surface onOpen={onOpen} title="Consistency" actions={<button type="button" onClick={onMore}>More actions</button>} />);
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    expect(onMore).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
  });
});

describe.each([['LinkCard', LinkCard], ['LinkRow', LinkRow]])('%s tap marker (atlas tap check)', (_, Surface) => {
  it('a link surface is marked data-tap="link"', () => {
    at(<Surface to="/workouts/7" title="Chest Workout" />);
    expect(screen.getByRole('link', { name: 'Chest Workout' })).toHaveAttribute('data-tap', 'link');
  });

  it('an onOpen surface is marked data-tap="open"', () => {
    at(<Surface onOpen={() => {}} title="This week" />);
    expect(screen.getByRole('button', { name: 'This week' })).toHaveAttribute('data-tap', 'open');
  });

  it('an inline action is not marked', () => {
    at(<Surface to="/workouts/7" title="Chest Workout"><button type="button">Kudos</button></Surface>);
    expect(screen.getByRole('button', { name: 'Kudos' })).not.toHaveAttribute('data-tap');
  });
});

// the UI atlas finds card surfaces by these for its text budget (tools/ui_atlas/textbudget.py)
it('cards are marked data-card and rows data-card-row, on the surface itself', () => {
  at(
    <>
      <LinkCard to="/workouts/7" title="Link" data-testid="link" />
      <LinkCard to="/workouts/7" title="Below" below={<p>More</p>} />
      <LinkRow to="/workouts/7" title="Row" />
      <InfoCard>Info</InfoCard>
    </>,
  );
  const surface = (name) => screen.getByRole('link', { name }).closest('.relative');
  expect(surface('Link')).toHaveAttribute('data-card');
  expect(surface('Below')).toHaveAttribute('data-card');
  expect(surface('Below')).toContainElement(screen.getByText('More'));
  expect(surface('Row')).toHaveAttribute('data-card-row');
  expect(surface('Row')).not.toHaveAttribute('data-card');
  expect(screen.getByText('Info')).toHaveAttribute('data-card');
  expect(screen.getByTestId('link')).not.toHaveAttribute('data-card'); // other props still go to the link
});
