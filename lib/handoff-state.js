/** Shared by the inbox, workspace open gate and offline relocation. */
import { readFileSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { sanitizeForWrite } from "./hygiene.js";
import { workspaceIdentity } from "./upgrade-state.js";

export const handoffPath = cwd => join(resolve(cwd), ".dsh", "trivium-handoff.json");
export const validHandoffId = value => typeof value === "string" && value.length > 0 && value.length <= 160
  && !/[\x00-\x1f]/.test(value) && sanitizeForWrite(value).ok;

export function readHandoffRecord(file) {
  try {
    const state = JSON.parse(readFileSync(file, "utf8"));
    if (state.version !== 1 || !isAbsolute(state.workspace) || !validHandoffId(state.projectScopeId)
        || !Array.isArray(state.assignments) || !Array.isArray(state.entries)) throw new Error("Invalid handoff record");
    return state;
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw Object.assign(new Error("Handoff state is unavailable; existing data was not replaced."), { code: "HANDOFF_UNREADABLE" });
  }
}

export function readHandoffState(cwd) {
  const state = readHandoffRecord(handoffPath(cwd));
  if (state && state.workspace !== workspaceIdentity(cwd)) {
    throw Object.assign(new Error("The handoff record belongs to another workspace path. Preview relocation before using it here."), {
      status: 409, code: "WORKSPACE_RELOCATION_REQUIRED",
    });
  }
  return state;
}

export function assertHandoffLocation(cwd) {
  try { readHandoffState(cwd); }
  catch (error) {
    // A damaged inbox has a separate diagnostic and must not disable the library.
    if (error.code !== "HANDOFF_UNREADABLE") throw error;
  }
}
