const LOCAL_ITEMS_KEY = "job_finder_tracker_items_v1";
const LOCAL_META_KEY = "job_finder_tracker_meta_v1";

export const ACTIVE_STAGES = ["saved", "applied", "interview"];

export function isActiveStage(stage) {
  return ACTIVE_STAGES.includes(stage || "saved");
}

export function countActiveApplications(apps) {
  if (!Array.isArray(apps)) return 0;
  return apps.filter((app) => isActiveStage(app.stage)).length;
}

function readJson(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function getMetaStore() {
  return readJson(LOCAL_META_KEY, {});
}

export function getCardMeta(app) {
  const store = getMetaStore();
  if (app?.id && store[app.id]) return store[app.id];
  if (app?.job_id && store[`job:${app.job_id}`]) return store[`job:${app.job_id}`];
  return {};
}

export function setCardMeta(app, metaPatch) {
  if (!app) return;
  const store = getMetaStore();
  const existing = getCardMeta(app);
  const merged = { ...existing, ...metaPatch };
  if (app.id) {
    store[app.id] = merged;
  }
  if (app.job_id) {
    store[`job:${app.job_id}`] = merged;
  }
  writeJson(LOCAL_META_KEY, store);
  return merged;
}

export function removeCardMeta(app) {
  if (!app) return;
  const store = getMetaStore();
  if (app.id) delete store[app.id];
  if (app.job_id) delete store[`job:${app.job_id}`];
  writeJson(LOCAL_META_KEY, store);
}

export function normalizeApplication(raw) {
  const meta = getCardMeta(raw);
  const createdAt = raw.created_at || new Date().toISOString();
  const appliedAt = raw.applied_at || createdAt.slice(0, 10);
  const stageChangedAt =
    meta.stageChangedAt ||
    raw.stageChangedAt ||
    raw.updated_at ||
    createdAt;

  return {
    ...raw,
    id: String(raw.id),
    job_id: raw.job_id || "",
    title: meta.title ?? raw.title ?? "",
    company: meta.company ?? raw.company ?? "",
    link: meta.link ?? raw.link ?? "",
    stage: raw.stage || "saved",
    notes: raw.notes ?? "",
    applied_at: appliedAt,
    created_at: createdAt,
    updated_at: raw.updated_at || createdAt,
    location: meta.location ?? raw.location ?? "",
    salary: meta.salary ?? raw.salary ?? "",
    matchScore:
      meta.matchScore !== undefined
        ? meta.matchScore
        : raw.matchScore !== undefined
          ? raw.matchScore
          : null,
    stageChangedAt,
    jobDescription: meta.jobDescription ?? raw.jobDescription ?? "",
  };
}

export function buildJobId(title, company) {
  return `${(title || "").trim()}|${(company || "").trim()}`
    .toLowerCase()
    .replace(/\s+/g, "-");
}

function readLocalItems() {
  const items = readJson(LOCAL_ITEMS_KEY, []);
  return Array.isArray(items) ? items.map(normalizeApplication) : [];
}

function writeLocalItems(items) {
  writeJson(LOCAL_ITEMS_KEY, items);
}

export function listLocalApplications() {
  return readLocalItems();
}

export async function listApplications({ token, apiPost, forceLocal = false }) {
  if (!token || forceLocal) {
    return { items: readLocalItems(), source: "local" };
  }

  const res = await apiPost(
    "/tracker",
    null,
    { Authorization: `Bearer ${token}` },
    "GET"
  );
  const rawApps = res?.data?.applications || [];
  const normalized = rawApps.map(normalizeApplication);
  writeLocalItems(normalized);
  return { items: normalized, source: "api" };
}

export async function createApplication({ token, apiPost, payload }) {
  const now = new Date().toISOString();
  const jobId = payload.job_id || buildJobId(payload.title, payload.company);
  const metaPayload = {
    title: payload.title.trim(),
    company: payload.company.trim(),
    link: (payload.link || "").trim(),
    location: (payload.location || "").trim(),
    salary: (payload.salary || "").trim(),
    matchScore:
      payload.matchScore !== "" && payload.matchScore !== null && payload.matchScore !== undefined
        ? Number(payload.matchScore)
        : null,
    stageChangedAt: payload.stageChangedAt || now,
    jobDescription: payload.jobDescription || "",
  };

  if (!token) {
    const localId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const newItem = {
      id: localId,
      job_id: jobId,
      title: metaPayload.title,
      company: metaPayload.company,
      link: metaPayload.link,
      stage: payload.stage || "saved",
      notes: (payload.notes || "").trim(),
      applied_at: payload.applied_at || now.slice(0, 10),
      created_at: now,
      updated_at: now,
    };
    setCardMeta(newItem, metaPayload);
    const normalized = normalizeApplication(newItem);
    const existing = readLocalItems();
    writeLocalItems([normalized, ...existing]);
    return normalized;
  }

  const res = await apiPost(
    "/tracker",
    {
      job_id: jobId,
      title: metaPayload.title,
      company: metaPayload.company,
      link: metaPayload.link,
      stage: payload.stage || "saved",
      notes: (payload.notes || "").trim(),
      applied_at: payload.applied_at || now.slice(0, 10),
    },
    { Authorization: `Bearer ${token}` },
    "POST"
  );

  const created = res?.data || {
    id: jobId,
    job_id: jobId,
    title: metaPayload.title,
    company: metaPayload.company,
    link: metaPayload.link,
    stage: payload.stage || "saved",
    notes: (payload.notes || "").trim(),
    applied_at: payload.applied_at || now.slice(0, 10),
    created_at: now,
    updated_at: now,
  };
  setCardMeta(created, metaPayload);
  return normalizeApplication(created);
}

export async function updateApplication({ token, apiPost, currentApp, updates }) {
  const stageChanged = updates.stage && updates.stage !== currentApp.stage;
  const stageChangedAt = updates.stageChangedAt || (stageChanged ? new Date().toISOString() : currentApp.stageChangedAt);

  const metaPatch = {};
  if (updates.title !== undefined) metaPatch.title = updates.title.trim();
  if (updates.company !== undefined) metaPatch.company = updates.company.trim();
  if (updates.link !== undefined) metaPatch.link = updates.link.trim();
  if (updates.location !== undefined) metaPatch.location = updates.location.trim();
  if (updates.salary !== undefined) metaPatch.salary = updates.salary.trim();
  if (updates.matchScore !== undefined) {
    metaPatch.matchScore =
      updates.matchScore !== "" && updates.matchScore !== null
        ? Number(updates.matchScore)
        : null;
  }
  if (stageChangedAt) metaPatch.stageChangedAt = stageChangedAt;
  if (updates.jobDescription !== undefined) metaPatch.jobDescription = updates.jobDescription;

  if (!token) {
    const now = new Date().toISOString();
    setCardMeta(currentApp, metaPatch);
    const items = readLocalItems();
    const nextItems = items.map((item) => {
      if (item.id !== currentApp.id) return item;
      return normalizeApplication({
        ...item,
        ...updates,
        updated_at: now,
        stageChangedAt,
      });
    });
    writeLocalItems(nextItems);
    return nextItems.find((item) => item.id === currentApp.id);
  }

  const backendPatch = {};
  if (updates.stage !== undefined) backendPatch.stage = updates.stage;
  if (updates.notes !== undefined) backendPatch.notes = updates.notes;
  if (updates.applied_at !== undefined) backendPatch.applied_at = updates.applied_at;

  let updatedRow = { ...currentApp, ...backendPatch };
  if (Object.keys(backendPatch).length > 0) {
    const res = await apiPost(
      `/tracker/${currentApp.id}`,
      backendPatch,
      { Authorization: `Bearer ${token}` },
      "PATCH"
    );
    if (res?.data) {
      updatedRow = res.data;
    }
  }

  setCardMeta(updatedRow, metaPatch);
  return normalizeApplication(updatedRow);
}

export async function deleteApplication({ token, apiPost, app }) {
  if (!token) {
    const items = readLocalItems().filter((item) => item.id !== app.id);
    writeLocalItems(items);
    removeCardMeta(app);
    return;
  }

  await apiPost(
    `/tracker/${app.id}`,
    null,
    { Authorization: `Bearer ${token}` },
    "DELETE"
  );
  removeCardMeta(app);
}
