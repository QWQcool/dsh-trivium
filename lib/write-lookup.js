// Project only the fields needed to find possible matches. Sources and revision
// edges are read live for those matches, never inferred from this projection.
const PAGE = 4096;

export function storedPayload(db, id) {
  return typeof db.getPayload === "function" ? db.getPayload(id) : db.get(id)?.payload;
}

function summary(id, payload) {
  const { type, status, name, text, aliases } = payload;
  return { id, payload: { type, status, name, text, aliases } };
}

function limited(error) {
  return error.code === "TDB_QUERY_BUDGET" || error.code === "QueueFull";
}

function indexedIds(db, type) {
  if (!db.indexedLookup || !db.nodeCount) return null;
  try {
    return db.indexedLookup({ type }, Math.max(1, db.nodeCount())).sort((a, b) => a - b);
  } catch (error) {
    if (error.code !== "TDB_INVALID_INPUT" && !limited(error)) throw error;
    return null; // e.g. an older handle without a type index
  }
}

export function* storedRows(db, type) {
  const indexed = indexedIds(db, type);
  const ids = indexed ?? (db.allNodeIds?.() || []).map(Number).sort((a, b) => a - b);
  for (let start = 0; start < ids.length; start += PAGE) {
    const page = ids.slice(start, start + PAGE);
    if (indexed) {
      // Explicit ranges handle sparse IDs. Validate completeness even on
      // handles configured to truncate results at the native row limit.
      const query = `FIND {type:${JSON.stringify(type)}} WHERE _.id >= ${page[0]} AND _.id <= ${page.at(-1)}
        RETURN _.id AS id, _.status AS status, _.name AS name, _.text AS text, _.aliases AS aliases LIMIT ${page.length}`;
      let rows;
      try {
        rows = db.tql(query).sort((a, b) => Number(a.id) - Number(b.id));
      } catch (error) {
        if (!limited(error)) throw error;
      }
      if (rows?.length === page.length && rows.every((row, i) => Number(row.id) === page[i])) {
        for (const row of rows) yield summary(Number(row.id), { ...row, type });
        continue;
      }
    }
    for (const id of page) {
      const payload = storedPayload(db, id);
      if (payload?.type === type) yield summary(id, payload);
    }
  }
}

// One synchronous extraction batch owns this view. Re-read each committed row
// (merges can keep the old body or add aliases). Discard the view on return or
// failure so updates, deletes and retries always begin with a fresh projection.
export function createBatchLookup(db) {
  const types = new Map();
  return {
    rows(type) {
      if (!types.has(type)) {
        const rows = new Map();
        for (const row of storedRows(db, type)) rows.set(row.id, row);
        types.set(type, rows);
      }
      return types.get(type).values();
    },
    refresh(id, type) {
      const rows = types.get(type);
      if (!rows) return;
      const payload = storedPayload(db, id);
      if (payload?.type === type) rows.set(id, summary(id, payload));
      else rows.delete(id);
    },
  };
}
