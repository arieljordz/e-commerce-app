import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup, configure } from '@testing-library/react';
import { resetServerWakeUp } from '../services/serverWakeUp.js';

// Pages are lazy-loaded, and the first load in a test file can take longer than the default
// 1 second (over 5 in a full run on 4 cores). Keep this below `testTimeout` in vite.config.js.
configure({ asyncUtilTimeout: 10000 });

afterEach(() => {
  cleanup();
  resetServerWakeUp();
});

// jsdom has no <dialog> behaviour. Enough of it for ConfirmDialog: open/close toggle the
// `open` attribute so Testing Library sees the content. (Tests press Cancel, not Esc.)
if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  };
}
