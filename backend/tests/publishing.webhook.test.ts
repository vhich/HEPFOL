import assert from "node:assert/strict";
import {
  createCipheriv,
  createHash,
  createHmac,
  randomBytes,
} from "node:crypto";
import { describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "../src/config/env";
import type { PostproxyClient } from "../src/lib/postproxy";
import {
  createWebhookService,
  verifyPostproxyWebhookSignature,
} from "../src/services/publishing/webhook.service";

describe("Postproxy webhook signature verification", () => {
  it("verifies the timestamp-prefixed raw body and rejects modified payloads", () => {
    const secret = "local-webhook-test-secret";
    const timestamp = "1770000000";
    const body = Buffer.from(
      JSON.stringify({
        id: "whevt_123",
        object: "event",
        type: "profile.disconnected",
        data: { object: { id: "prof_123" } },
      }),
    );
    const digest = createHmac("sha256", secret)
      .update(`${timestamp}.`)
      .update(body)
      .digest("hex");
    const header = `t=${timestamp},v1=${digest}`;

    assert.equal(verifyPostproxyWebhookSignature(body, header, secret), true);
    assert.equal(
      verifyPostproxyWebhookSignature(
        Buffer.from(`${body.toString()} `),
        header,
        secret,
      ),
      false,
    );
    assert.equal(verifyPostproxyWebhookSignature(body, "invalid", secret), false);
  });

  it("applies profile status events once and returns success for duplicate delivery IDs", async () => {
    const secret = "local-webhook-test-secret";
    const timestamp = "1770000000";
    const payload = {
      id: "whevt_456",
      object: "event",
      type: "profile.disconnected",
      created_at: "2030-01-01T10:00:00Z",
      data: { object: { id: "prof_456" } },
    };
    const rawBody = Buffer.from(JSON.stringify(payload));
    const signature = createHmac("sha256", secret)
      .update(`${timestamp}.`)
      .update(rawBody)
      .digest("hex");
    const deliveries = new Map<string, Record<string, unknown>>();
    const accountUpdates: Array<Record<string, unknown>> = [];
    const placementUpdates: Array<Record<string, unknown>> = [];
    const fakeClient = {
      from(table: string) {
        let operation: "insert" | "update" | "select" | undefined;
        let values: Record<string, unknown> = {};
        const filters: Record<string, unknown> = {};
        const builder = {
          insert(input: Record<string, unknown>) {
            operation = "insert";
            values = input;
            return this;
          },
          update(input: Record<string, unknown>) {
            operation = "update";
            values = input;
            return this;
          },
          select() {
            if (!operation) operation = "select";
            return this;
          },
          eq(key: string, value: unknown) {
            filters[key] = value;
            return this;
          },
          maybeSingle() {
            const row = deliveries.get(String(filters.delivery_id)) ?? null;
            return Promise.resolve({ data: row, error: null });
          },
          then(resolve: (result: unknown) => unknown, reject: (error: unknown) => unknown) {
            if (table === "webhook_events" && operation === "insert") {
              const deliveryId = String(values.delivery_id);
              if (deliveries.has(deliveryId)) {
                return Promise.resolve({ data: null, error: { code: "23505" } }).then(
                  resolve,
                  reject,
                );
              }
              deliveries.set(deliveryId, { ...values });
              return Promise.resolve({ data: null, error: null }).then(resolve, reject);
            }
            if (table === "webhook_events" && operation === "update") {
              const row = deliveries.get(String(filters.delivery_id));
              if (row) Object.assign(row, values);
            }
            if (table === "connected_accounts" && operation === "update") {
              accountUpdates.push({ ...filters, ...values });
            }
            if (table === "placements" && operation === "update") {
              placementUpdates.push({ ...filters, ...values });
            }
            return Promise.resolve({ data: null, error: null }).then(resolve, reject);
          },
        };
        return builder;
      },
    } as unknown as SupabaseClient;
    const service = createWebhookService(
      fakeClient,
      secret,
      {} as PostproxyClient,
    );

    const result = await service.receive(
      rawBody,
      `t=${timestamp},v1=${signature}`,
      payload.id,
      payload.type,
      payload,
    );
    assert.deepEqual(result, { duplicate: false });
    assert.equal(deliveries.get(payload.id)?.status, "processed");
    assert.equal(accountUpdates[0]?.postproxy_profile_id, "prof_456");
    assert.equal(accountUpdates[0]?.status, "disconnected");
    assert.equal(typeof accountUpdates[0]?.updated_at, "string");

    const duplicate = await service.receive(
      rawBody,
      `t=${timestamp},v1=${signature}`,
      payload.id,
      payload.type,
      payload,
    );
    assert.deepEqual(duplicate, { duplicate: true });
    assert.equal(accountUpdates.length, 1);

    const placementPayload = {
      id: "whevt_placement",
      object: "event",
      type: "placement.orphaned",
      data: { object: { id: "placement_456" } },
    };
    const placementRawBody = Buffer.from(JSON.stringify(placementPayload));
    const placementSignature = createHmac("sha256", secret)
      .update(`${timestamp}.`)
      .update(placementRawBody)
      .digest("hex");
    await service.receive(
      placementRawBody,
      `t=${timestamp},v1=${placementSignature}`,
      placementPayload.id,
      placementPayload.type,
      placementPayload,
    );
    assert.equal(placementUpdates[0]?.postproxy_placement_id, "placement_456");
    assert.equal(placementUpdates[0]?.status, "orphaned");
  });

  it("verifies webhook secrets stored encrypted in the database", async () => {
    const secret = "workspace-specific-webhook-secret";
    const iv = randomBytes(12);
    const cipher = createCipheriv(
      "aes-256-gcm",
      createHash("sha256")
        .update(`postproxy-webhook-secret:${env.supabaseServiceKey}`)
        .digest(),
      iv,
    );
    const encryptedSecret = Buffer.concat([
      cipher.update(secret, "utf8"),
      cipher.final(),
    ]);
    const endpointRows = [
      {
        secret_ciphertext: encryptedSecret.toString("hex"),
        secret_iv: iv.toString("hex"),
        secret_auth_tag: cipher.getAuthTag().toString("hex"),
      },
    ];
    const deliveries = new Map<string, Record<string, unknown>>();
    const fakeClient = {
      from(table: string) {
        let operation: "insert" | "update" | "select" | undefined;
        let values: Record<string, unknown> = {};
        const filters: Record<string, unknown> = {};
        const builder = {
          insert(input: Record<string, unknown>) {
            operation = "insert";
            values = input;
            return this;
          },
          update(input: Record<string, unknown>) {
            operation = "update";
            values = input;
            return this;
          },
          select() {
            operation = "select";
            return this;
          },
          eq(key: string, value: unknown) {
            filters[key] = value;
            return this;
          },
          then(resolve: (result: unknown) => unknown, reject: (error: unknown) => unknown) {
            if (table === "webhook_endpoints" && operation === "select") {
              return Promise.resolve({ data: endpointRows, error: null }).then(
                resolve,
                reject,
              );
            }
            if (table === "webhook_events" && operation === "insert") {
              deliveries.set(String(values.delivery_id), { ...values });
            }
            if (table === "webhook_events" && operation === "update") {
              const row = deliveries.get(String(filters.delivery_id));
              if (row) Object.assign(row, values);
            }
            return Promise.resolve({ data: null, error: null }).then(resolve, reject);
          },
        };
        return builder;
      },
    } as unknown as SupabaseClient;
    const service = createWebhookService(
      fakeClient,
      null,
      {} as PostproxyClient,
    );
    const payload = {
      id: "whevt_encrypted_secret",
      object: "event",
      type: "unhandled.test_event",
      data: { object: {} },
    };
    const rawBody = Buffer.from(JSON.stringify(payload));
    const timestamp = "1770000000";
    const signature = createHmac("sha256", secret)
      .update(`${timestamp}.`)
      .update(rawBody)
      .digest("hex");

    const result = await service.receive(
      rawBody,
      `t=${timestamp},v1=${signature}`,
      payload.id,
      payload.type,
      payload,
    );

    assert.deepEqual(result, { duplicate: false });
    assert.equal(deliveries.get(payload.id)?.status, "processed");
  });
});
