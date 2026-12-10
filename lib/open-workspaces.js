// Shared with document reads so checking ownership never opens a database.
export const openWorkspaces = new Map();

export function cwdForDb(db) {
  for (const [cwd, handle] of openWorkspaces) {
    if (handle === db) return cwd;
  }
  return "";
}
