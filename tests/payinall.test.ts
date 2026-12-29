import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

test("Payinall | bayi, sabit tutar, tekil kayıt, mutabakat ve fiyatlar", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "rentpos-test-"));
  Object.assign(process.env, {
    RENTPOS_DIR: dir,
    ADMIN_EMAIL: "",
    PAYINALL_MODE: "live",
    PAYINALL_MAIN_ID: "main",
    PAYINALL_SECRET: "fixture",
    PAYINALL_MAIN_UUID: randomUUID(),
    PAYINALL_INTEGRATOR_ID: "main",
    APP_URL: "https://panel.example.org",
    PAYINALL_LINK_AMOUNT_FIELD: "testAmount",
    PAYINALL_LINK_SUB_FIELD: "testSub",
    PAYINALL_LINK_REF_FIELD: "testRef",
    PAYINALL_REPORT_LINK_FIELD: "testLink",
    PAYINALL_LINK_UNIT: "kurus",
    PAYINALL_REPORT_UNIT: "TRY",
    PAYINALL_CHECKOUT_HOST: "checkout.example.org",
  });
  let issued = 0,
    reference = "",
    valid = false;
  const uuid = randomUUID();
  // No network passthrough, even for the live-only price route.
  t.mock.method(globalThis, "fetch", async (url: string, opts: RequestInit) => {
    const body = JSON.parse(String(opts.body));
    if (url.endsWith("/listAllMerchantInfo"))
      return Response.json({
        success: true,
        entegratorMerchantId: "main",
        merchantCount: 1,
        merchants: [
          {
            merchantId: "sub",
            companyName: "Test",
            pricingStatus: "available",
            rates: [
              {
                product: "virtual_pos",
                currency: "TRY",
                usageMode: "NEXT_DAY",
                bankKey: "default",
                cardSegment: "all",
                installment: 1,
                rate: "3.00",
              },
            ],
          },
        ],
      });
    if (url.endsWith("/createpaylink")) {
      issued++;
      assert.equal(body.testSub, "sub");
      assert.equal(body.testAmount, 12345);
      assert.equal(body.merchantId, "main");
      reference = body.testRef;
      return Response.json({
        success: true,
        paymentUrl: "https://checkout.example.org/pay/test",
        linkId: "L1",
      });
    }
    if (url.endsWith("/listAllMerchantPayorder")) {
      const r = {
        MerchantId: "sub",
        TransactionId: reference,
        TransactionType: "Satış",
        Amount: 123.45,
        Status: "Başarılı",
        Currency: "TRY",
        DateUpdate: new Date().toISOString(),
      };
      return Response.json({
        entegratorMerchantId: "main",
        virtualPos: {
          list: [
            { ...r, Amount: 1 },
            { ...r, MerchantId: "other" },
            { ...r, Currency: "EUR" },
            ...(valid ? [r, r] : []),
          ],
        },
      });
    }
    if (url.endsWith("/sale-prices/next-day")) {
      assert.equal(opts.method, "PUT");
      assert.equal(body.rates.length, 12);
      assert.match(
        (opts.headers as Record<string, string>)["X-Signature"],
        /^[0-9a-f]{128}$/,
      );
      return Response.json({
        rates: body.rates,
        submerchant_id: uuid,
        approval_required: false,
        valor_days: 1,
      });
    }
    throw Error("Unexpected test request");
  });
  const api = await import("../lib/payinall");
  const sql = (await import("../lib/db")).db();
  t.after(() => {
    sql.close();
    rmSync(dir, { recursive: true, force: true });
  });
  assert.equal(api.decimal("123,45", 2), 12345);
  assert.ok(Number.isNaN(api.decimal("1.005", 2)));
  assert.throws(() => api.percent("100.0001"));
  assert.equal(
    api.safeLink("https://checkout.example.org.bad.example/path"),
    false,
  );
  assert.equal((await api.checkDirectory()).ok, true);
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM pay_scope").get()?.n, 0);
  assert.equal(api.merchants().length, 0);
  await api.directory();

  const nonce = randomUUID();
  await assert.rejects(api.issue(1, 12345, nonce, ""));
  const { importCustomers } = await import("../lib/transfer");
  const row = {
    id: "sub",
    company: "Test",
    name: "Test",
    email: "test@example.org",
    phone: "",
  };
  assert.throws(() =>
    importCustomers(
      [row, { ...row, id: "unknown", email: "other@example.org" }],
      42,
    ),
  );
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM users").get()?.n, 0);
  importCustomers([row], 42);
  assert.equal(api.merchant(1)?.id, "sub");
  assert.throws(() => importCustomers([row], 42));
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM users").get()?.n, 1);

  sql.prepare("UPDATE pay_merchants SET uid=1,uuid=?,version=?,draft=?").run(
    uuid,
    randomUUID(),
    JSON.stringify(
      api.installments.map((i) => ({
        installment: i,
        cost: "1.2500",
        rate: "2.7500",
      })),
    ),
  );
  await api.publish(api.merchant(1)!);
  assert.ok(api.merchant(1)?.published);
  await api.issue(1, 12345, nonce, "");
  await api.issue(1, 12345, nonce, "");
  assert.equal(issued, 1);
  const sync = () => api.reconcile("2026-01-01", "2026-01-02");
  assert.equal((await sync()).skipped, 3);
  assert.equal(
    sql.prepare("SELECT state FROM pay_links").get()?.state,
    "Beklemede",
  );
  valid = true;
  assert.equal((await sync()).count, 1);
  assert.equal((await sync()).count, 0);
  assert.equal(
    sql.prepare("SELECT state FROM pay_links").get()?.state,
    "Ödendi",
  );
  assert.equal(
    sql.prepare("SELECT sum(amount) n FROM transactions").get()?.n,
    12345,
  );
});
