// jest-dom adds custom jest matchers for asserting on DOM nodes.
// allows you to do things like:
// expect(element).toHaveTextContent(/react/i)
// learn more: https://github.com/testing-library/jest-dom
import '@testing-library/jest-dom';
import { clearKept } from './utils/keptPages';
import { clearFormMemory } from './hooks/useFormMemory';

// Pages keep their last answers for the app's life; a test starts without any.
afterEach(() => clearKept());

// jsdom only logs "not implemented" for it
window.scrollTo = () => {};

// Typed form values outlive a closed form, but not a test
afterEach(clearFormMemory);

// jsdom lacks matchMedia (used by SwipeableRow)
if (!window.matchMedia) {
  window.matchMedia = (query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  });
}

// jsdom lacks ResizeObserver (Radix Switch measures its hidden form input with it)
if (!window.ResizeObserver) {
  window.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  global.ResizeObserver = window.ResizeObserver;
}
