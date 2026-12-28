/** Hands out ids that are unique across everything in the world. */
export function idSource() {
  let next = 1;
  return () => next++;
}
