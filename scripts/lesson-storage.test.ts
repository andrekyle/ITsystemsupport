import assert from "node:assert/strict";
import { test } from "node:test";
import { createLessonStorage } from "../src/lib/lessonStorage";

function store(full = false) {
  const data = new Map<string, string>();
  return {
    data,
    full,
    getItem(key: string) { return data.get(key) ?? null; },
    setItem(key: string, value: string) {
      if (this.full) throw new DOMException("Full", "QuotaExceededError");
      data.set(key, value);
    },
    removeItem(key: string) { data.delete(key); },
  };
}

test("quota failure preserves newest lesson state across reload without deleting other records", async () => {
  const local = store(true), session = store();
  local.data.set("step", "1");
  local.data.set("other-work", "keep");
  const saved = createLessonStorage(() => local, () => session, "investec");
  assert.equal(await saved.save("step", "4", async () => { throw Error("offline"); }), "session");
  const reloaded = createLessonStorage(() => local, () => session, "investec");
  assert.equal(reloaded.read("step"), "4");
  assert.equal(local.getItem("other-work"), "keep");
  local.full = false;
  assert.equal(await reloaded.save("step", "5"), "local");
  assert.equal(createLessonStorage(() => local, () => session, "investec").read("step"), "5");
  assert.equal(session.data.size, 0);
});

test("cloud fallback receives the latest quiz payload when local storage is full", async () => {
  const local = store(true), session = store();
  const saved = createLessonStorage(() => local, () => session, "investec");
  const value = JSON.stringify({ answers: { q1: 2 } });
  let uploaded = "";
  assert.equal(await saved.save("quiz", value, async (key, payload) => {
    assert.equal(key, "quiz"); uploaded = payload;
  }), "cloud");
  assert.equal(uploaded, value);
  assert.equal(saved.read("quiz"), value);
});

test("unavailable storage and cloud report memory-only state without crashing", async () => {
  const unavailable = () => { throw Error("storage disabled"); };
  const saved = createLessonStorage(unavailable, unavailable, "investec");
  assert.equal(saved.read("step"), null);
  assert.equal(await saved.save("step", "3", async () => { throw Error("offline"); }), "memory");
  assert.equal(saved.read("step"), "3");
});

test("fallback values remain tenant and profile scoped", async () => {
  const local = store(true), session = store();
  await createLessonStorage(() => local, () => session, "investec").save("learner-a", "2");
  assert.equal(createLessonStorage(() => local, () => session, "discovery").read("learner-a"), null);
  assert.equal(createLessonStorage(() => local, () => session, "investec").read("learner-b"), null);
});
