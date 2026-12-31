/** Rows whose name or phone contains the text, ignoring case. Same rule as the server's search. */
export function filterBySearch<T extends { ownerName: string; phone: string }>(rows: T[], search: string): T[] {
  const term = search.trim().toLowerCase();
  return term ? rows.filter((r) => r.ownerName.toLowerCase().includes(term) || r.phone.includes(term)) : rows;
}
