import { randomBytes } from "node:crypto";
import { audit, atomic, db, hash } from "./db";
import { assertScope } from "./payinall";
export type Transfer = {
  id: string;
  company: string;
  name: string;
  email: string;
  phone: string;
};
export function importCustomers(rows: Transfer[], actor: number) {
  assertScope();
  if (!rows.length || rows.length > 50) throw Error("size");
  const sql = db();
  const emails = new Set(),
    ids = new Set();
  const prepared = rows.map((r) => {
    const email = r.email.trim().toLowerCase(),
      name = r.name.trim(),
      phone = r.phone.replace(/[ ()-]/g, "");
    if (
      !name ||
      name.length > 100 ||
      !/^\S+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 254 ||
      /[,;<>]/.test(email) ||
      email.split("@").length !== 2 ||
      (phone && !/^(?:\+90|0)?[1-9]\d{9}$/.test(phone)) ||
      ids.has(r.id) ||
      emails.has(email)
    )
      throw Error("invalid");
    ids.add(r.id);
    emails.add(email);
    return { ...r, name, email, phone };
  });
  // No known initial password. Customer proves mailbox control using /sifre.
  const encoded = prepared.map(() => hash(randomBytes(32).toString("hex")));
  atomic(() => {
    prepared.forEach((r, i) => {
      const merchant = sql
        .prepare(
          "SELECT name FROM pay_merchants WHERE id=? AND uid IS NULL AND enabled=1",
        )
        .get(r.id);
      if (!merchant || merchant.name !== r.company) throw Error("changed");
      const uid = sql
        .prepare(
          "INSERT INTO users(name,email,password,role) VALUES(?,?,?,'customer')",
        )
        .run(r.name, r.email, encoded[i]).lastInsertRowid;
      sql
        .prepare("INSERT INTO profiles(uid,company,phone) VALUES(?,?,?)")
        .run(uid, merchant.name, r.phone);
      sql.prepare("UPDATE pay_merchants SET uid=? WHERE id=?").run(uid, r.id);
      sql
        .prepare("INSERT INTO imports(uid,actor,merchant) VALUES(?,?,?)")
        .run(uid, actor, r.id);
      audit(actor, "Müşteri aktarıldı", uid);
    });
  });
}
