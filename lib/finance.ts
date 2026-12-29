import { db, atomic, audit } from "./db";
export type Sale = {
  reference: string;
  name: string;
  uid: number;
  day: string;
  amount: number;
  returned: number;
  installment: number | null;
  fee: number | null;
  cost: number | null;
  expense: number;
  verified: number;
  request: string | null;
  state: string | null;
  requested: number | null;
  provider: string | null;
  merchant: string | null;
};
export function sales(start: string, end: string, uid: number, ref = "") {
  return db()
    .prepare(
      `WITH totals AS (SELECT ref,sum(amount) returned FROM reversals WHERE state='done' GROUP BY ref)
 SELECT t.reference,u.name,t.uid,coalesce(s.day,date(t.created,'+3 hours')) day,t.amount,coalesce(a.returned,0) returned,s.installment,
 CASE WHEN v.ref IS NOT NULL THEN v.fee WHEN a.ref IS NULL THEN s.fee END fee,
 CASE WHEN v.ref IS NOT NULL THEN v.cost WHEN a.ref IS NULL THEN s.cost END cost,
 coalesce(v.expense,0) expense,v.ref IS NOT NULL verified,r.id request,r.state,r.amount requested,r.provider,s.merchant
 FROM transactions t JOIN users u ON u.id=t.uid LEFT JOIN sale_info s ON s.ref=t.reference
 LEFT JOIN totals a ON a.ref=t.reference
 LEFT JOIN settlements v ON v.ref=t.reference AND v.returned=coalesce(a.returned,0)
 LEFT JOIN reversals r ON r.ref=t.reference AND r.state NOT IN ('done','rejected')
 WHERE t.status='Başarılı' AND coalesce(s.day,date(t.created,'+3 hours')) BETWEEN ? AND ? AND (?=0 OR t.uid=?) AND (?='' OR t.reference=?) ORDER BY t.created DESC,t.id DESC`,
    )
    .all(start, end, uid, uid, ref, ref) as Sale[];
}
export function summarize(rows: Sale[]) {
  let gross = 0,
    returned = 0,
    fee = 0,
    cost = 0,
    expense = 0,
    missing = 0,
    estimate = 0,
    verified = 0,
    pending = 0,
    payout = 0;
  for (const r of rows) {
    gross += r.amount;
    returned += r.returned;
    if (r.request) pending += Number(r.requested);
    if (r.fee === null || r.cost === null) {
      missing++;
      continue;
    }
    if (!r.verified) {
      estimate += r.fee - r.cost;
      continue;
    }
    verified++;
    fee += r.fee;
    cost += r.cost;
    expense += r.expense;
    payout += r.amount - r.returned - r.fee;
  }
  return {
    gross,
    returned,
    net: gross - returned,
    fee,
    cost,
    expense,
    profit: fee - cost - expense,
    payout,
    verified,
    missing,
    estimate,
    pending,
  };
}
export function settle(
  actor: number,
  ref: string,
  returned: number,
  fee: number,
  cost: number,
  expense: number,
) {
  atomic(() => {
    const sale = sales("0000", "9999", 0, ref)[0];
    if (
      !sale ||
      !ref ||
      sale.request ||
      sale.returned !== returned ||
      ![fee, cost, expense].every((n) => Number.isSafeInteger(n) && n >= 0) ||
      fee > sale.amount ||
      cost > sale.amount
    )
      throw Error("settlement");
    db()
      .prepare("INSERT OR REPLACE INTO settlements VALUES(?,?,?,?,?)")
      .run(ref, fee, cost, expense, returned);
    audit(
      actor,
      "Finans mutabakatı",
      ref,
      "Komisyon, maliyet, gider (kuruş) " + [fee, cost, expense].join(", "),
    );
  });
}
export function confirmReversal(actor: number, id: string, state: string) {
  if (!["done", "rejected"].includes(state)) throw Error("status");
  atomic(() => {
    const row = db()
      .prepare(
        "UPDATE reversals SET state=? WHERE id=? AND (state IN ('pending','unknown') OR (state='sending' AND created<datetime('now','-10 minutes'))) RETURNING ref",
      )
      .get(state, id);
    if (!row) throw Error("missing");
    audit(
      actor,
      "Payinall sonucu elle doğrulandı",
      String(row.ref),
      state + " · " + id,
    );
  });
}
