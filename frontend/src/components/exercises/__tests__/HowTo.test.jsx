import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { NavigationProvider, useNav } from '../../../contexts/NavigationContext';
import { HowToButton, HowToSection } from '../HowTo';
import { getExercise, updateExerciseNote } from '../../../api';
import { clearKept } from '../../../utils/keptPages';
import { clearFormMemory } from '../../../hooks/useFormMemory';

jest.mock('../../../api', () => ({ getExercise: jest.fn(), updateExerciseNote: jest.fn() }));
const mockSetExercises = jest.fn();
jest.mock('../../../contexts/ExerciseContext', () => ({
  useExercises: () => ({ exerciseMap: {}, setExercises: mockSetExercises }),
}));

const HOST = 'https://raw.githubusercontent.com/x';
const bench = {
  id: 1, name: 'Bench Press', is_custom: false, has_how_to: true, equipment: 'barbell',
  primaryMuscles: ['chest'], secondaryMuscles: ['shoulders', 'triceps'],
};
const fullBench = { ...bench, instructions: ['Lie down.', '<b>Press</b>.'], images: [`${HOST}/0.jpg`, `${HOST}/1.jpg`] };
const fly = { id: 2, name: 'My Fly', is_custom: true, has_how_to: true, equipment: 'barbell' };

const open = () => fireEvent.click(screen.getByRole('button', { name: 'How to' }));

beforeEach(() => {
  jest.clearAllMocks();
  clearKept();
  clearFormMemory();
  getExercise.mockResolvedValue(fullBench);
});

test('is closed at first and loads nothing until it is opened', async () => {
  render(<HowToSection exercise={bench} />);
  expect(screen.getByRole('button', { name: 'How to' })).toHaveAttribute('aria-expanded', 'false');
  expect(getExercise).not.toHaveBeenCalled();
  open();
  expect(await screen.findByText('Lie down.')).toBeInTheDocument();
  expect(screen.getByText('<b>Press</b>.')).toBeInTheDocument(); // plain text
  expect(screen.getByText('Chest')).toBeInTheDocument();
  expect(screen.getByText('Shoulders, triceps')).toBeInTheDocument();
  expect(screen.getByText('Barbell')).toBeInTheDocument();
});

test('a tap on the picture or a button swaps start and end', async () => {
  render(<HowToSection exercise={bench} />);
  open();
  const start = await screen.findByAltText('Bench Press, start');
  expect(screen.queryByAltText('Bench Press, end')).not.toBeInTheDocument();
  fireEvent.click(start);
  fireEvent.click(screen.getByAltText('Bench Press, end'));
  fireEvent.click(screen.getByRole('radio', { name: 'End' }));
  expect(screen.getByAltText('Bench Press, end')).toBeInTheDocument();
  expect(screen.getByRole('radio', { name: 'End' })).toHaveAttribute('aria-checked', 'true');
});

test('a picture that fails keeps its place, so the steps stay where they are', async () => {
  render(<HowToSection exercise={bench} />);
  open();
  fireEvent.error(await screen.findByAltText('Bench Press, start'));
  expect(screen.getByText('Picture not available')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('radio', { name: 'End' }));
  expect(screen.queryByText('Picture not available')).not.toBeInTheDocument();
  fireEvent.error(screen.getByAltText('Bench Press, end'));
  expect(screen.getByText('Picture not available')).toBeInTheDocument();
  expect(screen.queryByRole('img')).not.toBeInTheDocument();
  expect(screen.getByRole('radiogroup', { name: 'Picture' })).toHaveClass('invisible'); // out of use, space kept
  expect(screen.getByText('Lie down.')).toBeInTheDocument();
});

test('a slow answer finds its space reserved, on the page and in the sheet', async () => {
  let answer;
  getExercise.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
  const page = render(<HowToSection exercise={bench} />);
  open();
  expect(screen.getByRole('status', { name: 'Loading' })).toHaveClass('min-h-[100dvh]');
  page.unmount();
  render(<HowToButton exercise={bench} />);
  open();
  const sheet = await screen.findByRole('dialog', { name: 'How to' });
  expect(sheet).toHaveClass('h-[85dvh]');
  expect(screen.getByRole('status', { name: 'Loading' })).not.toHaveClass('min-h-[100dvh]');
  await act(async () => answer(fullBench));
  expect(screen.getByText('Lie down.')).toBeInTheDocument();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  expect(sheet).toHaveClass('h-[85dvh]');
});

describe('leaving the page while a note is being saved', () => {
  let finish;
  const startSaving = async () => {
    getExercise.mockResolvedValue({ ...fly, note: 'Old.' });
    updateExerciseNote.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const page = render(<HowToSection exercise={fly} />);
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit note' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'New. ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    page.unmount();
  };
  const saved = () => act(async () => {
    getExercise.mockResolvedValue({ ...fly, note: 'New.' });
    finish({ ...fly, note: 'New.' });
  });
  const comeBack = async () => {
    const page = render(<HowToSection exercise={fly} />);
    await act(async () => open());
    return page;
  };

  test('the editor closes when the save ends after coming back', async () => {
    await startSaving();
    await comeBack();
    expect(screen.getByRole('textbox')).toHaveValue('New. ');
    await saved();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.getByText('New.')).toBeInTheDocument();
  });

  test('the editor is closed when the save ended before coming back', async () => {
    await startSaving();
    await saved();
    await comeBack();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.getByText('New.')).toBeInTheDocument();
  });

  test('what was typed since stays, also after leaving once more', async () => {
    await startSaving();
    const page = await comeBack();
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'New. And slow.' } });
    await saved();
    expect(screen.getByRole('textbox')).toHaveValue('New. And slow.');
    page.unmount();
    await comeBack();
    expect(screen.getByRole('textbox')).toHaveValue('New. And slow.');
  });
});

test('shows pictures of the expected host over https only', async () => {
  getExercise.mockResolvedValue({
    ...fullBench,
    images: ['http://raw.githubusercontent.com/0.jpg', 'https://evil.example/1.jpg', 'javascript:alert(1)', null],
  });
  render(<HowToSection exercise={bench} />);
  open();
  await screen.findByText('Lie down.');
  expect(document.querySelector('img')).toBeNull();
});

test('offline it keeps muscles and equipment and offers a retry', async () => {
  getExercise.mockRejectedValueOnce(new Error('offline'));
  render(<HowToSection exercise={bench} />);
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
  expect(screen.getByText('Barbell')).toBeInTheDocument();
  expect(await screen.findByText('Lie down.')).toBeInTheDocument();
});

test('there is no section and no button without content', () => {
  const bare = { ...bench, has_how_to: false };
  const { container } = render(<><HowToSection exercise={bare} /><HowToButton exercise={{ ...fly, has_how_to: false }} /></>);
  expect(container).toBeEmptyDOMElement();
});

test('with the previous server, which knows no how to, nothing is offered', () => {
  const { has_how_to, ...oldFly } = fly;
  const { has_how_to: _, ...oldBench } = bench;
  const { container } = render(
    <><HowToSection exercise={oldFly} /><HowToSection exercise={oldBench} /><HowToButton exercise={oldFly} /></>
  );
  expect(container).toBeEmptyDOMElement();
});

test('the button opens a sheet with the how to, or the note of a custom exercise', async () => {
  getExercise.mockResolvedValue({ ...fly, note: 'Elbows in.' });
  render(<HowToButton exercise={fly} />);
  expect(getExercise).not.toHaveBeenCalled();
  open();
  expect(await screen.findByRole('dialog', { name: 'How to' })).toBeInTheDocument();
  expect(await screen.findByText('Elbows in.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /note/i })).not.toBeInTheDocument(); // edited on its page
});

test('a note is written on the exercise page, also after a failed save', async () => {
  getExercise.mockResolvedValue({ ...fly, has_how_to: false, note: '' });
  updateExerciseNote.mockRejectedValueOnce(new Error('offline'));
  updateExerciseNote.mockResolvedValueOnce({ ...fly, note: 'Slow down.' });
  render(<HowToSection exercise={{ ...fly, has_how_to: false }} />);
  open();
  fireEvent.click(await screen.findByRole('button', { name: 'Add note' }));
  const box = screen.getByRole('textbox', { name: 'Your note' });
  expect(box).toHaveFocus();
  expect(box).toHaveAttribute('maxlength', '500');
  fireEvent.change(box, { target: { value: 'Slow down.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t save');
  expect(box).toHaveValue('Slow down.');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Edit note' })).toHaveFocus());
  expect(screen.getByText('Slow down.')).toBeInTheDocument();
  expect(updateExerciseNote).toHaveBeenLastCalledWith(2, 'Slow down.');
  const update = mockSetExercises.mock.calls[0][0];
  expect(update([{ id: 2, has_how_to: false }, { id: 3 }])).toEqual([{ id: 2, has_how_to: true }, { id: 3 }]);
});

it('stays open after going to a child screen and back (screen state)', async () => {
  let nav;
  const Probe = () => { nav = useNav(); return null; };
  window.scrollTo = jest.fn();
  sessionStorage.clear();
  render(
    <MemoryRouter initialEntries={['/a']}>
      <NavigationProvider seed={false}>
        <Probe />
        <Routes>
          <Route path="/a" element={<HowToSection exercise={bench} />} />
          <Route path="*" element={null} />
        </Routes>
      </NavigationProvider>
    </MemoryRouter>
  );
  open();
  await act(async () => nav.go('/b'));
  await act(async () => nav.back({ slide: false }));
  expect(screen.getByRole('button', { name: 'How to' })).toHaveAttribute('aria-expanded', 'true');
});
