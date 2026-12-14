// Owner: Denys Stepanenko (@ezpectus)
// Files: test/integration/http-layer.test.ts
// Regression for inc-012: before the fix, a malformed JSON body got
// 500 INTERNAL_ERROR (client fault reported as server fault) and unknown
// routes got express's HTML 404 page — both breaking the uniform
// {error: CODE} contract. These tests exercise the HTTP edge only;
// they never reach the database.
import { describe, expect, it, beforeAll, afterAll } from "vitest";
import type { Server } from "node:http";
import { createApp } from "../../src/app";

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve());
  });
  const address = server.address();
  if (typeof address === "object" && address !== null) {
    baseUrl = `http://127.0.0.1:${address.port}`;
  }
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

describe("HTTP edge contract", () => {
  it("malformed JSON body is a 400 INVALID_JSON, not a 500", async () => {
    const res = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{invalid json",
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "INVALID_JSON" });
  });

  it("unknown api route is a JSON 404, not an HTML page", async () => {
    const res = await fetch(`${baseUrl}/api/definitely-not-a-route`);
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({ error: "NOT_FOUND" });
  });

  it("valid JSON failing domain validation is a 400 with a domain code", async () => {
    const res = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(typeof body.error).toBe("string");
    expect(body.error).not.toBe("INTERNAL_ERROR");
  });

  it("health endpoint answers without the database", async () => {
    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });
});
