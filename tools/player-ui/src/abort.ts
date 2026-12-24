/** An older TV's browser (Chrome before 66) has no AbortController: what it would stop goes on to its own end there
 *  (its fetch does not look at the signal), only the flag is kept. */
export function newAbort(): AbortController {
  if (typeof AbortController !== 'undefined') return new AbortController();
  const signal = { aborted: false };
  return { signal, abort() { signal.aborted = true; } } as unknown as AbortController;
}
