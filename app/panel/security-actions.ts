"use server";
import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { atomic, audit, db, digest, hash, requireUser } from "@/lib/db";

export async function closeOtherSessions() {
  const user = await requireUser();
  const token = (await cookies()).get("rp_session")?.value;
  if (!token) redirect("/giris");
  atomic(() => {
    db()
      .prepare("DELETE FROM sessions WHERE uid=? AND token<>?")
      .run(user.id, digest(token));
    audit(user.id, "Diğer oturumlar kapatıldı", user.id);
  });
  redirect("/panel/hesap?result=closed");
}

export async function changePassword(form: FormData) {
  const user = await requireUser();
  const current = String(form.get("current") ?? ""),
    password = String(form.get("password") ?? "");
  if (
    password.length < 12 ||
    password.length > 256 ||
    password !== form.get("confirm") ||
    password === current ||
    !current ||
    current.length > 256
  )
    redirect("/panel/hesap?result=invalid");
  const sql = db(),
    now = Date.now(),
    jar = await cookies();
  let updated = false;
  atomic(() => {
    sql
      .prepare("DELETE FROM attempts WHERE email=? AND until<=?")
      .run(user.email, now);
    if (
      sql
        .prepare("SELECT 1 FROM attempts WHERE email=? AND n>=6")
        .get(user.email)
    )
      return;
    const saved = sql
      .prepare("SELECT password FROM users WHERE id=? AND active=1")
      .get(user.id)?.password;
    if (typeof saved !== "string") return;
    if (
      !timingSafeEqual(
        Buffer.from(hash(current, saved.split(":")[0])),
        Buffer.from(saved),
      )
    ) {
      sql
        .prepare(
          "INSERT INTO attempts VALUES(?,1,?) ON CONFLICT(email) DO UPDATE SET n=n+1",
        )
        .run(user.email, now + 600000);
      return;
    }
    sql
      .prepare("UPDATE users SET password=? WHERE id=?")
      .run(hash(password), user.id);
    sql.prepare("DELETE FROM resets WHERE uid=?").run(user.id);
    sql.prepare("DELETE FROM sessions WHERE uid=?").run(user.id);
    sql.prepare("DELETE FROM attempts WHERE email=?").run(user.email);
    audit(user.id, "Şifre değiştirildi", user.id);
    updated = true;
  });
  if (!updated) redirect("/panel/hesap?result=failed");
  jar.delete("rp_session");
  redirect("/giris?changed=1");
}
