export function exportRecords(records, format = "text") {
  if (format !== "text") throw new Error(`Unknown format: ${format}`);
  return records.map(({ name, amount }) => `${name}: ${amount}`).join("\n");
}
