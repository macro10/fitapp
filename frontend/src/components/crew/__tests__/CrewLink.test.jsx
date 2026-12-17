import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CrewLink from '../CrewLink';
import { clearKept } from '../../../utils/keptPages';
import { getCrew } from '../../../api';

jest.mock('../../../api', () => ({ getCrew: jest.fn() }));

beforeEach(clearKept);

test.each([
  ['Start a crew', null],
  ['Iron Crew', { id: 5, name: 'Iron Crew', members: [], invited: [] }],
])('leads to the crew page as "%s", also after "Not now"', async (name, crew) => {
  getCrew.mockResolvedValue({ crew, invitations: [], suggest_start: false });
  render(<MemoryRouter><CrewLink /></MemoryRouter>);
  expect(await screen.findByRole('link', { name })).toHaveAttribute('href', '/friends/crew');
});
