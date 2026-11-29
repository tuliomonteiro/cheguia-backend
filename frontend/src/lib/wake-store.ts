type Listener = (waking: boolean) => void;

// Whether the API is currently believed to be booting. Set by api.ts while it
// waits on a cold start, read by the banner that explains the delay.
let waking = false;
const listeners = new Set<Listener>();

export function isWaking(): boolean {
  return waking;
}

export function setWaking(next: boolean) {
  if (waking === next) return;
  waking = next;
  listeners.forEach((listener) => listener(next));
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
