// Each example owns a full scroll interval, including the last one.
// Derive state from position so reverse scrolling and big jumps need no queue.
export function exampleIndex(progress: number, count: number) {
  return Math.min(count - 1, Math.floor(progress * count));
}
