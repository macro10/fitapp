// Test helpers for the logger exercise screen's More sheet (step, typed weight, superset).
import { fireEvent, screen, within } from '@testing-library/react';

export const moreSheet = () => screen.queryByRole('dialog', { name: 'More' });

/** Opens More (if it isn't) and returns queries scoped to the sheet. */
export const openMore = () => {
  if (!moreSheet()) fireEvent.click(screen.getByRole('button', { name: 'More' }));
  return within(moreSheet());
};

export const closeMore = () => {
  const sheet = moreSheet();
  if (sheet) fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
};

/** The weight the wheel holds (its label reads it out). */
export const weightValue = () => screen.getByTestId('weight-value').textContent;

export const weightField = () => openMore().getByRole('spinbutton', { name: /weight \(/i });

/** Types a weight in More and confirms it with Enter (which closes the sheet). */
export const typeWeight = (value) => {
  const input = weightField();
  fireEvent.change(input, { target: { value: String(value) } });
  fireEvent.keyDown(input, { key: 'Enter' });
};

/** Moves the weight by `delta` (what the old −/+ buttons did). */
export const bumpWeight = (delta) => typeWeight(Number(weightValue()) + delta);

export const stepRadios = () => within(openMore().getByRole('radiogroup', { name: 'Weight step' })).getAllByRole('radio');
export const stepRadio = (name) => within(openMore().getByRole('radiogroup', { name: 'Weight step' })).getByRole('radio', { name });
