"use server";
import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { audit, db, requireUser, can } from "@/lib/db";
import {
  directory,
  checkDirectory,
  checkReport,
  issue,
  decimal,
  percent,
  merchant,
  installments,
  publish,
  reconcile,
  assertScope,
  safeLink,
  subUuidAllowed,
  subIdAllowed,
} from "@/lib/payinall";
const field = (f: FormData, name: string) => String(f.get(name) || "").trim();
const page = "/panel/tahsilat";
export async function refresh() {
  await requireUser(["admin"]);
  try {
    await directory();
  } catch {
    redirect(page + "?msg=connection");
  }
  redirect(page + "?msg=updated");
}
export async function sync(f: FormData) {
  const user = await requireUser(["admin"]);
  const start = field(f, "start"),
    end = field(f, "end");
  const days = (Date.parse(end) - Date.parse(start)) / 86400000;
  if (
    !(days >= 0 && days <= 31) ||
    ![start, end].every((x) => /^\d{4}-\d{2}-\d{2}$/.test(x))
  )
    redirect(page + "?msg=date");
  let result;
  try {
    result = await reconcile(start, end, user.id);
  } catch {
    redirect(page + "?msg=connection");
  }
  redirect(
    page + "?msg=synced&count=" + result.count + "&skip=" + result.skipped,
  );
}
export async function collect(f: FormData) {
  const user = await requireUser(["admin", "customer"]);
  const uid = user.role === "admin" ? Number(field(f, "uid")) : user.id;
  if (
    !db()
      .prepare(
        "SELECT id FROM customers WHERE active=1 AND role='customer' AND id=?",
      )
      .get(uid)
  )
    redirect(page + "?msg=invalid");
  const amount = decimal(field(f, "amount"), 2);
  if (!(amount > 0 && amount <= 99999999999)) redirect(page + "?msg=amount");
  const payer = [field(f, "first").slice(0, 45), field(f, "last").slice(0, 45)]
    .filter(Boolean)
    .join(" ");
  const note = [payer, field(f, "note").slice(0, 120)]
    .filter(Boolean)
    .join(" · ");
  let destination;
  try {
    destination = await issue(uid, amount, field(f, "nonce"), note, user.id);
  } catch {
    redirect(page + "?msg=failed");
  }
  if (field(f, "go") === "pay" && destination && safeLink(destination))
    redirect(destination);
  redirect(page + "?msg=created");
}
export async function pricing(f: FormData) {
  const user = await requireUser();
  const op = field(f, "op");
  if (user.role !== "admin" && (op !== "save" || !can(user, "commission")))
    redirect("/panel");
  const c = db()
    .prepare("SELECT id,number FROM customers WHERE number=?")
    .get(field(f, "number"));
  if (!c) redirect("/panel");
  const path = "/panel/musteriler?no=" + c.number + "&msg=";
  const m = merchant(Number(c.id));
  try {
    if (op === "bind") {
      assertScope();
      const id = field(f, "merchant"),
        uuid = field(f, "uuid") || null;
      if (
        !f.has("confirm") ||
        !subIdAllowed(id) ||
        (uuid && !subUuidAllowed(uuid)) ||
        !db()
          .prepare(
            "UPDATE pay_merchants SET uid=?,uuid=? WHERE id=? AND enabled=1 AND (uid IS NULL OR uid=?) AND (uuid IS NULL OR uuid=?)",
          )
          .run(c.id, uuid, id, c.id, uuid).changes
      )
        throw Error();
    } else if (op === "save") {
      const prices = installments.map((i) => ({
        installment: i,
        cost: percent(field(f, "cost" + i)),
        rate: percent(field(f, "rate" + i)),
      }));
      if (prices.some((p) => Number(p.rate) < Number(p.cost))) throw Error();
      if (
        !db()
          .prepare(
            "UPDATE pay_merchants SET draft=?,version=? WHERE uid=? AND (busy=0 OR busy<unixepoch()-90) AND coalesce(version,'')=?",
          )
          .run(JSON.stringify(prices), randomUUID(), c.id, field(f, "version"))
          .changes
      )
        throw Error();
    } else if (
      op === "publish" &&
      m &&
      m.version === field(f, "version") &&
      f.has("confirm")
    ) {
      await publish(m);
    } else throw Error();
  } catch {
    redirect(
      path +
        (op === "bind" ? "binding" : op === "save" ? "rates" : "publishError"),
    );
  }
  audit(
    user.id,
    op === "publish"
      ? "Tarife yayınlandı"
      : op === "bind"
        ? "Alt bayi bağlandı"
        : "Tarife kaydedildi",
    String(c.number),
  );
  redirect(
    path + (op === "publish" ? "published" : op === "bind" ? "bound" : "saved"),
  );
}

export async function testConnection() {
  await requireUser(["admin"]);
  const [directory, report] = await Promise.all([
    checkDirectory(),
    checkReport(),
  ]);
  return {
    ok: directory.ok && report.ok,
    message: directory.message + " " + report.message,
  };
}
