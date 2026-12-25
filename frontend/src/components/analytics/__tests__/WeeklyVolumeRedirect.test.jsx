// Weekly volume (goal-scopes 07): the page is gone, its old address lands on Progress without leaving a back step.
import fs from 'fs';
import path from 'path';
import { fireEvent, render, screen } from '@testing-library/react';
import { BrowserRouter, MemoryRouter, Route, Routes } from 'react-router-dom';
import { NavigationProvider, Redirect, useNav } from '../../../contexts/NavigationContext';

function Progress() {
  const { back } = useNav();
  return <div><h1>Progress</h1><button type="button" onClick={() => back({ slide: false })}>Back</button></div>;
}

test('/analytics/volume opens Progress, and Back leaves to where the user came from', async () => {
  render(
    <MemoryRouter initialEntries={['/', '/analytics/volume']}><NavigationProvider seed={false}>
      <Routes>
        <Route path="/" element={<div>home</div>} />
        <Route path="/analytics" element={<Progress />} />
        <Route path="/analytics/volume" element={<Redirect to="/analytics" />} />
      </Routes>
    </NavigationProvider></MemoryRouter>
  );
  expect(await screen.findByRole('heading', { name: 'Progress' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(await screen.findByText('home')).toBeInTheDocument();
});

test('the app routes the old address through Redirect and no longer ships the page', () => {
  const app = fs.readFileSync(path.join(__dirname, '../../../App.jsx'), 'utf8');
  expect(app).toMatch(/path="\/analytics\/volume" element=\{<Redirect to="\/analytics" \/>\}/);
  expect(app).not.toMatch(/WeeklyVolume/);
});

test('opened directly (a fresh load) the redirect leaves one entry only: no dead Back step', async () => {
  window.history.replaceState(null, '', '/analytics/volume');
  const before = window.history.length;
  render(
    <BrowserRouter><NavigationProvider>
      <Routes>
        <Route path="/analytics" element={<Progress />} />
        <Route path="/analytics/volume" element={<Redirect to="/analytics" />} />
      </Routes>
    </NavigationProvider></BrowserRouter>
  );
  expect(await screen.findByRole('heading', { name: 'Progress' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/analytics');
  expect(window.history.length).toBe(before); // a parent put under the old address would be a second /analytics
});
