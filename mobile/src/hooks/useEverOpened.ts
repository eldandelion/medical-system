import { useState } from 'react';

/**
 * Latch that stays false until `open` becomes true for the first time, then
 * stays true so lazy overlays do not fetch when closed while exit animations
 * still run on subsequent closes.
 */
export function useEverOpened(open: boolean): boolean {
  const [everOpened, setEverOpened] = useState(open);
  if (open && !everOpened) {
    setEverOpened(true);
  }
  return everOpened || open;
}
