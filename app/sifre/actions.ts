"use server";
import { randomBytes } from "node:crypto";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { createTransport } from "nodemailer";
import { audit, db, hash, digest, atomic } from "@/lib/db";

export async function requestReset(f: FormData) {
  const email = String(f.get("email") || "")
    .trim()
    .toLowerCase();
  const { SMTP_HOST, SMTP_USER, SMTP_PASS, SMTP_FROM, APP_URL, SMTP_PORT } =
    process.env;
  if (
    !SMTP_HOST ||
    !SMTP_FROM ||
    !APP_URL ||
    !/^https:\/\/[^/\s]+\/?$/.test(APP_URL)
  )
    redirect("/sifre?offline=1");
  const sql = db();
  const u = sql
    .prepare("SELECT id FROM users WHERE email=? AND active=1")
    .get(email);
  const now = Date.now();
  if (u && email.length <= 254 && /^[^\s@,;<>]+@[^\s@,;<>]+$/.test(email)) {
    const token = randomBytes(32).toString("hex");
    const result = sql
      .prepare(
        `INSERT INTO resets VALUES(?,?,?) ON CONFLICT(uid) DO UPDATE SET token=excluded.token,expires=excluded.expires WHERE resets.expires<=?`,
      )
      .run(u.id, digest(token), now + 1800000, now + 1740000);
    if (result.changes)
      after(async () => {
        try {
          const port = Number(SMTP_PORT || 587);
          const smtp = createTransport({
            host: SMTP_HOST,
            port,
            secure: port === 465,
            requireTLS: true,
            auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
            connectionTimeout: 10000,
            socketTimeout: 15000,
          });
          const url = new URL("/sifre", APP_URL);
          url.hash = token;
          await smtp.sendMail({
            from: SMTP_FROM,
            to: { name: "", address: email },
            subject: "RentPos | Şifrenizi sıfırlayın",
            text:
              "RentPos şifrenizi belirlemek için 30 dakika geçerli tek kullanımlık bağlantıyı açın.\n\n" +
              url.href +
              "\n\nBu isteği siz yapmadıysanız e-postayı yok sayın.",
          });
        } catch {
          sql.prepare("DELETE FROM resets WHERE token=?").run(digest(token));
          console.error("Şifre sıfırlama e-postası gönderilemedi.");
        }
      });
  }
  redirect("/sifre?sent=1");
}
export async function resetPassword(f: FormData) {
  const pass = String(f.get("password") || ""),
    token = String(f.get("token") || "");
  if (pass.length < 12 || pass.length > 256 || pass !== f.get("confirm"))
    return { error: "En az 12 karakterlik aynı şifreyi iki alana da girin." };
  const sql = db();
  const result = sql
    .prepare(
      "SELECT u.id,u.email FROM users u JOIN resets r ON u.id=r.uid WHERE r.token=? AND r.expires>? AND u.active=1",
    )
    .get(digest(token), Date.now());
  if (!result)
    return {
      error: "Bağlantı geçersiz veya süresi dolmuş. Yeni bağlantı isteyin.",
    };
  const encoded = hash(pass);
  atomic(() => {
    if (
      !sql
        .prepare("DELETE FROM resets WHERE uid=? AND token=? AND expires>?")
        .run(result.id, digest(token), Date.now()).changes
    )
      redirect("/sifre?expired=1");
    sql
      .prepare("UPDATE users SET password=? WHERE id=?")
      .run(encoded, result.id);
    audit(Number(result.id), "Şifre sıfırlandı", Number(result.id));
    sql.prepare("DELETE FROM sessions WHERE uid=?").run(result.id);
    sql.prepare("DELETE FROM attempts WHERE email=?").run(result.email);
  });
  redirect("/sifre?done=1");
}
