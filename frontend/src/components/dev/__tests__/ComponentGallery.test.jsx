import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ComponentGallery from '../ComponentGallery';

test('the gallery renders every section', () => {
  render(<MemoryRouter><ComponentGallery /></MemoryRouter>);
  for (const name of [/stat tiles/i, /trend chart/i, /week days/i, /pr row/i, /choice group/i, /stat detail sheet/i]) {
    expect(screen.getAllByRole('heading', { name }).length).toBeGreaterThan(0);
  }
});
