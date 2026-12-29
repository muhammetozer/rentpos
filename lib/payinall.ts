import { createHmac, randomUUID } from "node:crypto";
import { audit, atomic, db, digest } from "./db";

const env = process.env;
export const mode = env.PAYINALL_MODE || "off";
const main = env.PAYINALL_MAIN_ID?.trim(),
  secret = env.PAYINALL_SECRET;
const integrator = env.PAYINALL_INTEGRATOR_ID || main;
const integrationKey = env.PAYINALL_INTEGRATOR_SECRET || secret;
const host =
  mode === "live"
    ? "https://payinallposapi.erpapay.com"
    : "https://payinallpostestapi.erpapay.com";
const subField = env.PAYINALL_LINK_SUB_FIELD || "",
  amountField = env.PAYINALL_LINK_AMOUNT_FIELD || "",
  refField = env.PAYINALL_LINK_REF_FIELD || "",
  linkField = env.PAYINALL_REPORT_LINK_FIELD || "";
const unit = env.PAYINALL_LINK_UNIT,
  reportUnit = env.PAYINALL_REPORT_UNIT;
const checkout = env.PAYINALL_CHECKOUT_HOST || "posmerchant.payinall.com";
const origin = env.APP_URL;
const fields = [subField, amountField, ...(refField ? [refField] : [])];
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const mainUuid =
  env.PAYINALL_MAIN_UUID?.trim() ||
  (main && uuidPattern.test(main) ? main : "");
export const maskedMain = main ? "••••" + main.slice(-4) : "Tanımlanmadı";
export function subIdAllowed(id: string) {
  return (
    !!id.trim() &&
    ![main, mainUuid].some(
      (value) => value && value.toLowerCase() === id.trim().toLowerCase(),
    )
  );
}
export function subUuidAllowed(uuid: string) {
  return uuidPattern.test(uuid) && subIdAllowed(uuid);
}
export const configured = !!(main && secret && ["test", "live"].includes(mode));
export const reportReady =
  configured &&
  Boolean(env.PAYINALL_INTEGRATOR_ID) ===
    Boolean(env.PAYINALL_INTEGRATOR_SECRET) &&
  ["TRY", "kurus"].includes(reportUnit || "");
export const linkReady = !!(
  reportReady &&
  origin &&
  (refField || linkField) &&
  /^https:\/\/[a-z0-9.-]+\/?$/i.test(origin) &&
  ["TRY", "kurus"].includes(unit || "") &&
  fields.every((k) => /^[A-Za-z][A-Za-z0-9_]*$/.test(k)) &&
  new Set([
    ...fields.map((k) => k.toLowerCase()),
    "merchantid",
    "secretkey",
    "backrefurl",
  ]).size ===
    fields.length + 3
);
export const priceReady =
  configured && uuidPattern.test(mainUuid) && mode === "live";
export const installments = Array.from({ length: 12 }, (_, i) => i + 1);
export type Price = { installment: number; rate: string; cost: string };
export type Merchant = {
  id: string;
  name: string;
  enabled: number;
  uid: number | null;
  uuid: string | null;
  remote: string;
  draft: string | null;
  version: string | null;
  published: string | null;
  busy: number;
  removed: number;
};
export function merchants() {
  return db()
    .prepare("SELECT * FROM pay_merchants ORDER BY name")
    .all() as Merchant[];
}
export function merchant(uid: number) {
  return db().prepare("SELECT * FROM pay_merchants WHERE uid=?").get(uid) as
    Merchant | undefined;
}
export function decimal(v: unknown, places: number) {
  const s = String(v).trim().replace(",", ".");
  if (!/^\d{1,10}(\.\d+)?$/.test(s)) return NaN;
  const [whole, fraction = ""] = s.split(".");
  if (fraction.length > places) return NaN;
  const n = Number(whole + fraction.padEnd(places, "0"));
  return Number.isSafeInteger(n) ? n : NaN;
}
export function percent(v: unknown) {
  const n = decimal(v, 4);
  if (!(n >= 0 && n <= 1000000)) throw Error("rate");
  return (n / 10000).toFixed(4);
}
export function sameScope() {
  const current = db().prepare("SELECT scope FROM pay_scope").get();
  return (
    !current ||
    current.scope === digest(JSON.stringify([mode, main, integrator]))
  );
}
export function assertScope() {
  if (!configured) throw Error("config");
  const scope = digest(JSON.stringify([mode, main, integrator]));
  db().prepare("INSERT OR IGNORE INTO pay_scope VALUES(1,?)").run(scope);
  if (!db().prepare("SELECT 1 FROM pay_scope WHERE scope=?").get(scope))
    throw Error("scope");
}
async function call(
  path: string,
  payload: object,
  priceKey?: string,
  probe = false,
) {
  if (!probe) assertScope();
  else if (!sameScope()) throw Error("scope");
  const body = JSON.stringify(payload),
    headers: Record<string, string> = { "Content-Type": "application/json" };
  if (priceKey) {
    if (!priceReady) throw Error("price");
    const ts = String(Math.floor(Date.now() / 1000));
    const message = ["PUT", path, ts, priceKey, digest(body)].join("\n");
    Object.assign(headers, {
      "X-Merchant-Id": mainUuid,
      "X-Timestamp": ts,
      "Idempotency-Key": priceKey,
      "X-Signature": createHmac("sha512", secret!)
        .update(message)
        .digest("hex"),
    });
  }
  const response = await fetch(host + path, {
    method: priceKey ? "PUT" : "POST",
    headers,
    body,
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw Error("provider");
  return response.json();
}
async function readDirectory() {
  if (!configured) throw Error("config");
  const response = await fetch(host + "/api/payorder/listAllMerchantInfo", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      entegratorMerchantId: main,
      secretKey: secret,
    }),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw Error("HTTP " + response.status);
  const data = await response.json();

  if (
    data.success !== true ||
    data.entegratorMerchantId !== main ||
    !Array.isArray(data.merchants) ||
    data.merchantCount !== data.merchants.length
  )
    throw Error("directory");
  const ids = new Set<string>();
  for (const m of data.merchants) {
    if (
      typeof m?.merchantId !== "string" ||
      !subIdAllowed(m.merchantId) ||
      ids.has(m.merchantId) ||
      typeof m.companyName !== "string" ||
      !m.companyName.trim()
    )
      throw Error("merchant");
    ids.add(m.merchantId);
  }
  return data;
}
export async function checkDirectory() {
  try {
    const data = await readDirectory();
    return {
      ok: true,
      message:
        "Bayi listesi doğrulandı. Payinall " +
        data.merchantCount +
        " bayi döndürdü.",
    };
  } catch (error) {
    const code =
      error instanceof Error && /^HTTP \d{3}$/.test(error.message)
        ? error.message
        : "";
    return {
      ok: false,
      message: (
        "Bayi listesi doğrulanamadı. " +
        code +
        " Ortam, anahtar, erişim yetkisi ve sunucu IP iznini kontrol edin."
      ).trim(),
    };
  }
}
export async function directory() {
  if (!sameScope()) throw Error("scope");
  const data = await readDirectory();
  assertScope();
  atomic(() => {
    const sql = db();
    sql.exec("UPDATE pay_merchants SET enabled=0");
    for (const m of data.merchants) {
      const virtual = (Array.isArray(m.rates) ? m.rates : []).filter(
        (v: Record<string, unknown>) =>
          v.product === "virtual_pos" &&
          v.currency === "TRY" &&
          v.usageMode === "NEXT_DAY" &&
          v.bankKey === "default" &&
          v.cardSegment === "all" &&
          !v.cardType &&
          !v.cardScheme &&
          !v.cardOrigin &&
          !v.onUsMode,
      );
      const prices = installments.map((i) => {
        const rows = virtual.filter(
          (v: { installment: number }) => v.installment === i,
        );
        return rows.length === 1 ? percent(rows[0].rate) : null;
      });
      sql
        .prepare(
          "INSERT INTO pay_merchants(id,name,remote,enabled) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,remote=excluded.remote,enabled=excluded.enabled",
        )
        .run(
          m.merchantId,
          m.companyName,
          JSON.stringify(prices),
          Number(m.pricingStatus === "available" && prices.some(Boolean)),
        );
    }
  });
}
export async function publish(m: Merchant) {
  if (
    !priceReady ||
    !m.uuid ||
    !subUuidAllowed(m.uuid) ||
    !subIdAllowed(m.id) ||
    !m.draft ||
    !m.version ||
    !m.enabled ||
    m.busy > Math.floor(Date.now() / 1000) - 90
  )
    throw Error("price");
  const draft: Price[] = JSON.parse(m.draft);
  if (!Array.isArray(draft) || draft.length !== 12) throw Error("rates");
  const rates = installments.map((installment) => {
    const entry = draft.find((p) => p.installment === installment);
    if (!entry || Number(percent(entry.rate)) < Number(percent(entry.cost)))
      throw Error("rates");
    return { installment, rate: percent(entry.rate) };
  });
  const sql = db();
  if (
    !sql
      .prepare(
        "UPDATE pay_merchants SET busy=unixepoch() WHERE version=? AND enabled=1 AND (busy=0 OR busy<unixepoch()-90)",
      )
      .run(m.version).changes
  )
    throw Error("locked");
  try {
    const r = await call(
      "/api/integrations/submerchants/" + m.uuid + "/sale-prices/next-day",
      { rates },
      m.version,
    );
    if (
      r.submerchant_id !== m.uuid ||
      r.valor_days !== 1 ||
      r.approval_required !== false ||
      !Array.isArray(r.rates) ||
      r.rates.length !== 12 ||
      !rates.every((item) =>
        r.rates.some(
          (v: Price) =>
            v.installment === item.installment && percent(v.rate) === item.rate,
        ),
      )
    )
      throw Error("response");
    atomic(() => {
      sql
        .prepare("INSERT INTO tariffs VALUES(?,?,?)")
        .run(m.id, Date.now(), m.draft!);
      sql
        .prepare(
          "UPDATE pay_merchants SET published=draft,remote=?,removed=? WHERE version=?",
        )
        .run(
          JSON.stringify(rates.map((v) => v.rate)),
          Number(r.removed_override_count || 0),
          m.version,
        );
    });
  } finally {
    sql
      .prepare("UPDATE pay_merchants SET busy=0 WHERE version=?")
      .run(m.version);
  }
}
export function safeLink(value: string) {
  try {
    const u = new URL(value);
    return (
      u.protocol === "https:" &&
      u.host === checkout &&
      !u.username &&
      !u.password &&
      u.pathname !== "/"
    );
  } catch {
    return false;
  }
}
export async function issue(
  uid: number,
  amount: number,
  nonce: string,
  note: string,
  actor = uid,
) {
  if (!linkReady) throw Error("config");
  assertScope();
  const m = merchant(uid);
  if (
    !m?.enabled ||
    !subIdAllowed(m.id) ||
    !Number.isSafeInteger(amount) ||
    amount < 1 ||
    amount > 99999999999 ||
    !/^[a-f0-9-]{36}$/.test(nonce)
  )
    throw Error("input");
  const ref = randomUUID().replaceAll("-", ""),
    sql = db();
  if (
    !sql
      .prepare(
        "INSERT OR IGNORE INTO pay_links(ref,nonce,uid,merchant,amount,note,state) VALUES(?,?,?,?,?,?,'Oluşturuluyor')",
      )
      .run(ref, nonce, uid, m.id, amount, note).changes
  ) {
    const previous = sql
      .prepare(
        "SELECT url FROM pay_links WHERE nonce=? AND uid=? AND merchant=? AND amount=? AND note=? AND state='Beklemede'",
      )
      .get(nonce, uid, m.id, amount, note);
    if (typeof previous?.url === "string" && safeLink(previous.url))
      return previous.url;
    throw Error("duplicate");
  }
  audit(actor, "Ödeme bağlantısı istendi", uid, ref);
  try {
    const data = await call("/api/payorderlink/createpaylink", {
      merchantId: main,
      secretKey: secret,
      backrefUrl: new URL("/api/payinall/return/" + ref, origin).href,
      [subField]: m.id,
      [amountField]: unit === "TRY" ? amount / 100 : amount,
      ...(refField ? { [refField]: ref } : {}),
    });
    if (
      data.success !== true ||
      typeof data.linkId !== "string" ||
      !data.linkId ||
      !safeLink(data.paymentUrl)
    )
      throw Error("response");
    sql
      .prepare(
        "UPDATE pay_links SET state='Beklemede',url=?,linkId=? WHERE ref=?",
      )
      .run(data.paymentUrl, data.linkId, ref);
    return String(data.paymentUrl);
  } catch {
    sql
      .prepare("UPDATE pay_links SET state='Kontrol gerekli' WHERE ref=?")
      .run(ref);
    throw Error("uncertain");
  }
}
export async function reconcile(
  startDate: string,
  endDate: string,
  actor: number | null = null,
) {
  try {
    return await importSales(startDate, endDate, actor);
  } catch (error) {
    audit(actor, "Satış eşitleme başarısız", startDate + " – " + endDate);
    throw error;
  }
}
async function importSales(
  startDate: string,
  endDate: string,
  actor: number | null,
) {
  const data = await readReport(startDate, endDate);
  const sql = db();
  let count = 0,
    skipped = 0;
  const reasons: Record<string, number> = {};
  function skip(reason: string) {
    skipped++;
    reasons[reason] = (reasons[reason] ?? 0) + 1;
  }
  atomic(() => {
    for (const r of data.virtualPos.list) {
      if (
        !r ||
        typeof r.MerchantId !== "string" ||
        typeof r.TransactionId !== "string"
      ) {
        skip("Eksik kimlik");
        continue;
      }
      const m = sql
        .prepare("SELECT uid FROM pay_merchants WHERE id=? AND uid IS NOT NULL")
        .get(String(r.MerchantId));
      if (!m) {
        skip("Eşleşmeyen bayi");
        continue;
      }
      if (
        r.TransactionType !== "Satış" ||
        !["Başarılı", "Başarısız"].includes(r.Status)
      ) {
        skip("Kapsam dışı işlem veya durum");
        continue;
      }
      if (
        [r.Currency, r.CurrencyCode].some(
          (x) => x != null && x !== "" && !["TRY", "949"].includes(String(x)),
        )
      ) {
        skip("Para birimi");
        continue;
      }
      const amount = decimal(r.Amount, reportUnit === "TRY" ? 2 : 0);
      const date = Date.parse(r.DateUpdate);
      if (
        !Number.isSafeInteger(amount) ||
        amount <= 0 ||
        !Number.isFinite(date) ||
        !r.TransactionId
      ) {
        skip("Geçersiz tutar veya tarih");
        continue;
      }
      const reference = String(r.TransactionId);
      if (!/^[a-zA-Z0-9_-]{1,100}$/.test(reference)) {
        skip("Geçersiz referans");
        continue;
      }
      const row = sql
        .prepare(
          "SELECT ref,amount,uid,merchant,linkId FROM pay_links WHERE ref=? OR linkId=?",
        )
        .all(reference, linkField ? String(r[linkField] || "") : "");
      if (
        row.length > 1 ||
        row.some(
          (l) =>
            l.amount !== amount ||
            l.uid !== m.uid ||
            l.merchant !== r.MerchantId ||
            (linkField && r[linkField] && l.linkId !== r[linkField]),
        )
      ) {
        skip("Bağlantı uyuşmazlığı");
        continue;
      }
      const existing = sql
        .prepare("SELECT * FROM transactions WHERE reference=?")
        .get(reference);
      if (
        existing &&
        (existing.uid !== m.uid ||
          existing.amount !== amount ||
          !["Başarılı", "Başarısız"].includes(String(existing.status)) ||
          (existing.status === "Başarılı" && r.Status !== "Başarılı"))
      ) {
        skip("Mevcut işlemle çelişki");
        continue;
      }
      sql
        .prepare(
          "INSERT INTO transactions(uid,reference,created,amount,status) VALUES(?,?,?,?,?) ON CONFLICT(reference) DO UPDATE SET status=excluded.status,created=CASE WHEN transactions.status<>excluded.status THEN excluded.created ELSE transactions.created END",
        )
        .run(
          m.uid,
          reference,
          new Date(date).toISOString().slice(0, 19).replace("T", " "),
          amount,
          r.Status,
        );
      if (
        r.Status === "Başarılı" &&
        !sql.prepare("SELECT 1 FROM sale_info WHERE ref=?").get(reference)
      ) {
        const installment = Number(r.Installment);
        const tariff = sql
          .prepare(
            "SELECT prices FROM tariffs WHERE merchant=? AND since<=? ORDER BY since DESC LIMIT 1",
          )
          .get(r.MerchantId, date);
        const price: Price | undefined =
          tariff &&
          JSON.parse(String(tariff.prices)).find(
            (x: Price) => x.installment === installment,
          );
        const fee = (rate: string) =>
          Number(
            (BigInt(amount) * BigInt(decimal(rate, 4)) + BigInt(500000)) /
              BigInt(1000000),
          );
        sql
          .prepare("INSERT INTO sale_info VALUES(?,?,?,?,?,?)")
          .run(
            reference,
            r.MerchantId,
            turkeyDay(date),
            installments.includes(installment) ? installment : null,
            price ? fee(price.rate) : null,
            price ? fee(price.cost) : null,
          );
      }
      if (row.length && r.Status === "Başarılı")
        sql
          .prepare("UPDATE pay_links SET state='Ödendi' WHERE ref=?")
          .run(row[0].ref);
      if (!existing || existing.status !== r.Status) count++;
    }
    audit(
      actor,
      "Satış eşitleme",
      startDate + " – " + endDate,
      [
        count + " değişiklik",
        skipped + " atlandı",
        ...Object.entries(reasons).map(([k, v]) => k + " (" + v + ")"),
      ].join(" · "),
    );
  });
  return { count, skipped, reasons };
}

// Only contact fields with an explicit shared provider ID can be suggested.
export async function providerContacts() {
  const response = await call("/api/submerchants/listSubMerchants", {
    mainMerchantId: main,
  });
  if (response.success !== true || !Array.isArray(response.data?.subMerchants))
    throw Error("contacts");
  const field = env.PAYINALL_CONTACT_ID_FIELD || "merchantId";
  const contacts = new Map<
    string,
    { name: string; email: string; phone: string } | null
  >();
  for (const row of response.data.subMerchants) {
    const key = row[field];
    if (!key || typeof key !== "string") continue;
    contacts.set(
      key,
      contacts.has(key)
        ? null
        : {
            name: [row.firstname, row.lastname]
              .filter(Boolean)
              .join(" ")
              .trim()
              .slice(0, 100),
            email: String(row.email || "")
              .trim()
              .toLowerCase()
              .slice(0, 254),
            phone: String(row.mobile || "").slice(0, 25),
          },
    );
  }
  return contacts;
}

export function turkeyDay(ms = Date.now()) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Istanbul",
  }).format(ms);
}
async function readReport(startDate: string, endDate: string, probe = false) {
  if (!reportReady) throw Error("report");
  const data = await call(
    "/api/payorder/listAllMerchantPayorder",
    {
      entegratorMerchantId: integrator,
      secretKey: integrationKey,
      startDate,
      endDate,
    },
    undefined,
    probe,
  );
  if (
    data.entegratorMerchantId !== integrator ||
    !Array.isArray(data.virtualPos?.list) ||
    data.success === false
  )
    throw Error("response");

  return data;
}
export async function checkReport() {
  try {
    const data = await readReport(
      turkeyDay(Date.now() - 86400000),
      turkeyDay(),
      true,
    );
    return {
      ok: true,
      message:
        "Satış raporuna erişim doğrulandı. Dönen satır sayısı " +
        data.virtualPos.list.length +
        ". Tutar birimi ve tahsilat yetkisi ayrıca kontrol edilmelidir.",
    };
  } catch {
    return {
      ok: false,
      message:
        "Satış raporu doğrulanamadı. Entegratör bilgilerini, rapor birimini ve IP iznini kontrol edin.",
    };
  }
}

export const reversalReady = configured && env.PAYINALL_REVERSALS === "enabled";
export async function reverseSale(
  actor: number,
  ref: string,
  id: string,
  kind: string,
  amount: number,
  reason: string,
  expectedReturned: number,
) {
  if (
    !reversalReady ||
    !sameScope() ||
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    !/^([0-9a-f-]{36})$/.test(id) ||
    reason.length < 5 ||
    reason.length > 200
  )
    throw Error("input");
  const sql = db();
  const sale = sql
    .prepare(
      `SELECT t.amount,s.day,s.merchant FROM transactions t JOIN sale_info s ON s.ref=t.reference JOIN pay_merchants m ON s.merchant=m.id AND t.uid=m.uid WHERE t.reference=? AND t.status='Başarılı' AND m.enabled=1`,
    )
    .get(ref);
  if (!sale || !subIdAllowed(String(sale.merchant))) throw Error("sale");
  const today = turkeyDay();
  const cancel = kind === "void";
  if (
    cancel
      ? sale.day !== today || amount !== sale.amount
      : kind !== "refund" || String(sale.day) >= today
  )
    throw Error("day");
  atomic(() => {
    const prior = sql
      .prepare(
        "SELECT coalesce(sum(amount),0) n FROM reversals WHERE ref=? AND state='done'",
      )
      .get(ref);
    if (
      prior?.n !== expectedReturned ||
      amount > Number(sale.amount) - expectedReturned ||
      sql
        .prepare(
          "SELECT 1 FROM reversals WHERE ref=? AND state NOT IN ('done','rejected')",
        )
        .get(ref)
    )
      throw Error("locked");
    sql
      .prepare(
        "INSERT INTO reversals(id,ref,kind,amount,state) VALUES(?,?,?,?,'sending')",
      )
      .run(id, ref, kind, amount);
    audit(
      actor,
      cancel ? "İptal istendi" : "İade istendi",
      ref,
      amount / 100 + " TL · " + id,
    );
  });
  let state = "unknown",
    approval: string | null = null;
  try {
    const data = await call(
      cancel ? "/api/void/v1/create/void" : "/api/refund/v1/create/refund",
      {
        merchantId: main,
        secretKey: secret,
        SubMerchantId: sale.merchant,
        payorderId: ref,
        ...(!cancel
          ? { makerDescription: reason, status: 4, amount: amount / 100 }
          : {}),
      },
    );
    if (
      data.approvalRequestId ||
      data.approval?._id ||
      (!cancel && data.status === "OK")
    ) {
      state = "pending";
      const key = data.approvalRequestId ?? data.approval?._id;
      if (typeof key === "string") approval = key.slice(0, 120);
    } else if (
      cancel &&
      data.Success === true &&
      data.MessageCode === "00" &&
      data.TransactionId === ref &&
      !data.ErrorCode
    )
      state = "done";
  } catch {
    /* Belirsiz yanıtta otomatik tekrar para hareketini çoğaltabilir. */
  }
  atomic(() => {
    sql
      .prepare(
        "UPDATE reversals SET state=?,provider=? WHERE id=? AND state='sending'",
      )
      .run(state, approval, id);
    audit(actor, "Payinall talep yanıtı", ref, state + " · " + id);
  });
  return state;
}
