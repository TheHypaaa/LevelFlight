/**
 * Every action and how each control method triggers it. The controls, the key list, the HUD labels,
 * the touch buttons and the tutorial all read this table, so a new action needs one row here.
 */
export type Method = 'mouse' | 'keyboard' | 'touch' | 'gamepad';
export const METHODS: Record<Method, { name: string; about: string }> = {
  mouse: { name: 'Mouse', about: 'Point where you want to go and the jet flies there. Easiest on a computer.' },
  keyboard: { name: 'Keyboard only', about: 'Arrow keys are the stick. Good for laptops without a mouse.' },
  touch: { name: 'Touch', about: 'Left thumb steers, right thumb fires. For phones and tablets.' },
  gamepad: { name: 'Gamepad', about: 'Left stick flies, triggers speed up and slow down.' },
};

export type Action =
  | 'faster' | 'slower' | 'burner' | 'noseUp' | 'noseDown' | 'rollLeft' | 'rollRight' | 'yawLeft' | 'yawRight'
  | 'gun' | 'missile' | 'flare' | 'swap' | 'arm1' | 'arm2' | 'arm3' | 'arm4' | 'arm5' | 'arm6' | 'target' | 'view' | 'thermal' | 'look' | 'lookBack' | 'scores' | 'pause' | 'skip' | 'gear' | 'hook' | 'vtol' | 'launch' | 'order' | 'regroup' | 'call' | 'again' | 'replays'
  // On foot
  | 'shoot' | 'sights' | 'sprint' | 'crouch' | 'jump' | 'reload' | 'use';

/** Actions that only somebody on foot has. They share keys with the aircraft's, which do nothing then. */
export const AFOOT: readonly Action[] = ['shoot', 'sights', 'sprint', 'crouch', 'jump', 'reload', 'use'];

/** Key codes as in KeyboardEvent.code, plus Mouse0..2 for mouse buttons and Wheel. Numbers are standard gamepad buttons. */
interface Binding { mouse: string[]; keyboard: string[]; pad: number[] }
export const BINDINGS: Record<Action, Binding> = {
  faster: { mouse: ['KeyW'], keyboard: ['KeyW'], pad: [7] },
  slower: { mouse: ['KeyS'], keyboard: ['KeyS'], pad: [6] },
  burner: { mouse: ['ShiftLeft', 'ShiftRight'], keyboard: ['ShiftLeft', 'ShiftRight'], pad: [] },
  noseUp: { mouse: ['ArrowDown'], keyboard: ['ArrowDown'], pad: [] },
  noseDown: { mouse: ['ArrowUp'], keyboard: ['ArrowUp'], pad: [] },
  rollLeft: { mouse: ['ArrowLeft', 'KeyA'], keyboard: ['ArrowLeft'], pad: [] },
  rollRight: { mouse: ['ArrowRight', 'KeyD'], keyboard: ['ArrowRight'], pad: [] },
  yawLeft: { mouse: ['KeyQ'], keyboard: ['KeyA'], pad: [] },
  yawRight: { mouse: ['KeyE'], keyboard: ['KeyD'], pad: [] },
  gun: { mouse: ['Mouse0'], keyboard: ['Space'], pad: [5] },
  missile: { mouse: ['Space'], keyboard: ['KeyE', 'Enter'], pad: [0] },
  flare: { mouse: ['KeyF'], keyboard: ['KeyF'], pad: [1] },
  swap: { mouse: ['Wheel', 'KeyX'], keyboard: ['KeyQ', 'KeyX'], pad: [2] },
  // Pick a carried weapon, from left to right on the weapons panel
  arm1: { mouse: ['Digit1'], keyboard: ['Digit1'], pad: [] },
  arm2: { mouse: ['Digit2'], keyboard: ['Digit2'], pad: [] },
  arm3: { mouse: ['Digit3'], keyboard: ['Digit3'], pad: [] },
  arm4: { mouse: ['Digit4'], keyboard: ['Digit4'], pad: [] },
  arm5: { mouse: ['Digit5'], keyboard: ['Digit5'], pad: [] },
  arm6: { mouse: ['Digit6'], keyboard: ['Digit6'], pad: [] },
  target: { mouse: ['KeyT', 'KeyR'], keyboard: ['KeyR', 'KeyT'], pad: [3] },
  again: { mouse: ['KeyR'], keyboard: ['KeyR'], pad: [3] }, // Shares its keys with the target: a race has none
  view: { mouse: ['KeyV'], keyboard: ['KeyV'], pad: [11] },
  thermal: { mouse: ['KeyI'], keyboard: ['KeyI'], pad: [] }, // On a gamepad it is two buttons at once, see `readPad`
  look: { mouse: ['Mouse2', 'AltLeft'], keyboard: ['AltLeft'], pad: [10] },
  lookBack: { mouse: ['KeyC', 'Mouse1'], keyboard: ['KeyC'], pad: [4] },
  scores: { mouse: ['Tab'], keyboard: ['Tab'], pad: [8] },
  pause: { mouse: ['Escape'], keyboard: ['Escape'], pad: [9] },
  gear: { mouse: ['KeyG'], keyboard: ['KeyG'], pad: [13] },
  hook: { mouse: ['KeyH'], keyboard: ['KeyH'], pad: [14] },
  vtol: { mouse: ['KeyB'], keyboard: ['KeyB'], pad: [14] }, // Shares its gamepad button with the hook: jets that hover have none
  launch: { mouse: ['KeyL'], keyboard: ['KeyL'], pad: [12] },
  order: { mouse: ['KeyZ'], keyboard: ['KeyZ'], pad: [12] }, // Shares its gamepad button with the catapult: one is for the deck, the other for the air
  regroup: { mouse: ['KeyJ'], keyboard: ['KeyJ'], pad: [15] }, // Shares its gamepad button with skipping a step, which only lessons have
  call: { mouse: ['KeyK'], keyboard: ['KeyK'], pad: [] }, // On a gamepad it is two buttons at once, see `readPad`
  replays: { mouse: ['KeyP'], keyboard: ['KeyP'], pad: [] }, // On a gamepad and on touch screens they open from the pause screen
  skip: { mouse: ['KeyN'], keyboard: ['KeyN'], pad: [15] },
  // On foot, where nothing above counts but the scores, the pause and the replays. Walking is always W, A, S and D.
  shoot: { mouse: ['Mouse0'], keyboard: ['Space'], pad: [7] },
  sights: { mouse: ['Mouse2'], keyboard: ['KeyQ'], pad: [6] },
  sprint: { mouse: ['ShiftLeft', 'ShiftRight'], keyboard: ['ShiftLeft', 'ShiftRight'], pad: [10] },
  crouch: { mouse: ['KeyC'], keyboard: ['KeyC'], pad: [1] },
  jump: { mouse: ['Space'], keyboard: ['KeyE'], pad: [0] },
  reload: { mouse: ['KeyR'], keyboard: ['KeyR'], pad: [2] },
  use: { mouse: ['KeyF'], keyboard: ['KeyF'], pad: [3] }, // Also gets a pilot out of a tiltrotor on the enemy's deck
};

/**
 * Where a helicopter's keys differ from a jet's: laid out like the attack helicopters in Battlefield 4. The mouse tilts, W and S
 * climb and sink, A and D turn, and a click fires the pilot's weapon. The gun is the gunner's, who follows the pilot's target.
 */
const NOWHERE = { mouse: [], keyboard: [], pad: [] };
const ROTOR: Partial<Record<Action, Partial<Binding>>> = {
  burner: NOWHERE, hook: NOWHERE, vtol: NOWHERE, launch: NOWHERE,
  rollLeft: { mouse: ['ArrowLeft'] }, rollRight: { mouse: ['ArrowRight'] }, yawLeft: { mouse: ['KeyA'] }, yawRight: { mouse: ['KeyD'] },
  gun: { mouse: ['Space'] }, missile: { mouse: ['Mouse0'] }, swap: { mouse: ['KeyF', 'Wheel'] }, flare: { mouse: ['KeyX'] }, view: { mouse: ['KeyC', 'KeyV'] }, lookBack: { mouse: ['Mouse1'] },
};
/** Whether a helicopter is being flown, so that keys and the hints on the screen follow its layout. The controls set it. */
export const flying = { rotor: false };
/** What triggers an action with a mouse, a keyboard or a gamepad. */
export function keysOf(a: Action, m: 'mouse' | 'keyboard', rotor?: boolean): string[];
export function keysOf(a: Action, m: 'pad', rotor?: boolean): number[];
export function keysOf(a: Action, m: keyof Binding, rotor = flying.rotor): (string | number)[] { return (rotor && ROTOR[a]?.[m]) || BINDINGS[a][m]; }

const PAD = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'Left stick click', 'Right stick click', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right'];
const TOUCH: Partial<Record<Action, string>> = {
  gun: 'Gun', missile: 'Missile', flare: 'Flares', swap: 'Swap', target: 'Target', view: 'View', thermal: 'Thermal', lookBack: 'Behind', scores: 'Scores', pause: 'Pause',
  gear: 'Gear', hook: 'Hook', vtol: 'Hover', launch: 'Launch', order: 'Wingmen', regroup: 'Regroup', call: 'Support', again: 'Restart', replays: 'Replays', faster: 'the slider up', slower: 'the slider down', burner: 'Top of the slider', skip: 'Skip step',
  shoot: 'Fire', sights: 'Aim', crouch: 'Crouch', jump: 'Jump', reload: 'Reload', use: 'Use',
};
const NAMED: Record<string, string> = {
  Mouse0: 'Left click', Mouse1: 'Middle click', Mouse2: 'Right click', Wheel: 'Mouse wheel', ShiftLeft: 'Shift', AltLeft: 'Left Alt', Escape: 'Esc',
  ArrowUp: 'Up arrow', ArrowDown: 'Down arrow', ArrowLeft: 'Left arrow', ArrowRight: 'Right arrow',
};
const codeName = (c: string): string => NAMED[c] ?? c.replace(/^(Key|Digit)/, '');

/** What to call an action's main control, such as "Left click" or "RB". */
export function label(a: Action, m: Method, rotor = flying.rotor): string {
  if (m === 'touch') return TOUCH[a] ?? '';
  if (m === 'gamepad' && (a === 'call' || a === 'thermal')) return `${PAD[BINDINGS.lookBack.pad[0]]} + ${PAD[BINDINGS[a === 'call' ? 'target' : 'view'].pad[0]]}`;
  if (m === 'gamepad') return PAD[BINDINGS[a].pad[0]] ?? '';
  return codeName(keysOf(a, m, rotor)[0] ?? '');
}

/** The same inside a sentence: "RB", or "the Gun button" on a touch screen. */
export const say = (a: Action, m: Method): string => (m === 'touch' && a !== 'faster' && a !== 'slower' ? `the ${label(a, m)} button` : label(a, m));

/** The key that lifts or lowers a hovering jet. With a mouse, W and S move it instead. */
export const liftKey = (rise: boolean, m: Method): Action => (m === 'mouse' ? (rise ? 'yawRight' : 'yawLeft') : rise ? 'faster' : 'slower');

/** What the sticks do while hovering, in one line. */
export const HOVER_KEYS: Record<Method, string> = {
  mouse: 'W and S move forward and back, A and D slide, E goes up and Q goes down. The nose follows the mouse',
  keyboard: 'W and S go up and down, arrows move, A and D turn',
  touch: 'The slider goes up and down, a thumb on the left moves and turns, and a full push sideways also slides',
  gamepad: 'RT and LT go up and down, the left stick moves, the right stick turns and aims the nose',
};

/** What the sticks do in a helicopter, in one line. */
export const ROTOR_KEYS: Record<Method, string> = {
  mouse: 'W and S go up and down, the mouse tilts, A and D turn. Tilt forward to fly forward',
  keyboard: 'W and S go up and down, the arrows tilt, A and D turn. Tilt forward to fly forward',
  touch: 'The slider goes up and down, your left thumb tilts. Push it forward to fly forward',
  gamepad: 'RT and LT go up and down, the left stick tilts, the right stick turns. Tilt forward to fly forward',
};

const SPEED = 'Hold W to go faster, without the afterburner, and S to go slower. Let go to return to the base speed. On the ground they set the throttle';
/** The controls list shown in the menus. */
export function keyRows(m: Method): [string, string][] {
  const l = (a: Action) => label(a, m, false), all = (a: Action) => (m === 'mouse' || m === 'keyboard' ? [...new Set(BINDINGS[a][m].map(codeName))].join(' or ') : l(a));
  const steer: Record<Method, [string, string][]> = {
    mouse: [['Mouse', 'Aim. The jet flies toward the orange circle'], ['W / S', SPEED], ['Shift', 'Hold for the afterburner. It burns for 16 seconds and then fills up again'], ['A / D, Q / E', 'Roll, rudder'], ['Arrow keys', 'Fly by stick instead of mouse']],
    keyboard: [['Down / Up arrow', 'Nose up, nose down'], ['Left / Right arrow', 'Bank. Bank first, then hold Down to turn'], ['W / S', SPEED], ['Shift', 'Hold for the afterburner'], ['A / D', 'Rudder, for small corrections']],
    touch: [['Left half', 'Put a thumb down and drag. The jet flies that way'], ['Speed slider', 'The middle is the base speed. Slide up to go faster and down to go slower. The yellow top is afterburner, the bottom is brake']],
    gamepad: [['Left stick', 'Fly. Pull back for nose up'], ['Right stick', 'Rudder, left and right'], ['RT', 'Hold to go faster. All the way for afterburner'], ['LT', 'Hold to go slower. All the way to brake. Let go of both to return to the base speed']],
  };
  const rows: [string, string][] = [
    [all('gun'), 'Gun. Put the green circle on the yellow one ahead of the target'], [all('missile'), 'Fire the chosen weapon. Missiles need a lock first, rockets and bombs do not'], [all('swap'), `Next weapon${m === 'mouse' || m === 'keyboard' ? ', or 1 to 6 to pick one' : ''}`],
    [all('flare'), 'Flares. Wait until the missile is close'], [all('target'), 'Next target'], [all('order'), 'Send your wingmen after your target, or have them cover you. Hold it to let them attack freely'], [all('regroup'), 'Call your wingmen back beside you, holding their fire. Again to have them cover you'], [m === 'gamepad' ? label('call', m) : all('call'), 'Call in the drones or the B-21 that your scorestreak has earned, at your target'], [all('gear'), 'Landing gear up or down'], [all('hook'), 'Tail hook, for landing on the carrier'], [all('vtol'), `F-35B: hover on or off. ${HOVER_KEYS[m]}`], [all('launch'), 'Fire the catapult. After stopping on deck, go back to it'], [all('again'), 'In a time trial: start the lap again'], [all('view'), 'Change camera: behind, cockpit, nose'], [m === 'gamepad' ? l('thermal') : all('thermal'), 'Thermal view on or off, in the cockpits of the jets with a helmet display: F-22, F-35B, Su-57, YF-23 and J-50. In the B-21 each press goes on: see through the plane, night vision, thermal, off'], [{ mouse: 'Right click or Left Alt', keyboard: 'Left Alt and arrows', touch: 'Right half', gamepad: 'Left stick click and right stick' }[m], m === 'touch' ? 'Drag on an empty spot to look around. Let go to look ahead again' : 'Hold to look around while the jet keeps its course'], [all('lookBack'), 'Look back'], [all('scores'), 'Scores'], [m === 'mouse' || m === 'keyboard' ? all('replays') : `${l('pause')}, then Replays`, 'Watch your best moments of the match again'], [all('pause'), 'Pause'],
  ];
  return [...steer[m], ...rows];
}
/** The same for helicopters: only what differs from a jet. */
export function rotorRows(m: Method): [string, string][] {
  const all = (a: Action) => (m === 'mouse' || m === 'keyboard' ? keysOf(a, m, true).map(codeName).join(' or ') : label(a, m, true));
  const steer: Record<Method, [string, string][]> = {
    mouse: [['Mouse', 'Tilt. Push it forward to dip the nose and fly forward, move it sideways to bank. The helicopter stays the way you leave it'], ['W / S', 'More lift, less lift. Leaning costs height, so hold W to fly fast and level'], ['A / D', 'Turn left, turn right'], ['Arrow keys', 'Tilt without the mouse']],
    keyboard: [['Up / Down arrow', 'Tilt forward to fly forward, back to slow down'], ['Left / Right arrow', 'Tilt sideways'], ['W / S', 'More lift, less lift'], ['A / D', 'Turn left, turn right']],
    touch: [['Left half', 'Put a thumb down and drag to tilt. Forward flies forward, sideways turns'], ['Slider', 'Up for more lift, down for less. Let go to hold your height']],
    gamepad: [['Left stick', 'Tilt. Push forward to fly forward'], ['Right stick', 'Turn, left and right'], ['RT / LT', 'More lift, less lift']],
  };
  return [...steer[m], [all('missile'), 'Fire the chosen weapon. Rockets go where the nose points'], [all('swap'), `Next weapon${m === 'mouse' || m === 'keyboard' ? ', or 1 to 3 to pick one' : ''}`], [all('gun'), 'Gun. Your gunner keeps it on your target, as far to the side as it turns'], [all('flare'), 'Flares'], [all('view'), 'Change camera: behind, nose'], [all('lookBack'), 'Look back']];
}
/** And on foot. */
export function footRows(m: Method): [string, string][] {
  const all = (a: Action) => (m === 'mouse' || m === 'keyboard' ? BINDINGS[a][m].filter((c) => c !== 'ShiftRight').map(codeName).join(' or ') : label(a, m, false));
  const move: Record<Method, [string, string][]> = {
    mouse: [['W, A, S, D', 'Walk'], ['Mouse', 'Look around']],
    keyboard: [['W, A, S, D', 'Walk'], ['Arrow keys', 'Look around']],
    touch: [['Left half', 'Put a thumb down and drag to walk. Push all the way forward to run'], ['Right half', 'Drag to look around. Dragging on the Fire button looks around too']],
    gamepad: [['Left stick', 'Walk'], ['Right stick', 'Look around']],
  };
  return [...move[m], [all('shoot'), 'Fire'], [all('sights'), m === 'touch' ? 'Look down the sights, and again to stop' : 'Hold to look down the sights'], ...(m === 'touch' ? [] : [[all('sprint'), m === 'gamepad' ? 'Run' : 'Hold to run']] as [string, string][]), [all('crouch'), 'Crouch, and again to stand up. You shoot straighter and are harder to hit'], [all('jump'), 'Jump'], [all('reload'), 'Reload'], [all('use'), 'Get out on the enemy deck. Hold it to set a charge or to get back in']];
}
