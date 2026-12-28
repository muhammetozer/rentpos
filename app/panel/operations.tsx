import {
  db,
  can,
  transitions,
  permissions,
  type User,
  type Right,
} from "@/lib/db";
import {
  supplement,
  review,
  convert,
  editProfile,
  upload,
  verify,
} from "../actions";
import { Download, FolderOpen } from "lucide-react";
import Link from "next/link";

type Row = Record<string, string>;
type Options = { user: User; query: Record<string, string | undefined> };
function Filter({
  q,
  status,
  choices,
}: {
  q: string;
  status: string;
  choices: string[];
}) {
  return (
    <form className="box flex flex-wrap gap-3 mb-5">
      <label>
        Arama
        <input
          name="q"
          placeholder="Ad, şirket, e-posta veya no"
          defaultValue={q}
        />
      </label>
      <label>
        Durum
        <select name="status" defaultValue={status}>
          <option value="">Tümü</option>
          {choices.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <button className="self-end">Filtrele</button>
    </form>
  );
}
function Badge({ value }: { value: string }) {
  return (
    <span data-status={value} className="pill">
      {value}
    </span>
  );
}
function Hidden({ id }: { id: string }) {
  return <input type="hidden" name="id" value={id} />;
}
function Empty() {
  return (
    <div className="box text-center">
      <FolderOpen className="mx-auto mb-3 text-gray-400" />
      Kayıt bulunamadı.
    </div>
  );
}
export function Rights({ user }: { user?: User }) {
  return (
    <details className="w-full" open={user?.role === "review"}>
      <summary className="cursor-pointer">Başvuru sorumlusu yetkileri</summary>
      <div className="grid md:grid-cols-3 gap-4 mt-4">
        {Object.entries(permissions).map(([key, label]) => (
          <label key={key}>
            <input
              type="checkbox"
              name={key}
              defaultChecked={
                user?.role === "review"
                  ? can(user, key as Right)
                  : key === "applications"
              }
            />{" "}
            {label}
          </label>
        ))}
      </div>
    </details>
  );
}
export function Applications({ user, query }: Options) {
  const q = String(query.q || ""),
    status = String(query.status || "");
  const rows = db()
    .prepare(
      "SELECT a.*,p.uid FROM applications a LEFT JOIN profiles p ON p.aid=a.id WHERE instr(lower(a.name||' '||a.company||' '||a.email),lower(?))>0 AND (?='' OR a.status=?) ORDER BY a.id DESC",
    )
    .all(q, status, status) as Row[];
  return (
    <>
      <Filter q={q} status={status} choices={Object.keys(transitions)} />
      {query.error && (
        <p role="alert">
          Durum değişmedi. Ret ve eksik evrak için açıklama, onay için tüm
          eklerin onaylanması gerekir.
        </p>
      )}
      {query.fileError && (
        <p role="alert">
          Dosyayı ve başvuru durumunu kontrol edin. En fazla 5 MB PDF, JPEG veya
          PNG yükleyin.
        </p>
      )}
      {query.duplicate && (
        <p role="alert">
          Hesap açılamadı. E-posta kullanımda olabilir. Başvuru durumunu ve
          şifreyi kontrol edin.
        </p>
      )}
      {query.ok && <p role="status">Karar kaydedildi.</p>}
      {!rows.length && <Empty />}
      {rows.map((a) => (
        <article key={a.id} className="box mb-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <small>
                #{a.id} · {a.kind} · {a.created} UTC
              </small>
              <h2>{a.company || a.name}</h2>
              <p>
                {a.company && a.name + " · "}
                {a.email} · {a.phone}
              </p>
            </div>
            <Badge value={a.status} />
          </div>
          {can(user, "files") && <Documents user={user} aid={a.id} />}
          <details className="my-3">
            <summary>Karar geçmişi</summary>
            <div className="my-3">Başvuru alındı · {a.created} UTC</div>
            {(
              db()
                .prepare(
                  "SELECT d.*,u.name FROM decisions d JOIN users u ON d.actor=u.id WHERE aid=? ORDER BY d.id",
                )
                .all(a.id) as Row[]
            ).map((d) => (
              <p key={d.id}>
                {d.created} UTC · {d.name} · <b>{d.status}</b> {d.note}
              </p>
            ))}
          </details>
          {a.uid ? (
            <Badge value="Müşteri oluşturuldu" />
          ) : (
            <>
              {can(user, "decide") && (
                <form action={review} className="rowform">
                  <Hidden id={a.id} />
                  <label>
                    Yeni durum
                    <select name="status">
                      {transitions[a.status]?.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                  <label className="grow">
                    Karar notu
                    <input
                      name="note"
                      maxLength={500}
                      placeholder="Ret ve eksik evrak için zorunlu"
                    />
                  </label>
                  <button>Kararı kaydet</button>
                </form>
              )}
              {user.role === "admin" && a.status === "Onaylandı" && (
                <form action={convert} className="rowform">
                  <Hidden id={a.id} />
                  <label>
                    Müşteri şifresi
                    <input
                      type="password"
                      required
                      minLength={12}
                      placeholder="En az 12 karakter"
                      name="password"
                      autoComplete="new-password"
                    />
                  </label>
                  <button>Müşteri oluştur</button>
                </form>
              )}
            </>
          )}
        </article>
      ))}
    </>
  );
}
export function Clients({ user, query }: Options) {
  const q = String(query.q || ""),
    status = String(query.status || "");
  const rows = db()
    .prepare(
      `SELECT * FROM customers WHERE instr(lower(name||' '||coalesce(company,'')||' '||email||' '||number),lower(?))>0 AND (?='' OR active=?) ORDER BY id DESC`,
    )
    .all(q, status, Number(status === "Aktif")) as Row[];
  return (
    <>
      <Filter q={q} status={status} choices={["Aktif", "Pasif"]} />
      {query.ok && <p role="status">Müşteri kaydedildi.</p>}
      {query.error && (
        <p role="alert">Ad ve telefon bilgilerini kontrol edin.</p>
      )}
      {!rows.length && <Empty />}
      {rows.map((c) => (
        <article key={c.id} className="box mb-4">
          <div className="flex justify-between flex-wrap gap-3">
            <div>
              <small>
                {c.number} {c.aid && " · BAŞVURU #" + c.aid}
              </small>
              <h2>
                <Link href={"/panel/musteriler?no=" + c.number}>
                  {c.company || c.name} →
                </Link>
              </h2>
              <p>
                {c.company && c.name + " · "}
                {c.email} {c.phone && " · " + c.phone}
              </p>
            </div>
            <Badge value={c.active ? "Aktif" : "Pasif"} />
          </div>
          {can(user, "edit") && (
            <details>
              <summary>Bilgileri düzenle</summary>
              <form action={editProfile} className="rowform">
                <Hidden id={c.id} />
                {["name", "company", "phone"].map((key, i) => (
                  <label key={key}>
                    {["Ad soyad", "Şirket", "Telefon"][i]}
                    <input
                      name={key}
                      defaultValue={c[key] || ""}
                      required={!i}
                    />
                  </label>
                ))}
                <button>Kaydet</button>
              </form>
            </details>
          )}
          {can(user, "files") && <Documents user={user} uid={c.id} />}
          {user.role === "admin" && (
            <Link className="mt-4" href={"/panel/kullanicilar#user-" + c.id}>
              Hesap ve yetkiler →
            </Link>
          )}
        </article>
      ))}
    </>
  );
}
export function Documents({
  user,
  aid,
  uid,
  query,
}: {
  user: User;
  aid?: string;
  uid?: string;
  query?: Options["query"];
}) {
  const full = !uid && !aid,
    staff = can(user, "files");
  const owner = staff ? uid : user.id;
  const rows = db()
    .prepare(
      `SELECT d.id,d.label,d.aid,d.ext,d.status,d.created,a.status AS stage,coalesce(u.name,a.name) AS person FROM documents d LEFT JOIN applications a ON d.aid=a.id LEFT JOIN users u ON u.id=d.uid WHERE ` +
        (aid
          ? "d.aid=?"
          : owner
            ? "(d.uid=? OR d.aid IN (SELECT aid FROM profiles WHERE uid=?))"
            : "1") +
        " ORDER BY d.id DESC",
    )
    .all(...(aid ? [aid] : owner ? [owner, owner] : [])) as Row[];
  return (
    <div className={full ? "box" : "my-3"}>
      {query?.error && (
        <p role="alert">En fazla 5 MB PDF, PNG veya JPEG yükleyin.</p>
      )}
      {query?.ok && <p role="status">Evrak yüklendi.</p>}
      {user.role === "customer" && (
        <form action={upload} className="rowform">
          <label>
            Belge adı
            <input
              required
              name="label"
              placeholder="Örn. Vergi levhası"
              maxLength={80}
            />
          </label>
          <label>
            PDF, PNG veya JPEG · 5 MB
            <input
              required
              type="file"
              name="file"
              accept=".pdf,.jpg,.jpeg,.png"
            />
          </label>
          <button>Evrak yükle</button>
        </form>
      )}
      {aid &&
        can(user, "verify") &&
        db()
          .prepare(
            "SELECT 1 FROM applications WHERE id=? AND status='Eksik evrak'",
          )
          .get(aid) != null && (
          <form action={supplement} className="rowform">
            <Hidden id={aid} />
            <label>
              Güncel evrak (PDF, JPEG, PNG · 5 MB)
              <input
                name="file"
                type="file"
                required
                accept=".pdf,.jpg,.jpeg,.png"
              />
            </label>
            <label>
              İlgili belge
              <select name="replace">
                <option value="">Yeni ek</option>
                {rows
                  .filter((d) => d.status === "Reddedildi")
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      #{d.id} {d.label} yerine
                    </option>
                  ))}
              </select>
            </label>
            <button>Başvuruya ekle</button>
          </form>
        )}
      {!rows.length && <p>Ekli evrak yok.</p>}
      {rows.map((d) => (
        <div className="rowform" key={d.id}>
          <div className="grow">
            <a href={"/evrak/" + d.id} download>
              <Download size={16} />
              {d.label} · {d.ext.toUpperCase()}
            </a>
            <div>
              {full && staff && d.person + " · "}
              {d.aid && "Başvuru #" + d.aid + " · "}
              {d.created} UTC
            </div>
          </div>
          <Badge value={d.status} />
          {can(user, "verify") &&
            d.status !== "Yenilendi" &&
            d.stage !== "Onaylandı" && (
              <form action={verify} className="flex gap-2">
                <Hidden id={d.id} />
                <button name="status" value="Onaylandı">
                  Onayla
                </button>
                <button className="light" name="status" value="Reddedildi">
                  Reddet
                </button>
              </form>
            )}
        </div>
      ))}
    </div>
  );
}
