export async function flush(pending, send) {
  const batch = pending.splice(0);
  for (const edit of batch) await send(edit);
}
