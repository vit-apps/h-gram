import { stoneButtonBg } from '../art/ui';

let installed = false;

/** Publish the generated stone texture as a CSS variable (once). */
export function ensureTheme(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  try {
    document.documentElement.style.setProperty('--stone-tex', stoneButtonBg());
  } catch (e) {
    console.error(e);
  }
}
