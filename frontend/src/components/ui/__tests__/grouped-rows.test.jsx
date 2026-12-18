import { render, screen, fireEvent, within } from '@testing-library/react';
import { Moon, Scale } from 'lucide-react';
import { RowGroup, Row } from '../grouped-rows';
import { Switch } from '../switch';

test('a group is a section named by its section label', () => {
  render(
    <RowGroup label="Appearance">
      <Row icon={Moon} label="Theme" value="Light" />
    </RowGroup>
  );
  expect(screen.getByRole('heading', { name: 'Appearance' })).toBeInTheDocument();
  const group = screen.getByRole('region', { name: 'Appearance' });
  expect(within(group).getByText('Theme')).toBeInTheDocument();
  expect(within(group).getByText('Light')).toBeInTheDocument();
});

test('a row that opens something is one button named by its label and value', () => {
  const onClick = jest.fn();
  render(
    <RowGroup label="Body">
      <Row icon={Scale} label="Body weight" value="195 lb · Dec 8" onClick={onClick} />
    </RowGroup>
  );
  const row = screen.getByRole('button', { name: 'Body weight, 195 lb · Dec 8' });
  fireEvent.click(row);
  expect(onClick).toHaveBeenCalledTimes(1);
});

test('a row that opens something without a value is named by its label', () => {
  render(<RowGroup label="Account"><Row label="Log out" onClick={() => {}} chevron={false} /></RowGroup>);
  expect(screen.getByRole('button', { name: 'Log out' })).toBeInTheDocument();
});

test('a row with a control labels the control', () => {
  const onChange = jest.fn();
  render(
    <RowGroup label="Appearance">
      <Row icon={Moon} label="Dark mode" controlId="dm" control={<Switch id="dm" checked={false} onCheckedChange={onChange} />} />
    </RowGroup>
  );
  fireEvent.click(screen.getByRole('switch', { name: 'Dark mode' }));
  expect(onChange).toHaveBeenCalledWith(true);
});

test('a row with a group control gives the label an id the control can point to', () => {
  render(
    <RowGroup label="Units">
      <Row label="Weight unit" labelId="wu" control={<div role="radiogroup" aria-labelledby="wu" />} />
    </RowGroup>
  );
  expect(screen.getByRole('radiogroup', { name: 'Weight unit' })).toBeInTheDocument();
});

test('a row can lead with a node, like an avatar, in place of an icon', () => {
  render(<Row leading={<span data-testid="avatar">N</span>} label="NoahTheBoss" value="Friend" />);
  expect(screen.getByTestId('avatar')).toBeInTheDocument();
  expect(screen.getByText('NoahTheBoss')).toBeInTheDocument();
});

test('a control row lets the control wrap below the label instead of squeezing it', () => {
  // The label keeps its content width (flex-basis auto), so a control that doesn't fit beside it
  // moves to the next line of the wrapping row; layout itself is checked in the browser (320 px, 200% text).
  render(<Row icon={Moon} label="Dark mode" controlId="dm" control={<Switch id="dm" />} />);
  const label = screen.getByText('Dark mode').closest('label');
  expect(label).toHaveClass('flex-[1_1_auto]');
  expect(label.parentElement).toHaveClass('flex-wrap');
});
