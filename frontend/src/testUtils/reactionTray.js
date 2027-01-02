import { fireEvent, screen, within } from '@testing-library/react';

// The tray is a Radix popover, which measures itself; jsdom can't
if (!global.ResizeObserver) global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };

/** Opens the tray of the one reaction button on screen, without holding; → its button for 'Nice' | 'Strong' | 'Fire'. */
export async function trayButton(name) {
  fireEvent.click(await screen.findByRole('button', { name: 'Choose a reaction' }));
  return within(await screen.findByRole('dialog', { name: 'Choose a reaction' })).getByRole('button', { name });
}
