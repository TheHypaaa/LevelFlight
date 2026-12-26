/** Fuel, in matches and missions that count it. A tank is 1 when full, and lasts longest without the afterburner. */
export const FUEL = {
  /** Seconds a full tank lasts at full thrust without the afterburner, and with it. At the base speed it is about nine minutes. */
  dry: 340, burner: 130,
  /** With an empty tank the engine keeps to this share of its dry thrust and has no afterburner. It never stops, so everybody gets home. */
  reserve: 0.55,
  /** Below this the pilot is told to look for the tanker. */
  low: 0.3,
  /** Seconds to fill an empty tank after stopping on a deck or runway. */
  service: 8,
};
/** Afterburner reserve, in matches that don't count fuel. It runs down while the afterburner is lit and refills by itself. */
export const BOOST = {
  /** Seconds of full afterburner in a full reserve, and to fill an empty one. */
  burn: 16, refill: 24,
  /** Share that has to be there before the afterburner lights again, so that it does not flicker. */
  relight: 0.12,
};
/** Share of a jet's drag that disappears right behind another one, in its slipstream. */
export const SLIPSTREAM = 0.34;
/** In place of an amount of fuel: nobody counts it for this aircraft. */
export const NO_LIMIT = -1;

/** Share of a tank burnt in a second. `engine` is as in `FlightState`: 0 to 1 dry, up to 2 with the afterburner. */
export const fuelUse = (engine: number): number => Math.min(1, engine) / FUEL.dry + Math.max(0, engine - 1) * (1 / FUEL.burner - 1 / FUEL.dry);
/** Seconds the fuel lasts at the engine setting. */
export const fuelTime = (fuel: number, engine: number): number => fuel / Math.max(1e-6, fuelUse(engine));
