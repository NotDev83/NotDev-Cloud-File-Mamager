import { test } from "node:test";
import * as assert from "node:assert/strict";
import express from "express";
import fs from "fs";
import os from "os";
import path from "path";
import { once } from "events";
import { registerFileApi } from "./fileApi";

test("file API enforces token scopes and protects project paths", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "notdev-file-api-"));
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "notdev-file-api-outside-"));
  fs.mkdirSync(path.join(root, "docs"));
  fs.writeFileSync(path.join(root, "docs", "readme.txt"), "original");
  fs.writeFileSync(path.join(root, ".env"), "SECRET=do-not-expose");
  fs.mkdirSync(path.join(root, "guarded"));
  fs.writeFileSync(path.join(root, "guarded", ".env"), "KEEP_ME=true");
  fs.writeFileSync(path.join(outside, "outside.txt"), "outside");
  try { fs.symlinkSync(path.join(outside, "outside.txt"), path.join(root, "linked.txt")); } catch {}

  let settings: { apiTokenHash?: string; apiTokenScopes?: Array<"read" | "write" | "delete" | "backup">; apiTokenCreatedAt?: string } = {};
  const app = express();
  app.use(express.json({ limit: "10mb" }));
  registerFileApi(app, root, () => settings, next => { settings = next; });

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  let token = "";

  const call = (url: string, init: RequestInit = {}) => fetch(base + url, {
    ...init,
    headers: { ...(init.headers || {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) }
  });

  try {
    const generated = await call("/api/developer-token/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scopes: ["read", "write", "delete", "backup"] })
    });
    assert.equal(generated.status, 200);
    const generatedBody = await generated.json() as { token: string };
    token = generatedBody.token;
    assert.match(token, /^ndfm_/);
    assert.ok(settings.apiTokenHash);
    assert.notEqual(settings.apiTokenHash, token);

    const list = await call("/api/v1/files");
    assert.equal(list.status, 200);
    const listBody = await list.json() as { entries: Array<{ name: string }> };
    assert.ok(listBody.entries.some(entry => entry.name === "docs"));
    assert.ok(!listBody.entries.some(entry => entry.name === ".env"));
    assert.ok(!listBody.entries.some(entry => entry.name === "linked.txt"));

    const traversal = await call("/api/v1/files/content?path=" + encodeURIComponent("../outside.txt"));
    assert.equal(traversal.status, 400);
    const protectedRead = await call("/api/v1/files/content?path=.env");
    assert.equal(protectedRead.status, 400);

    const read = await call("/api/v1/files/content?path=docs%2Freadme.txt");
    assert.equal(read.status, 200);
    assert.equal((await read.json() as { content: string }).content, "original");

    const write = await call("/api/v1/files/content", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: "docs/readme.txt", content: "updated" })
    });
    assert.equal(write.status, 200);
    assert.equal(fs.readFileSync(path.join(root, "docs", "readme.txt"), "utf8"), "updated");

    const create = await call("/api/v1/files", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: "docs/new.txt", type: "file", content: "new" })
    });
    assert.equal(create.status, 201);

    const rename = await call("/api/v1/files/rename", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: "docs/new.txt", newName: "renamed.txt" })
    });
    assert.equal(rename.status, 200);
    assert.ok(fs.existsSync(path.join(root, "docs", "renamed.txt")));

    const protectedDelete = await call("/api/v1/files?path=guarded", { method: "DELETE" });
    assert.equal(protectedDelete.status, 400);
    assert.ok(fs.existsSync(path.join(root, "guarded", ".env")));

    const backup = await call("/api/v1/backup");
    assert.equal(backup.status, 200);
    const backupBody = await backup.json() as { files: Array<{ path: string }> };
    assert.ok(backupBody.files.some(file => file.path === "docs/readme.txt"));
    assert.ok(!backupBody.files.some(file => file.path === ".env"));
    assert.ok(!backupBody.files.some(file => file.path === "guarded/.env"));

    const revoked = await call("/api/developer-token/revoke", { method: "POST" });
    assert.equal(revoked.status, 200);
    const afterRevoke = await call("/api/v1/files");
    assert.equal(afterRevoke.status, 401);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});
