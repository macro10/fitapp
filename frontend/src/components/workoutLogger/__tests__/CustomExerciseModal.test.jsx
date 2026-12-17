import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import CustomExerciseModal from '../CustomExerciseModal';

const renderSheet = (props = {}) =>
  render(<CustomExerciseModal open onClose={() => {}} onCreate={() => {}} {...props} />);

test('no muscle group is selected until the user picks one', () => {
  renderSheet({ initialName: 'Zercher Squat' });
  const group = screen.getByRole('radiogroup', { name: /muscle group/i });
  const options = within(group).getAllByRole('radio');
  expect(options).toHaveLength(6);
  options.forEach((o) => expect(o).toHaveAttribute('aria-checked', 'false'));
  expect(screen.getByRole('button', { name: /^create$/i })).toBeDisabled();
});

test('picking a group and saving creates the exercise and closes', async () => {
  const onCreate = jest.fn();
  const onClose = jest.fn();
  renderSheet({ initialName: '  Zercher Squat ', onCreate, onClose });
  expect(screen.getByLabelText(/exercise name/i)).toHaveValue('Zercher Squat');

  fireEvent.click(screen.getByRole('radio', { name: 'Legs' }));
  expect(screen.getByRole('radio', { name: 'Legs' })).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(screen.getByRole('button', { name: /^create$/i }));

  expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ name: 'Zercher Squat', muscle_group: 'legs' }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
});

test('a failed save (onCreate returns false) keeps the sheet open', async () => {
  const onClose = jest.fn();
  const onCreate = jest.fn().mockResolvedValue(false);
  renderSheet({ initialName: 'Zercher Squat', onCreate, onClose });
  fireEvent.click(screen.getByRole('radio', { name: 'Legs' }));
  fireEvent.click(screen.getByRole('button', { name: /^create$/i }));
  await waitFor(() => expect(screen.getByRole('button', { name: /^create$/i })).toBeEnabled());
  expect(onCreate).toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
});

test('Cancel and the close button both dismiss without creating', () => {
  const onCreate = jest.fn();
  const onClose = jest.fn();
  renderSheet({ onCreate, onClose });
  fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }));
  fireEvent.click(screen.getByRole('button', { name: /^close$/i }));
  expect(onClose).toHaveBeenCalledTimes(2);
  expect(onCreate).not.toHaveBeenCalled();
});

test('Strength is the default type and is sent as category strength', () => {
  const onCreate = jest.fn();
  renderSheet({ initialName: 'Zercher Squat', onCreate });
  expect(screen.getByRole('radio', { name: 'Strength' })).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(screen.getByRole('radio', { name: 'Legs' }));
  fireEvent.click(screen.getByRole('button', { name: /^create$/i }));
  expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ category: 'strength', muscle_group: 'legs' }));
});

test('Cardio hides the muscle-group picker and sends category cardio with legs', () => {
  const onCreate = jest.fn();
  renderSheet({ initialName: 'Assault Bike Intervals', onCreate });
  fireEvent.click(screen.getByRole('radio', { name: 'Cardio' }));
  expect(screen.queryByRole('radiogroup', { name: /muscle group/i })).not.toBeInTheDocument();
  const save = screen.getByRole('button', { name: /^create$/i });
  expect(save).toBeEnabled(); // no muscle group needed
  fireEvent.click(save);
  expect(onCreate).toHaveBeenCalledWith(
    expect.objectContaining({ name: 'Assault Bike Intervals', category: 'cardio', muscle_group: 'legs' })
  );
});

test('switching back to Strength shows the picker again and requires a group', () => {
  renderSheet({ initialName: 'Thing' });
  fireEvent.click(screen.getByRole('radio', { name: 'Cardio' }));
  fireEvent.click(screen.getByRole('radio', { name: 'Strength' }));
  expect(screen.getByRole('radiogroup', { name: /muscle group/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^create$/i })).toBeDisabled();
});

test('editing shows no type toggle; a custom cardio exercise has no muscle-group picker', () => {
  renderSheet({ editing: { id: 7, name: 'Assault Bike', muscle_group: 'legs', category: 'cardio' } });
  expect(screen.queryByRole('radiogroup', { name: /kind/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('radiogroup', { name: /muscle group/i })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^save$/i })).toBeEnabled();
});

test('strengthOnly (superset partner) hides the type toggle and creates strength', () => {
  const onCreate = jest.fn();
  renderSheet({ initialName: 'Zercher Squat', onCreate, strengthOnly: true });
  expect(screen.queryByRole('radio', { name: 'Cardio' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('radio', { name: 'Legs' }));
  fireEvent.click(screen.getByRole('button', { name: /^create$/i }));
  expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ category: 'strength' }));
});

describe('Uses body weight', () => {
  const pickBack = () => fireEvent.click(screen.getByRole('radio', { name: 'Back' }));
  const toggle = () => screen.getByRole('switch', { name: /uses body weight/i });
  const slider = () => screen.getByRole('slider', { name: /body weight share/i });

  test('off by default: no share card, and the payload has no share', () => {
    const onCreate = jest.fn();
    renderSheet({ initialName: 'Ring Row', onCreate });
    expect(toggle()).toHaveAttribute('aria-checked', 'false');
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /body weight share/i })).not.toBeInTheDocument();
    pickBack();
    fireEvent.click(screen.getByRole('button', { name: /^create$/i }));
    expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ body_weight_share: null }));
  });

  test('the switch reveals the share card at 100% with the pull-ups caption and a full figure', () => {
    renderSheet({ initialName: 'Ring Row' });
    fireEvent.click(toggle());
    expect(toggle()).toHaveAttribute('aria-checked', 'true');
    const card = screen.getByRole('region', { name: /body weight share/i });
    expect(slider()).toHaveValue('100');
    expect(slider()).toHaveAttribute('min', '10');
    expect(slider()).toHaveAttribute('max', '100');
    expect(slider()).toHaveAttribute('step', '10');
    expect(within(card).getByTestId('share-value')).toHaveTextContent('100%');
    expect(within(card).getByTestId('share-caption')).toHaveTextContent('like pull-ups');
    expect(within(card).getByTestId('body-share-fill')).toHaveStyle({ height: '100%' });
  });

  test('caption and figure fill track the slider', () => {
    renderSheet({ initialName: 'Ring Row' });
    fireEvent.click(toggle());
    const card = screen.getByRole('region', { name: /body weight share/i });
    const cases = [[70, 'like push-ups'], [50, 'like sit-ups'], [30, 'like leg raises'], [90, 'like squats'], [80, 'like push-ups'], [20, '']];
    cases.forEach(([v, caption]) => {
      fireEvent.change(slider(), { target: { value: String(v) } });
      expect(within(card).getByTestId('share-value')).toHaveTextContent(`${v}%`);
      expect(within(card).getByTestId('share-caption').textContent).toBe(caption);
      expect(within(card).getByTestId('body-share-fill')).toHaveStyle({ height: `${v}%` });
    });
  });

  test('the payload includes the chosen share; switching off drops it', async () => {
    const onCreate = jest.fn();
    renderSheet({ initialName: 'Ring Row', onCreate });
    pickBack();
    fireEvent.click(toggle());
    fireEvent.change(slider(), { target: { value: '70' } });
    fireEvent.click(screen.getByRole('button', { name: /^create$/i }));
    expect(onCreate).toHaveBeenLastCalledWith(expect.objectContaining({ category: 'strength', body_weight_share: 70 }));

    fireEvent.click(await screen.findByRole('switch', { name: /uses body weight/i }));
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: /^create$/i }));
    expect(onCreate).toHaveBeenLastCalledWith(expect.objectContaining({ body_weight_share: null }));
  });

  test('hidden for Cardio, and a share chosen before switching to Cardio is not sent', () => {
    const onCreate = jest.fn();
    renderSheet({ initialName: 'Rower', onCreate });
    fireEvent.click(toggle());
    fireEvent.click(screen.getByRole('radio', { name: 'Cardio' }));
    expect(screen.queryByRole('switch', { name: /uses body weight/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^create$/i }));
    expect(onCreate).toHaveBeenCalledWith(expect.objectContaining({ category: 'cardio', body_weight_share: null }));
  });

  test('editing an existing exercise offers no switch (the share is fixed once created)', () => {
    renderSheet({ editing: { id: 7, name: 'Ring Row', muscle_group: 'back', category: 'strength', body_weight_share: 60 } });
    expect(screen.queryByRole('switch', { name: /uses body weight/i })).not.toBeInTheDocument();
  });

  test('reopening after Cancel resets the switch to off', () => {
    const { rerender } = renderSheet({ initialName: 'Ring Row' });
    fireEvent.click(toggle());
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    rerender(<CustomExerciseModal open={false} onClose={() => {}} onCreate={() => {}} initialName="Ring Row" />);
    rerender(<CustomExerciseModal open onClose={() => {}} onCreate={() => {}} initialName="Ring Row" />);
    expect(toggle()).toHaveAttribute('aria-checked', 'false');
  });
});

describe('Uses a barbell', () => {
  const barbell = () => screen.getByRole('switch', { name: 'Uses a barbell' });
  const bodyWeight = () => screen.getByRole('switch', { name: 'Uses body weight' });
  const custom = (more) => ({ id: 4, name: 'Zercher Squat', muscle_group: 'legs', category: 'strength', ...more });
  // The equipment sent when saving after `act`
  const savedEquipment = (props, act = () => {}) => {
    const onCreate = jest.fn();
    const { unmount } = renderSheet({ initialName: 'Zercher Squat', onCreate, ...props });
    if (!props.editing) fireEvent.click(screen.getByRole('radio', { name: 'Legs' }));
    act();
    fireEvent.click(screen.getByRole('button', { name: /^(create|save)$/i }));
    unmount();
    return onCreate.mock.calls[0][0].equipment;
  };
  const tap = () => fireEvent.click(barbell());

  test('off by default; on creates a barbell exercise', () => {
    expect(savedEquipment({}, () => expect(barbell()).not.toBeChecked())).toBeUndefined();
    expect(savedEquipment({}, tap)).toBe('barbell');
  });

  test('editing shows what is stored and sends equipment only when the switch changed', () => {
    expect(savedEquipment({ editing: custom({ equipment: 'barbell' }) }, () => expect(barbell()).toBeChecked())).toBeUndefined();
    expect(savedEquipment({ editing: custom({ equipment: 'barbell' }) }, tap)).toBeNull();
    expect(savedEquipment({ editing: custom({ equipment: null }) }, tap)).toBe('barbell');
  });

  test('other equipment survives an edit', () => {
    const editing = custom({ equipment: 'dumbbell' });
    expect(savedEquipment({ editing }, () => expect(barbell()).not.toBeChecked())).toBeUndefined();
    expect(savedEquipment({ editing }, () => { tap(); tap(); })).toBeUndefined();
  });

  test('turning on one of barbell and body weight turns the other off', () => {
    renderSheet();
    tap();
    fireEvent.click(bodyWeight());
    expect(bodyWeight()).toBeChecked();
    expect(barbell()).not.toBeChecked();
    tap();
    expect(barbell()).toBeChecked();
    expect(bodyWeight()).not.toBeChecked();
  });

  test('not offered for cardio or a bodyweight exercise', () => {
    expect(savedEquipment({}, () => {
      tap();
      fireEvent.click(screen.getByRole('radio', { name: 'Cardio' }));
      expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    })).toBeUndefined();
    const { unmount } = renderSheet({ editing: custom({ body_weight_share: 60 }) });
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    unmount();
    renderSheet({ editing: custom({ category: 'cardio' }) });
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });
});

describe('Closed without saving', () => {
  const ringRow = { id: 7, name: 'Ring Row', muscle_group: 'back', category: 'strength' };
  const sheet = (props) => <CustomExerciseModal open onClose={() => {}} onCreate={() => {}} {...props} />;
  const nameField = () => screen.getByLabelText(/exercise name/i);

  test('back keeps what was typed, for that exercise only', () => {
    const { rerender } = render(sheet({ initialName: 'Ring' }));
    fireEvent.change(nameField(), { target: { value: 'Ring Dip' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Chest' }));
    fireEvent.click(screen.getByRole('switch', { name: /uses body weight/i }));
    rerender(sheet({ initialName: 'Ring', open: false }));

    rerender(sheet({ editing: ringRow }));
    expect(nameField()).toHaveValue('Ring Row');
    expect(screen.getByRole('radio', { name: 'Back' })).toHaveAttribute('aria-checked', 'true');
    rerender(sheet({ editing: ringRow, open: false }));

    rerender(sheet({ initialName: 'Ring' }));
    expect(nameField()).toHaveValue('Ring Dip');
    expect(screen.getByRole('radio', { name: 'Chest' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch', { name: /uses body weight/i })).toHaveAttribute('aria-checked', 'true');
  });

  test('an edit comes back on that exercise, not on another', () => {
    const { rerender } = render(sheet({ editing: ringRow }));
    fireEvent.change(nameField(), { target: { value: 'Ring Row Wide' } });
    rerender(sheet({ editing: ringRow, open: false }));
    rerender(sheet({ editing: { ...ringRow, id: 8, name: 'Sled Row' } }));
    expect(nameField()).toHaveValue('Sled Row');
    rerender(sheet({ editing: ringRow }));
    expect(nameField()).toHaveValue('Ring Row Wide');
  });
});
