import assert from "node:assert/strict";
import test from "node:test";
import {
  ACTOR_REQUIRED_MESSAGE,
  SHARED_KEY_NOTES_MESSAGE,
  parseSessionContent,
  parseSessionContentList,
  schedulingErrorMessage,
  sessionContentPath,
  usesSharedOperatorKey,
  validateSessionNotes,
} from "../src/lib/scheduling.ts";
import {
  createSessionContent,
  readSessionContent,
  updateSessionContent,
} from "../src/lib/scheduling-api.ts";

const CONTENT = {
  id: "note-1",
  session_id: "sess-1",
  notes: "Bring a towel",
  video_url: null,
  visibility: "staff",
  created_at: "2026-12-01T00:00:00.000Z",
  updated_at: "2026-12-01T00:00:00.000Z",
};

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function withFetch(impl, run) {
  const original = globalThis.fetch;
  globalThis.fetch = impl;
  try {
    await run();
  } finally {
    globalThis.fetch = original;
  }
}

test("session notes parser and list", () => {
  const parsed = parseSessionContent(CONTENT);
  assert.equal(parsed?.notes, "Bring a towel");
  const list = parseSessionContentList({ ok: true, rows: [CONTENT, { id: "x" }] });
  assert.equal(list?.length, 1);
  assert.match(validateSessionNotes("x".repeat(8001)), /8,000/);
  assert.equal(validateSessionNotes("ok"), null);
});

test("shared operator key is treated as AUTH-1 missing", () => {
  assert.equal(
    usesSharedOperatorKey({ auth_method: "legacy_shared_key", id: null }),
    true,
  );
  assert.equal(
    usesSharedOperatorKey({ auth_method: "staff_key", id: "staff-1" }),
    false,
  );
  assert.equal(
    usesSharedOperatorKey({ auth_method: "admin_session", id: null }),
    true,
  );
  assert.equal(
    schedulingErrorMessage(400, { error: "actor_required" }, "x"),
    ACTOR_REQUIRED_MESSAGE,
  );
  assert.match(SHARED_KEY_NOTES_MESSAGE, /AUTH-1/);
});

test("readSessionContent treats content_not_found as empty, not failure", async () => {
  const connection = { apiBase: "http://localhost:3001", adminKey: "shared" };
  await withFetch(async (input) => {
    assert.equal(
      String(input),
      `http://localhost:3001${sessionContentPath("sess-1")}`,
    );
    return jsonResponse(404, { ok: false, error: "content_not_found" });
  }, async () => {
    const result = await readSessionContent(connection, "sess-1");
    assert.equal(result.kind, "ok");
    if (result.kind === "ok") assert.equal(result.value, null);
  });
});

test("createSessionContent posts notes with staff visibility", async () => {
  const connection = { apiBase: "http://localhost:3001", adminKey: "shared" };
  await withFetch(async (input, init) => {
    assert.equal(init?.method, "POST");
    assert.equal(init?.credentials, "include");
    assert.deepEqual(JSON.parse(init.body), {
      notes: "Bring a towel",
      visibility: "staff",
    });
    return jsonResponse(200, { ok: true, content: CONTENT });
  }, async () => {
    const result = await createSessionContent(connection, "sess-1", {
      notes: "Bring a towel",
    });
    assert.equal(result.kind, "ok");
    if (result.kind === "ok") assert.equal(result.value.notes, "Bring a towel");
  });
});

test("updateSessionContent patches notes", async () => {
  const connection = { apiBase: "http://localhost:3001", adminKey: "shared" };
  await withFetch(async (_input, init) => {
    assert.equal(init?.method, "PATCH");
    assert.deepEqual(JSON.parse(init.body), { notes: "Stay hydrated" });
    return jsonResponse(200, {
      ok: true,
      content: { ...CONTENT, notes: "Stay hydrated" },
    });
  }, async () => {
    const result = await updateSessionContent(connection, "sess-1", {
      notes: "Stay hydrated",
    });
    assert.equal(result.kind, "ok");
  });
});

test("actor errors stay visible instead of failing silently", async () => {
  const connection = { apiBase: "http://localhost:3001", adminKey: "shared" };
  await withFetch(
    async () => jsonResponse(400, { ok: false, error: "staff_user_required" }),
    async () => {
      const result = await createSessionContent(connection, "sess-1", {
        notes: "Bring a towel",
      });
      assert.equal(result.kind, "error");
      if (result.kind === "error") {
        assert.equal(result.error, ACTOR_REQUIRED_MESSAGE);
      }
    },
  );
});
