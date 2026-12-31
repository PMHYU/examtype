/**
 * Shape of the admin code: a dash, then 7 to 63 characters without spaces.
 * The browser uses this to decide which lines to ask the server about. The code
 * itself must never reach the browser.
 */
export function isSyncCodeCandidate(line: string): boolean {
  return /^-\S{7,63}$/.test(line);
}
