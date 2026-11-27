// Corrected control for the evidence exercise. Use the original sync tests.
export async function flush(pending, send) {
  while (pending.length > 0) {
    await send(pending[0]);
    pending.shift();
  }
}
