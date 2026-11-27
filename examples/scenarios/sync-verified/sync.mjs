export async function flush(pending, send) {
  while (pending.length > 0) {
    await send(pending[0]);
    pending.shift();
  }
}
