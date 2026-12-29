import Migrate from "../migrate";
import { configured, merchants, sameScope } from "@/lib/payinall";
import { AccountSecurity, AuditLog } from "../security";
import Finance from "../finance";
import { ChartColumn, History, UserRound, UserRoundPlus } from "lucide-react";
import { Payments } from "../pay";
import { Wallet } from "lucide-react";
import Roles from "../roles";
import Customer from "../customer";
import { assignedRole, staffRoles } from "@/lib/db";
import { ShieldCheck } from "lucide-react";
import Export from "../export";
import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  LayoutDashboard,
  CreditCard,
  Users,
  ClipboardList,
  LogOut,
  ArrowUpRight,
  Inbox,
  Contact,
  Files,
} from "lucide-react";
import { Brand, type Props } from "../../portal";
import { manage, logout } from "../../actions";
import { Applications, Clients, Documents, Rights } from "../operations";
import { can, db, requireUser, type User } from "@/lib/db";
type PageProps = Props & { params: Promise<{ section: string }> };
const roles = {
  admin: "Süper Admin",
  review: "Başvuru sorumlusu",
  customer: "Müşteri",
  reader: "Salt okunur müşteri",
};
const links = [
  ["ozet", "Genel bakış"],
  ["sanal-pos", "Sanal POS İşlemleri"],
  ["basvurular", "Başvurular"],
  ["kullanicilar", "Kullanıcılar"],
  ["musteriler", "Müşteriler"],
  ["evraklar", "Evraklar"],
  ["roller", "Roller"],
  ["tahsilat", "Tahsilat"],
  ["aktarim", "Müşteri aktarımı"],
  ["hesap", "Hesabım"],
  ["kayitlar", "İşlem günlüğü"],
  ["finans", "Finans yönetimi"],
];
export default function Page(props: PageProps) {
  return (
    <Suspense fallback={<p>Yükleniyor…</p>}>
      <Dashboard {...props} />
    </Suspense>
  );
}
async function Dashboard({ params, searchParams }: PageProps) {
  const user = await requireUser();
  const { section } = await params,
    { q = "", status = "", ok, error } = await searchParams;
  const admin = user.role === "admin",
    reviewer = user.role === "review";
  const allowed = [
    true,
    !reviewer,
    can(user, "applications"),
    admin,
    can(user, "clients"),
    !reviewer || can(user, "files"),
    admin,
    admin || user.role === "customer",
    admin,
    true,
    admin,
    admin,
  ];
  const index = links.findIndex(([s]) => s === section);
  if (index < 0) notFound();
  if (!allowed[index]) redirect("/panel");
  const sql = db();
  const owner = admin ? "1" : "t.uid=?";
  const args = admin ? [] : [user.id];
  const totals =
    !reviewer && index === 0
      ? sql
          .prepare(
            "SELECT count(*) n,coalesce(sum(CASE WHEN status='Başarılı' THEN amount ELSE 0 END),0) paid FROM transactions t WHERE " +
              owner,
          )
          .get(...args)
      : null;
  return (
    <div className="portal dashboard">
      <header>
        <div className="shell">
          <Brand />
          <div className="flex items-center gap-4">
            <div className="text-right">
              {user.name}
              <div className="text-xs text-gray-500">
                {assignedRole(user.id)?.name ??
                  roles[user.role as keyof typeof roles]}
                {["customer", "reader"].includes(user.role) &&
                  " · RP-" + (100000 + user.id)}
              </div>
            </div>
            <form action={logout}>
              <button className="light" aria-label="Çıkış yap">
                <LogOut size={17} />
              </button>
            </form>
          </div>
        </div>
      </header>
      <main>
        <nav>
          <Link className="sidebrand" href="/panel">
            RentPos
          </Link>
          {links.map(([s, title], i) => {
            const Icon = [
              LayoutDashboard,
              CreditCard,
              ClipboardList,
              Users,
              Contact,
              Files,
              ShieldCheck,
              Wallet,
              UserRoundPlus,
              UserRound,
              History,
              ChartColumn,
            ][i];
            return (
              allowed[i] && (
                <Link
                  key={s}
                  href={"/panel/" + s}
                  aria-current={s === section ? "page" : undefined}
                >
                  <Icon size={18} />
                  {title}
                </Link>
              )
            );
          })}
        </nav>
        <div className="flex flex-wrap items-center justify-between gap-3 my-6">
          <h1>{links[index][1]}</h1>
          {admin && index === 4 && (
            <Link className="cta" href="/panel/aktarim">
              Müşteri aktar
            </Link>
          )}
          {(admin || user.role === "customer") && index < 2 && (
            <Link className="cta" href="/panel/tahsilat">
              Tahsilat Al <ArrowUpRight size={18} />
            </Link>
          )}
        </div>
        {index === 0 && (
          <div className="grid gap-4 md:grid-cols-3 mb-6">
            {totals && (
              <>
                <article className="box accent">
                  Brüt tahsilat<h1>{money(Number(totals.paid))}</h1>
                </article>
                <article className="box">
                  Sanal POS işlemi<h1>{Number(totals.n)}</h1>
                </article>
              </>
            )}
            {allowed[2] && (
              <article className="box">
                Yeni başvurular
                <h1>
                  {Number(
                    sql
                      .prepare(
                        "SELECT COUNT(*) n FROM applications WHERE status='Yeni'",
                      )
                      .get()?.n,
                  )}
                </h1>
              </article>
            )}
          </div>
        )}
        {index === 11 ? (
          <Finance query={await searchParams} />
        ) : index === 9 ? (
          <AccountSecurity user={user} query={await searchParams} />
        ) : index === 10 ? (
          <AuditLog query={await searchParams} />
        ) : index === 8 ? (
          <Migrate
            configured={configured && sameScope()}
            mail={
              !!(
                process.env.SMTP_HOST &&
                process.env.SMTP_FROM &&
                process.env.APP_URL?.startsWith("https://")
              )
            }
            linked={merchants().filter((m) => m.uid).length}
            initial={
              sameScope()
                ? merchants()
                    .filter((m) => m.enabled && !m.uid)
                    .map((m) => ({
                      id: m.id,
                      company: m.name,
                      name: "",
                      email: "",
                      phone: "",
                    }))
                : []
            }
            existing={sql
              .prepare("SELECT email FROM users")
              .all()
              .map((x) => String(x.email))}
          />
        ) : index === 7 ? (
          <Payments user={user} query={await searchParams} />
        ) : index === 6 ? (
          <Roles query={await searchParams} />
        ) : index === 4 && (await searchParams).no ? (
          <Customer user={user} query={await searchParams} />
        ) : index === 3 ? (
          <>
            <article className="box mb-5">
              <h2>Kullanıcı oluştur</h2>
              <p>
                Özel personel rollerinin izinleri Roller sayfasından yönetilir.
                Aşağıdaki kutular yalnızca Başvuru sorumlusu seçildiğinde
                geçerlidir. Karar, düzenleme ve değerlendirme yetkileri ilgili
                görüntüleme iznini de verir. Müşteriler kendi işlemlerini görür.
                Salt okunur hesaplar tahsilat başlatamaz.
              </p>
              {ok && <p role="status">Kullanıcı kaydedildi.</p>}
              {error && (
                <p role="alert">
                  Bilgileri kontrol edin. E-posta zaten kayıtlı olabilir.
                </p>
              )}
              <Account />
            </article>
            {(
              sql
                .prepare(
                  "SELECT id,name,email,role,active FROM users ORDER BY id DESC",
                )
                .all() as User[]
            ).map((u) => (
              <article className="box mb-3" key={u.id} id={"user-" + u.id}>
                <h2>
                  {u.name} {!u.active && " · Pasif"}
                </h2>
                <p>
                  {u.email} ·{" "}
                  {assignedRole(u.id)?.name ??
                    roles[u.role as keyof typeof roles]}
                </p>
                {u.role !== "admin" && <Account user={u} />}
              </article>
            ))}
          </>
        ) : index === 4 ? (
          <Clients user={user} query={await searchParams} />
        ) : index === 5 ? (
          <Documents user={user} query={await searchParams} />
        ) : index === 2 || reviewer ? (
          allowed[2] ? (
            <Applications user={user} query={await searchParams} />
          ) : allowed[4] ? (
            <Clients user={user} query={await searchParams} />
          ) : (
            <Documents user={user} />
          )
        ) : (
          <article className="box">
            <div className="flex justify-between flex-wrap gap-3 mb-5">
              <h2>{index ? "İşlem geçmişi" : "Son işlemler"}</h2>
              {index ? (
                <form className="flex flex-wrap gap-2">
                  <input placeholder="İşlem no" name="q" defaultValue={q} />
                  <select
                    name="status"
                    aria-label="İşlem durumu"
                    defaultValue={status}
                  >
                    <option value="">Tüm durumlar</option>
                    {[
                      "Başarılı",
                      "Beklemede",
                      "Başarısız",
                      "İade",
                      "Kısmi iade",
                      "İptal",
                      "Kontrol bekliyor",
                    ].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                  <button>Ara</button>
                </form>
              ) : (
                <Link href="/panel/sanal-pos">Tümünü gör →</Link>
              )}
            </div>
            <Transactions
              rows={sql
                .prepare(
                  `WITH adjustments AS (
 SELECT ref, sum(CASE WHEN state='done' THEN amount ELSE 0 END) returned,
 max(state NOT IN ('done','rejected')) pending,max(kind='void' AND state='done') cancelled
 FROM reversals GROUP BY ref)
 SELECT t.reference,t.created,t.amount,t.status,t.returned,u.email FROM (
 SELECT x.*,coalesce(a.returned,0) returned,CASE WHEN a.pending THEN 'Kontrol bekliyor'
 WHEN a.cancelled THEN 'İptal' WHEN a.returned=x.amount THEN 'İade'
 WHEN a.returned>0 THEN 'Kısmi iade' ELSE x.original END status
 FROM (SELECT uid,created,amount,reference,status original FROM transactions) x LEFT JOIN adjustments a ON a.ref=x.reference
 ) t JOIN users u ON t.uid=u.id WHERE ` +
                    owner +
                    " AND instr(t.reference,?)>0 AND (?='' OR t.status=?) ORDER BY t.created DESC LIMIT ?",
                )
                .all(
                  ...args,
                  index ? String(q) : "",
                  index ? String(status) : "",
                  index ? String(status) : "",
                  index ? -1 : 5,
                )}
              admin={admin}
            />
          </article>
        )}
      </main>
    </div>
  );
}
function Account({ user }: { user?: User }) {
  const custom = user && assignedRole(user.id);
  return (
    <form action={manage} className="flex items-end flex-wrap gap-3">
      {user ? (
        <input type="hidden" name="id" value={user.id} />
      ) : (
        <>
          <label>
            Ad soyad
            <input required name="name" minLength={2} />
          </label>
          <label>
            E-posta
            <input required type="email" name="email" />
          </label>
        </>
      )}
      <label>
        Yetki
        <select
          name="role"
          defaultValue={
            custom ? "staff:" + custom.id : user?.role || "customer"
          }
        >
          {Object.entries(roles)
            .slice(1)
            .map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          {staffRoles().map((r) => (
            <option key={r.id} value={"staff:" + r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {user ? "Yeni şifre (isteğe bağlı)" : "Şifre"}
        <input
          name="password"
          type="password"
          autoComplete="new-password"
          placeholder="En az 12 karakter"
          minLength={12}
          required={!user}
        />
      </label>
      {user && (
        <label>
          <input name="active" type="checkbox" defaultChecked={!!user.active} />{" "}
          Aktif
        </label>
      )}
      <Rights user={user} />
      <button>{user ? "Güncelle" : "Oluştur"}</button>
    </form>
  );
}
function Empty() {
  return (
    <div className="text-center py-12 text-gray-500">
      <Inbox className="mx-auto mb-3" size={36} />
      Kayıt bulunamadı.
    </div>
  );
}
function money(n: number) {
  return (n / 100).toLocaleString("tr-TR", {
    style: "currency",
    currency: "TRY",
  });
}
function Transactions({
  rows,
  admin,
}: {
  rows: Record<string, unknown>[];
  admin: boolean;
}) {
  return (
    <div className="overflow-auto">
      {rows.length > 0 && (
        <Export rows={rows.map((row) => ({ ...row }))} admin={admin} />
      )}
      <table>
        <thead>
          <tr>
            <th>İşlem no</th>
            {admin && <th>Müşteri</th>}
            <th>Tarih (UTC)</th>
            <th>Durum</th>
            <th>Brüt tutar</th>
            <th>İptal / iade</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={String(r.reference)}>
              <td>{String(r.reference)}</td>
              {admin && <td>{String(r.email)}</td>}
              <td>{String(r.created)}</td>
              <td>{String(r.status)}</td>
              <td>{money(Number(r.amount))}</td>
              <td>{money(Number(r.returned))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <Empty />}
    </div>
  );
}
