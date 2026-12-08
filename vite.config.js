import { defineConfig } from 'vite';

// The same cross-origin isolation the server sends (server/index.mjs): the 3DS
// Player's emulator needs SharedArrayBuffer.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
};

export default defineConfig({
  server: { headers: isolation },
  preview: { headers: isolation },
});
