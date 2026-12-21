import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { NavigationProvider, useNav } from '../../../contexts/NavigationContext';
import { ShowAllList } from '../show-all-list';

let nav;
function Probe() {
  nav = useNav();
  return null;
}
const items = Array.from({ length: 8 }, (_, i) => `item ${i}`);

beforeEach(() => {
  sessionStorage.clear();
  window.scrollTo = jest.fn();
});

it('comes back expanded after leaving through a link and going back (screen state)', async () => {
  render(
    <MemoryRouter initialEntries={['/a']}>
      <NavigationProvider seed={false}>
        <Probe />
        <Routes>
          <Route path="/a" element={<ShowAllList name="test" items={items} renderItem={(t) => t} />} />
          <Route path="*" element={null} />
        </Routes>
      </NavigationProvider>
    </MemoryRouter>
  );
  fireEvent.click(screen.getByRole('button', { name: 'Show all 8' }));
  expect(screen.getByText('item 7')).toBeInTheDocument();
  await act(async () => nav.go('/b'));
  await act(async () => nav.back({ slide: false }));
  expect(screen.getByRole('button', { name: 'Show fewer' })).toBeInTheDocument();
  expect(screen.getByText('item 7')).toBeInTheDocument();
  await act(async () => nav.go('/a')); // a new entry of the same screen starts collapsed
  expect(screen.getByRole('button', { name: 'Show all 8' })).toBeInTheDocument();
});
