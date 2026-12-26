/** Colours and lettering shared by everything drawn on the HUD canvas. The menus have the same values in style.css. */
export const INK = '#ffffff', DIM = 'rgba(255,255,255,0.74)', YELLOW = '#ffd02e', RED = '#ff6552', GREEN = '#7df0a0', FRIEND = '#86caff', /** The ghost of a time trial, like the jet itself. */ GHOST = '#a8ecff', /** Shortcuts of a race course. */ DARE = '#45ecc9';
export const FONT = '-apple-system, BlinkMacSystemFont, "Inter Variable", system-ui, sans-serif';
/** The same letters, but Hud.text gives every digit equal room, so changing numbers don't jitter. */
export const NUM = `${FONT}, monospace`;
/** The thin instruments around the jet, a reserve running low, and the circle the pilot steers with. */
export const LINE = '#b4f2bd', ORANGE = '#ff9f38', AIM = '#ffa53d';
