import Link from "next/link";
import { db, type User } from "@/lib/db";
import { changePassword, closeOtherSessions } from "./security-actions";
type Query = Record<string, string | undefined>;

export function AccountSecurity({ user, query }: { user: User; query: Query }) {
  const sessions = Number(
    db()
      .prepare(
        "SELECT count(*) n FROM sessions WHERE uid=? AND expires>unixepoch()*1000",
      )
      .get(user.id)?.n,
  );
  return (
    <div className="grid gap-5 lg:grid-cols-2 items-start">
      <section className="box">
        <h2>Şifremi değiştir</h2>
        <p>
          Yeni şifreniz en az 12 karakter olmalı ve mevcut şifrenizden farklı
          olmalıdır. Değişiklik tüm cihazlarda oturumunuzu kapatır.
        </p>
        {query.result === "invalid" && (
          <p role="alert">Yeni şifreyi ve tekrarını kontrol edin.</p>
        )}
        {query.result === "failed" && (
          <p role="alert">
            Mevcut şifre doğrulanamadı. Bilgilerinizi kontrol edin veya 10
            dakika sonra tekrar deneyin.
          </p>
        )}
        <form action={changePassword} className="grid gap-4 mt-4">
          <label>
            Mevcut şifre
            <input
              type="password"
              autoComplete="current-password"
              name="current"
              required
              maxLength={256}
            />
          </label>
          <label>
            Yeni şifre
            <input
              type="password"
              autoComplete="new-password"
              name="password"
              required
              minLength={12}
              maxLength={256}
            />
          </label>
          <label>
            Yeni şifre (tekrar)
            <input
              type="password"
              autoComplete="new-password"
              name="confirm"
              required
              minLength={12}
              maxLength={256}
            />
          </label>
          <button>Şifreyi değiştir</button>
        </form>
      </section>
      <section className="box">
        <h2>Aktif oturumlar</h2>
        <p className="break-all">{user.email}</p>
        {query.result === "closed" && (
          <p role="status">Diğer oturumlar kapatıldı.</p>
        )}
        {sessions > 1 ? (
          <>
            <p>Bu cihaz dahil {sessions} açık oturum var.</p>
            <form action={closeOtherSessions}>
              <button className="light">Diğer oturumları kapat</button>
            </form>
          </>
        ) : (
          <p>Yalnızca bu oturum açık.</p>
        )}
      </section>
    </div>
  );
}

export function AuditLog({ query }: { query: Query }) {
  const sql = db();
  const events = sql
    .prepare("SELECT DISTINCT event FROM audit_log ORDER BY event")
    .all()
    .map((r) => String(r.event));
  const event = events.includes(query.event ?? "") ? String(query.event) : "";
  const before = Number(query.before);
  const cursor =
    Number.isSafeInteger(before) && before > 0
      ? before
      : Number.MAX_SAFE_INTEGER;
  const rows = sql
    .prepare(
      `SELECT a.*,u.name FROM audit_log a LEFT JOIN users u ON u.id=a.actor WHERE a.id<? ${event ? "AND a.event=?" : ""} ORDER BY a.id DESC LIMIT 51`,
    )
    .all(cursor, ...(event ? [event] : []));
  return (
    <section className="box">
      <form
        className="flex flex-wrap items-end gap-3 mb-5"
        action="/panel/kayitlar"
      >
        <label>
          İşlem türü
          <select name="event" defaultValue={event}>
            <option value="">Tüm işlemler</option>
            {events.map((e) => (
              <option key={e}>{e}</option>
            ))}
          </select>
        </label>
        <button>Filtrele</button>
        <Link href="/panel/kayitlar">Sıfırla</Link>
      </form>
      {rows.length ? (
        <div className="overflow-auto">
          <table>
            <thead>
              <tr>
                <th>Tarih (Türkiye)</th>
                <th>İşlemi yapan</th>
                <th>İşlem</th>
                <th>Hedef</th>
                <th>Ayrıntı</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 50).map((r) => (
                <tr key={String(r.id)}>
                  <td>
                    {new Date(
                      String(r.created).replace(" ", "T") + "Z",
                    ).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}
                  </td>
                  <td>
                    {r.actor === null
                      ? "Sistem"
                      : String(r.name ?? "Kullanıcı") + " #" + r.actor}
                  </td>
                  <td>{String(r.event)}</td>
                  <td>{String(r.target)}</td>
                  <td
                    style={{
                      whiteSpace: "normal",
                      minWidth: 180,
                      overflowWrap: "anywhere",
                    }}
                  >
                    {String(r.detail || "—")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>Henüz kayıt yok.</p>
      )}
      {rows.length > 50 && (
        <Link
          href={
            "/panel/kayitlar?event=" +
            encodeURIComponent(event) +
            "&before=" +
            rows[49].id
          }
        >
          Daha eski kayıtlar →
        </Link>
      )}
    </section>
  );
}
