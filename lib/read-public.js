/** Frozen 1.0 read-only public surface (`dsh-trivium/read`) with zero host-framework imports. */
export const READ_CONTRACT_VERSION = 1;

export {
  buildShortMapReport,
  dbPathFor,
  formatHit,
  listIncomingBusiness,
  listNodes,
  openWorkspaceDbReadOnly,
  searchNodes,
} from "./store.js";

export { searchEntity } from "./entity-search.js";
export { listTaskCheckpoints, previewTaskChanges, resumeTask } from "./task-changes.js";
export { createReadSnapshot, getReadSnapshot, queryReadSnapshot, querySnapshotDirectory } from "./read-snapshots.js";
export { checkRevisionIntegrity } from "./integrity.js";
export {
  HOST_DISCOVERY_VERSION,
  hostDiscoveryPath,
  isHostProcessAlive,
  readHostDiscovery,
} from "./host-discovery.js";
