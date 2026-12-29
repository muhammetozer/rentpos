import { connection as requestTime } from "next/server";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { randomBytes, scryptSync, createHash } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

export type User = {
  id: number;
  name: string;
  email: string;
  role: string;
  active: number;
};
export function hash(pass: string, salt = randomBytes(16).toString("hex")) {
  return (
    salt +
    ":" +
    scryptSync(pass, salt, 64, { N: 32768, maxmem: 67108864 }).toString("hex")
  );
}
export const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
let connection: DatabaseSync;
export function db() {
  if (connection) return connection;
  const dir = process.env.RENTPOS_DIR || "private-data";
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const sql = new DatabaseSync(dir + "/rentpos.sqlite");
  sql.exec(`PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT,email TEXT UNIQUE,password TEXT,role TEXT,active INTEGER DEFAULT 1);
 CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,uid INTEGER,expires INTEGER);
 CREATE TABLE IF NOT EXISTS attempts(email TEXT PRIMARY KEY,n INTEGER,until INTEGER);
 CREATE TABLE IF NOT EXISTS applications(id INTEGER PRIMARY KEY,kind TEXT,name TEXT,company TEXT,email TEXT,phone TEXT,status TEXT DEFAULT 'Yeni',created TEXT DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE IF NOT EXISTS transactions(id INTEGER PRIMARY KEY,uid INTEGER REFERENCES users(id),reference TEXT UNIQUE,created TEXT DEFAULT CURRENT_TIMESTAMP,amount INTEGER NOT NULL,status TEXT);
 CREATE TABLE IF NOT EXISTS grants(uid INTEGER PRIMARY KEY,rights TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS profiles(uid INTEGER PRIMARY KEY,aid INTEGER UNIQUE,company TEXT,phone TEXT);
 CREATE TABLE IF NOT EXISTS decisions(id INTEGER PRIMARY KEY,aid INTEGER,actor INTEGER,status TEXT,note TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE IF NOT EXISTS documents(id INTEGER PRIMARY KEY,aid INTEGER,uid INTEGER,label TEXT,ext TEXT,data BLOB,status TEXT DEFAULT 'Yeni',created TEXT DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE IF NOT EXISTS staff_roles(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL UNIQUE COLLATE NOCASE,rights TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS membership(uid INTEGER PRIMARY KEY REFERENCES users(id),rid INTEGER NOT NULL REFERENCES staff_roles(id));
 CREATE TABLE IF NOT EXISTS rates(uid INTEGER PRIMARY KEY REFERENCES users(id),bps INTEGER NOT NULL CHECK(bps BETWEEN 0 AND 10000));
 CREATE VIEW IF NOT EXISTS customers AS SELECT u.id,u.name,u.email,u.active,u.role,'RP-'||(100000+u.id) AS number,p.company,p.phone,p.aid FROM users u LEFT JOIN profiles p ON u.id=p.uid WHERE u.role IN ('customer','reader');
 CREATE TABLE IF NOT EXISTS resets(uid INTEGER PRIMARY KEY REFERENCES users(id),token TEXT NOT NULL UNIQUE,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS imports(uid INTEGER PRIMARY KEY,actor INTEGER,merchant TEXT UNIQUE,created TEXT DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE IF NOT EXISTS pay_scope(id INTEGER PRIMARY KEY,scope TEXT);
 CREATE TABLE IF NOT EXISTS pay_merchants(id TEXT PRIMARY KEY,name TEXT,enabled INTEGER,uid INTEGER UNIQUE,uuid TEXT UNIQUE,remote TEXT,draft TEXT,version TEXT UNIQUE,published TEXT,busy INTEGER DEFAULT 0,removed INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS pay_links(ref TEXT PRIMARY KEY,nonce TEXT UNIQUE,uid INTEGER,merchant TEXT,amount INTEGER,note TEXT,state TEXT,linkId TEXT UNIQUE,url TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP,returned INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS tariffs(merchant TEXT, since INTEGER, prices TEXT NOT NULL, PRIMARY KEY(merchant,since));
 CREATE TABLE IF NOT EXISTS sale_info(ref TEXT PRIMARY KEY,merchant TEXT NOT NULL,day TEXT NOT NULL,installment INTEGER,fee INTEGER,cost INTEGER);
 CREATE TABLE IF NOT EXISTS reversals(id TEXT PRIMARY KEY,ref TEXT NOT NULL,kind TEXT NOT NULL,amount INTEGER NOT NULL,state TEXT NOT NULL,provider TEXT,created TEXT DEFAULT CURRENT_TIMESTAMP);
 CREATE INDEX IF NOT EXISTS by_sale ON reversals(ref,state);
 CREATE TABLE IF NOT EXISTS settlements(ref TEXT PRIMARY KEY,fee INTEGER,cost INTEGER,expense INTEGER,returned INTEGER);
 CREATE TABLE IF NOT EXISTS audit_log(id INTEGER PRIMARY KEY,actor INTEGER,event TEXT NOT NULL,target TEXT NOT NULL,detail TEXT NOT NULL,created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE INDEX IF NOT EXISTS audit_event ON audit_log(event,id);
 CREATE INDEX IF NOT EXISTS by_owner ON transactions(uid,created);`);
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (
    ADMIN_EMAIL &&
    ADMIN_PASSWORD &&
    ADMIN_PASSWORD.length >= 12 &&
    !sql.prepare("SELECT id FROM users LIMIT 1").get()
  ) {
    sql
      .prepare(
        "INSERT OR IGNORE INTO users(name,email,password,role) VALUES(?,?,?,'admin')",
      )
      .run(
        "Süper Admin",
        ADMIN_EMAIL.trim().toLowerCase(),
        hash(ADMIN_PASSWORD),
      );
  }
  connection = sql;
  return sql;
}
export async function requireUser(roles?: string[]) {
  await requestTime();
  const token = (await cookies()).get("rp_session")?.value;
  if (!token) redirect("/giris");
  const u = db()
    .prepare(
      "SELECT id,name,email,role,active FROM users JOIN sessions ON users.id=sessions.uid WHERE token=? AND expires>? AND active=1",
    )
    .get(digest(token), Date.now()) as User | undefined;
  if (!u) redirect("/giris");
  if (roles && !roles.includes(u.role)) redirect("/panel");
  return u;
}

export const permissions = {
  applications: "Başvuruları gör",
  decide: "Başvuru kararı ver",
  clients: "Müşterileri gör",
  edit: "Müşteri bilgilerini düzenle",
  commission: "Komisyonu gör ve düzenle",
  files: "Evrakları indir",
  verify: "Evrakları değerlendir",
};
export type Right = keyof typeof permissions;
export function can(user: User, right: Right) {
  if (user.role === "admin") return true;
  if (user.role !== "review") return false;
  const grant =
    assignedRole(user.id) ??
    db().prepare("SELECT rights FROM grants WHERE uid=?").get(user.id);
  return String(grant?.rights ?? "applications,decide")
    .split(",")
    .includes(right);
}
export function atomic(fn: () => void) {
  const sql = db();
  sql.exec("BEGIN IMMEDIATE");
  try {
    fn();
    sql.exec("COMMIT");
  } catch (error) {
    sql.exec("ROLLBACK");
    throw error;
  }
}
export const transitions: Record<string, string[]> = {
  Yeni: ["İncelemede"],
  İncelemede: ["Eksik evrak", "Onaylandı", "Reddedildi"],
  "Eksik evrak": ["İncelemede"],
  Reddedildi: ["İncelemede"],
  Onaylandı: ["İncelemede"],
};

export type StaffRole = { id: number; name: string; rights: string };
export function assignedRole(uid: number) {
  return db()
    .prepare(
      "SELECT r.* FROM staff_roles r JOIN membership m ON r.id=m.rid WHERE m.uid=?",
    )
    .get(uid) as StaffRole | undefined;
}
export function staffRoles() {
  return db()
    .prepare("SELECT * FROM staff_roles ORDER BY name")
    .all() as StaffRole[];
}

export function audit(
  actor: number | null,
  event: string,
  target: string | number | bigint,
  detail = "",
) {
  db()
    .prepare("INSERT INTO audit_log(actor,event,target,detail) VALUES(?,?,?,?)")
    .run(actor, event, String(target), detail);
}
