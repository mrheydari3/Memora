/**
 * The Haptic Lab context.
 *
 * A press has to know whether it is being pressed *inside* the lab, because the
 * switch layer ships limited to the lab until the owner confirms it on a phone.
 * A context rather than a global flag: nothing has to be reset when the route
 * unmounts, and a button rendered outside the lab can never inherit it by
 * accident.
 */
import { createContext, useContext } from 'react';

export const HapticLabContext = createContext(false);

export function useHapticLab(): boolean {
  return useContext(HapticLabContext);
}
