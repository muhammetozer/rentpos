import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

test("Payinall | bayi, sabit tutar, tekil kayıt, mutabakat ve fiyatlar", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "rentpos-test-"));
  const mainId = randomUUID();
  Object.assign(process.env, {
    RENTPOS_DIR: dir,
    ADMIN_EMAIL: "",
    PAYINALL_MODE: "live",
    PAYINALL_MAIN_ID: mainId,
    PAYINALL_SECRET: "fixture",
    PAYINALL_MAIN_UUID: "",
    PAYINALL_INTEGRATOR_ID: "reporting",
    PAYINALL_INTEGRATOR_SECRET: "report-only",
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
    if (url.endsWith("/listAllMerchantInfo")) {
      assert.deepEqual(body, {
        entegratorMerchantId: mainId,
        secretKey: "fixture",
      });
      return Response.json({
        success: true,
        entegratorMerchantId: mainId,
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
    }
    if (url.endsWith("/listSubMerchants")) {
      assert.deepEqual(body, { mainMerchantId: mainId });
      return Response.json({
        success: true,
        data: {
          subMerchants: [
            { company: "Test", email: "ignored@example.org" },
            { merchantId: "sub", email: "test@example.org" },
          ],
        },
      });
    }
    if (url.endsWith("/createpaylink")) {
      issued++;
      assert.equal(body.testSub, "sub");
      assert.equal(body.testAmount, 12345);
      assert.equal(body.merchantId, mainId);
      assert.equal(body.secretKey, "fixture");
      assert.equal(
        body.backrefUrl,
        "https://panel.example.org/api/payinall/return/" + body.testRef,
      );
      reference = body.testRef;
      return Response.json({
        success: true,
        paymentUrl: "https://checkout.example.org/pay/test",
        linkId: "L1",
      });
    }
    if (url.endsWith("/listAllMerchantPayorder")) {
      assert.equal(body.entegratorMerchantId, "reporting");
      assert.equal(body.secretKey, "report-only");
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
        entegratorMerchantId: "reporting",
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
      assert.equal(
        (opts.headers as Record<string, string>)["X-Merchant-Id"],
        mainId,
      );
      assert.equal(
        url,
        "https://payinallposapi.erpapay.com/api/integrations/submerchants/" +
          uuid +
          "/sale-prices/next-day",
      );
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
  assert.equal(api.subUuidAllowed(mainId.toUpperCase()), false);
  assert.equal(api.priceReady, true);
  assert.equal((await api.providerContacts()).size, 1);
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
  const current = api.merchant(1)!;
  await assert.rejects(api.publish({ ...current, uuid: mainId }));
  await assert.rejects(api.publish({ ...current, draft: "[]" }));
  await api.publish(current);
  assert.ok(api.merchant(1)?.published);
  const url = await api.issue(1, 12345, nonce, "");
  assert.equal(url, "https://checkout.example.org/pay/test");
  assert.equal(await api.issue(1, 12345, nonce, ""), url);
  await assert.rejects(api.issue(1, 12346, nonce, ""));
  await assert.rejects(api.issue(1, 12345, nonce, "changed"));
  assert.equal(issued, 1);
  const sync = () => api.reconcile("2026-01-01", "2026-01-02");
  const result = await sync();
  assert.equal(result.skipped, 3);
  assert.equal(result.reasons["Para birimi"], 1);
  assert.equal(result.reasons["Bağlantı uyuşmazlığı"] >= 1, true);
  assert.match(
    String(
      sql
        .prepare("SELECT detail FROM audit_log WHERE event='Satış eşitleme'")
        .get()?.detail,
    ),
    /3 atlandı/,
  );
  assert.equal(
    sql.prepare("SELECT state FROM pay_links").get()?.state,
    "Beklemede",
  );
  valid = true;
  assert.equal((await sync()).count, 1);
  assert.equal((await sync()).count, 0);
  await assert.rejects(api.issue(1, 12345, nonce, ""));
  assert.equal(
    sql.prepare("SELECT state FROM pay_links").get()?.state,
    "Ödendi",
  );
  assert.equal(
    sql.prepare("SELECT sum(amount) n FROM transactions").get()?.n,
    12345,
  );
});
