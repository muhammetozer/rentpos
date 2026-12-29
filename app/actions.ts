"use server";
import { audit, can, atomic, permissions, transitions } from "@/lib/db";
import { readFile, saveFile } from "@/lib/files";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, hash, digest, requireUser } from "@/lib/db";
const get = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const emailOK = (s: string) =>
  s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
export async function login(f: FormData) {
  const email = get(f, "email").toLowerCase(),
    pass = String(f.get("password") ?? "");
  const fail = "/giris?error=1";
  if (!emailOK(email) || pass.length > 256) redirect(fail);
  const sql = db(),
    now = Date.now();
  sql.prepare("DELETE FROM attempts WHERE until<=?").run(now);
  if (sql.prepare("SELECT 1 FROM attempts WHERE email=? AND n>=6").get(email))
    redirect(fail);
  const u = sql
    .prepare("SELECT id,password FROM users WHERE active=1 AND email=?")
    .get(email) as { id: number; password: string } | undefined;
  const computed = hash(pass, u?.password.split(":")[0] ?? "0".repeat(32));
  if (!u || !timingSafeEqual(Buffer.from(computed), Buffer.from(u.password))) {
    sql
      .prepare(
        "INSERT INTO attempts VALUES(?,1,?) ON CONFLICT(email) DO UPDATE SET n=n+1",
      )
      .run(email, now + 600000);
    redirect(fail);
  }
  sql.prepare("DELETE FROM attempts WHERE email=?").run(email);
  const jar = await cookies(),
    token = randomBytes(32).toString("hex");
  sql
    .prepare("DELETE FROM sessions WHERE expires<=? OR token=?")
    .run(now, digest(jar.get("rp_session")?.value || ""));
  sql
    .prepare("INSERT INTO sessions VALUES(?,?,?)")
    .run(digest(token), u.id, now + 28800000);
  audit(u.id, "Oturum açıldı", u.id);
  jar.set("rp_session", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 28800,
  });
  redirect("/panel");
}
export async function logout() {
  const jar = await cookies();
  db()
    .prepare("DELETE FROM sessions WHERE token=?")
    .run(digest(jar.get("rp_session")?.value || ""));
  jar.delete("rp_session");
  redirect("/giris");
}
export async function apply(f: FormData) {
  const kind = get(f, "kind"),
    name = get(f, "name"),
    company = kind === "kurumsal" ? get(f, "company") : "",
    email = get(f, "email").toLowerCase(),
    phone = get(f, "phone").replace(/[ ()-]/g, "");
  if (
    !["bireysel", "kurumsal"].includes(kind) ||
    !emailOK(email) ||
    name.length < 3 ||
    name.length > 100 ||
    company.length > 150 ||
    (kind === "kurumsal" && !company) ||
    !/^(?:\+90|0)?[1-9]\d{9}$/.test(phone)
  )
    redirect("/basvuru?error=1");
  const file = await readFile(f, "/basvuru?fileError=1");
  atomic(() => {
    const result = db()
      .prepare(
        "INSERT INTO applications(kind,name,company,email,phone) VALUES(?,?,?,?,?)",
      )
      .run(kind, name, company, email, phone);
    if (file)
      saveFile(file, "Başvuru eki", Number(result.lastInsertRowid), null);
  });
  redirect("/basvuru?ok=1");
}
export async function manage(f: FormData) {
  const actor = await requireUser(["admin"]);
  const choice = get(f, "role"),
    rid = choice.startsWith("staff:") ? Number(choice.slice(6)) : 0;
  const role = rid ? "review" : choice,
    id = get(f, "id"),
    pass = String(f.get("password") ?? ""),
    name = get(f, "name"),
    email = get(f, "email").toLowerCase();
  const error = "/panel/kullanicilar?error=1";
  if (
    !["review", "customer", "reader"].includes(role) ||
    ((!id || pass) && (pass.length < 12 || pass.length > 256))
  )
    redirect(error);
  const sql = db();
  const selected = selectedRights(f);
  if (role === "review" && !rid && !selected.length) redirect(error);
  atomic(() => {
    if (rid && !sql.prepare("SELECT id FROM staff_roles WHERE id=?").get(rid))
      redirect(error);
    if (
      id &&
      !sql.prepare("SELECT id FROM users WHERE id=? AND role!='admin'").get(id)
    )
      redirect(error);
    if (id) {
      sql
        .prepare(
          "UPDATE users SET role=?,active=?,password=COALESCE(?,password) WHERE id=? AND role!='admin'",
        )
        .run(role, f.has("active") ? 1 : 0, pass ? hash(pass) : null, id);
      sql
        .prepare(
          "DELETE FROM sessions WHERE uid IN (SELECT id FROM users WHERE id=? AND role!='admin')",
        )
        .run(id);
    } else {
      if (!emailOK(email) || name.length < 2 || name.length > 100)
        redirect(error);
      if (
        !sql
          .prepare(
            "INSERT OR IGNORE INTO users(name,email,password,role) VALUES(?,?,?,?)",
          )
          .run(name, email, hash(pass), role).changes
      )
        redirect(error);
    }
    const uid =
      id || Number(sql.prepare("SELECT last_insert_rowid() n").get()?.n);
    sql.prepare("DELETE FROM resets WHERE uid=?").run(uid);
    sql.prepare("DELETE FROM membership WHERE uid=?").run(uid);
    if (rid) sql.prepare("INSERT INTO membership VALUES(?,?)").run(uid, rid);
    sql
      .prepare("INSERT OR REPLACE INTO grants VALUES(?,?)")
      .run(uid, rid ? "" : selected.join(","));
    audit(
      actor.id,
      id ? "Kullanıcı güncellendi" : "Kullanıcı eklendi",
      uid,
      [
        rid ? "Rol #" + rid : role,
        !id || f.has("active") ? "Aktif" : "Pasif",
        pass && id ? "Şifre yenilendi" : "",
        ...selected,
      ]
        .filter(Boolean)
        .join(" · "),
    );
  });
  redirect("/panel/kullanicilar?ok=1");
}

export async function review(f: FormData) {
  const user = await requireUser();
  if (!can(user, "decide")) redirect("/panel");
  const id = get(f, "id"),
    status = get(f, "status"),
    note = get(f, "note").slice(0, 500);
  atomic(() => {
    const sql = db(),
      a = sql
        .prepare(
          "SELECT status FROM applications WHERE id=? AND NOT EXISTS(SELECT 1 FROM profiles WHERE aid=applications.id)",
        )
        .get(id);
    if (
      !a ||
      !transitions[String(a.status)]?.includes(status) ||
      (["Eksik evrak", "Reddedildi"].includes(status) && !note)
    )
      redirect("/panel/basvurular?error=1");
    if (
      status === "Onaylandı" &&
      sql
        .prepare(
          "SELECT id FROM documents WHERE aid=? AND status NOT IN ('Onaylandı','Yenilendi')",
        )
        .get(id)
    )
      redirect("/panel/basvurular?error=1");
    sql.prepare("UPDATE applications SET status=? WHERE id=?").run(status, id);
    sql
      .prepare("INSERT INTO decisions(aid,actor,status,note) VALUES(?,?,?,?)")
      .run(id, user.id, status, note);
    audit(user.id, "Başvuru kararı", id, status);
  });
  revalidatePath("/panel", "layout");
  redirect("/panel/basvurular?ok=1");
}

export async function convert(f: FormData) {
  const actor = await requireUser(["admin"]);
  const sql = db(),
    id = get(f, "id"),
    pass = String(f.get("password") ?? "");
  const fail = "/panel/basvurular?duplicate=1";
  if (pass.length < 12 || pass.length > 256) redirect(fail);
  atomic(() => {
    const a = sql
      .prepare(
        "SELECT * FROM applications WHERE id=? AND status='Onaylandı' AND NOT EXISTS(SELECT 1 FROM profiles WHERE aid=applications.id)",
      )
      .get(id);
    if (!a) redirect(fail);
    const result = sql
      .prepare(
        "INSERT OR IGNORE INTO users(name,email,password,role) VALUES(?,?,?,'customer')",
      )
      .run(a.name, a.email, hash(pass));
    if (!result.changes) redirect(fail);
    sql
      .prepare("INSERT INTO profiles VALUES(?,?,?,?)")
      .run(result.lastInsertRowid, id, a.company, a.phone);
    audit(
      actor.id,
      "Başvurudan müşteri oluşturuldu",
      result.lastInsertRowid,
      "Başvuru #" + id,
    );
  });
  redirect("/panel/musteriler?ok=1");
}

export async function editProfile(f: FormData) {
  const user = await requireUser();
  if (!can(user, "edit")) redirect("/panel");
  const name = get(f, "name"),
    company = get(f, "company"),
    phone = get(f, "phone"),
    id = get(f, "id");
  if (
    name.length < 2 ||
    name.length > 100 ||
    company.length > 150 ||
    (phone && !/^(?:\+90|0)?[1-9]\d{9}$/.test(phone))
  )
    redirect("/panel/musteriler?error=1");
  atomic(() => {
    if (
      !db()
        .prepare(
          "UPDATE users SET name=? WHERE id=? AND role IN ('customer','reader')",
        )
        .run(name, id).changes
    )
      redirect("/panel");
    db()
      .prepare(
        "INSERT INTO profiles(uid,company,phone) VALUES(?,?,?) ON CONFLICT(uid) DO UPDATE SET company=excluded.company,phone=excluded.phone",
      )
      .run(id, company, phone);
    audit(user.id, "Müşteri güncellendi", id);
  });
  redirect("/panel/musteriler?ok=1");
}

export async function upload(f: FormData) {
  const user = await requireUser(["customer"]);
  const fail = "/panel/evraklar?error=1";
  const file = await readFile(f, fail);
  if (!file) redirect(fail);
  saveFile(file, get(f, "label").slice(0, 80) || "Evrak", null, user.id);
  redirect("/panel/evraklar?ok=1");
}

export async function verify(f: FormData) {
  const u = await requireUser();
  if (!can(u, "verify")) redirect("/panel");
  const status = get(f, "status");
  if (["Onaylandı", "Reddedildi"].includes(status))
    db()
      .prepare(
        "UPDATE documents SET status=? WHERE id=? AND status!='Yenilendi' AND NOT EXISTS(SELECT 1 FROM applications WHERE id=documents.aid AND status='Onaylandı')",
      )
      .run(status, get(f, "id"));
  revalidatePath("/panel", "layout");
}

export async function supplement(f: FormData) {
  const fail = "/panel/basvurular?fileError=1";
  const user = await requireUser();
  if (!can(user, "applications") || !can(user, "verify")) redirect("/panel");
  const aid = get(f, "id"),
    replace = get(f, "replace");
  const file = await readFile(f, fail);
  if (!file) redirect(fail);
  atomic(() => {
    const sql = db();
    if (
      !sql
        .prepare(
          "SELECT 1 FROM applications WHERE id=? AND status='Eksik evrak'",
        )
        .get(aid)
    )
      redirect(fail);
    if (
      replace &&
      !sql
        .prepare(
          "UPDATE documents SET status='Yenilendi' WHERE id=? AND aid=? AND status='Reddedildi'",
        )
        .run(replace, aid).changes
    )
      redirect(fail);
    const label = replace
      ? "Evrak #" + Number(replace) + " yerine güncel ek"
      : "Ek evrak";
    saveFile(file, label, Number(aid), null);
    sql
      .prepare("INSERT INTO decisions(aid,actor,status,note) VALUES(?,?,?,?)")
      .run(aid, user.id, "Evrak eklendi", label);
  });
  redirect("/panel/basvurular");
}

function selectedRights(f: FormData) {
  const set = new Set(Object.keys(permissions).filter((k) => f.has(k)));
  if (set.has("decide")) set.add("applications");
  if (set.has("edit") || set.has("commission")) set.add("clients");
  if (set.has("verify")) set.add("files");
  return [...set];
}
export async function saveRole(f: FormData) {
  const actor = await requireUser(["admin"]);
  const sql = db(),
    id = get(f, "id"),
    name = get(f, "name"),
    rights = selectedRights(f);
  const fail = "/panel/roller?error=1";
  atomic(() => {
    if (f.get("operation") === "delete") {
      if (
        !sql
          .prepare(
            "DELETE FROM staff_roles WHERE id=? AND NOT EXISTS(SELECT 1 FROM membership WHERE rid=staff_roles.id)",
          )
          .run(id).changes
      )
        redirect(fail);
      audit(actor.id, "Rol silindi", id);
      return;
    }
    if (
      !rights.length ||
      name.length < 2 ||
      name.length > 50 ||
      [
        "süper admin",
        "admin",
        "müşteri",
        "salt okunur müşteri",
        "başvuru sorumlusu",
      ].includes(name.toLocaleLowerCase("tr"))
    )
      redirect(fail);
    if (id) {
      if (
        !sql
          .prepare(
            "UPDATE OR IGNORE staff_roles SET name=?,rights=? WHERE id=?",
          )
          .run(name, rights.join(","), id).changes
      )
        redirect(fail);
      sql
        .prepare(
          "DELETE FROM sessions WHERE uid IN (SELECT uid FROM membership WHERE rid=?)",
        )
        .run(id);
    } else if (
      !sql
        .prepare("INSERT OR IGNORE INTO staff_roles(name,rights) VALUES(?,?)")
        .run(name, rights.join(",")).changes
    )
      redirect(fail);
    audit(
      actor.id,
      id ? "Rol güncellendi" : "Rol eklendi",
      name,
      rights.join(", "),
    );
  });
  redirect("/panel/roller?ok=1");
}
export async function rate(f: FormData) {
  const u = await requireUser();
  if (!can(u, "commission")) redirect("/panel");
  const number = get(f, "number"),
    value = get(f, "rate").replace(",", ".");
  const customer = db()
    .prepare("SELECT id FROM customers WHERE number=?")
    .get(number);
  if (!customer) redirect("/panel/musteriler");
  const path = "/panel/musteriler?no=" + encodeURIComponent(number);
  if (f.get("operation") === "clear")
    db().prepare("DELETE FROM rates WHERE uid=?").run(customer.id);
  else {
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(value) || Number(value) > 100)
      redirect(path + "&error=1");
    db()
      .prepare("INSERT OR REPLACE INTO rates VALUES(?,?)")
      .run(customer.id, Math.round(Number(value) * 100));
  }
  audit(
    u.id,
    "Komisyon değişti",
    number,
    f.get("operation") === "clear" ? "Kaldırıldı" : "%" + value,
  );
  redirect(path + "&ok=1");
}
