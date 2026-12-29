import CheckConnection from "./check-connection";
import Checkout from "./checkout";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { db, type User } from "@/lib/db";
import {
  configured,
  maskedMain,
  installments,
  linkReady,
  reportReady,
  priceReady,
  mode,
  merchant,
  merchants,
  safeLink,
  sameScope,
  type Price,
} from "@/lib/payinall";
import { refresh, sync, pricing } from "./pay-actions";
import Copy from "./copy";
type Query = Record<string, string | undefined>;
const messages: Record<string, string> = {
  connection:
    "Payinall yanıtı doğrulanamadı. Bağlantı ve hesap ayarlarını kontrol edin.",
  updated: "Alt bayi listesi güncellendi.",
  date: "En fazla 31 günlük tarih aralığı seçin.",
  amount: "Pozitif bir tutar girin. En fazla iki ondalık basamak kullanın.",
  invalid: "Aktif müşteri seçin.",
  created: "Talep kaydedildi. Aşağıdaki ödeme bağlantısını kontrol edin.",
  failed:
    "Link doğrulanamadı. Yeniden denemeden önce Payinall kayıtlarını kontrol edin.",
  binding: "Eşleştirme yapılamadı. Bayi ve UUID bilgilerini kontrol edin.",
  rates:
    "Tüm oranları 0–100 aralığında, en fazla dört ondalıkla girin. Satış oranı maliyetten düşük olamaz. Sayfayı yenileyip tekrar deneyin.",
  publishError:
    "Yayın teyit edilemedi. Tekrar göndermeden önce Payinall fiyatlarını kontrol edin.",
  published: "Payinall fiyatları doğrulandı.",
  bound: "Alt bayi eşleştirildi.",
  saved: "Tarife taslak olarak kaydedildi.",
};
function Notice({ query }: { query: Query }) {
  if (query.msg === "synced")
    return (
      <p role="status">
        {query.count} kayıt işlendi. {query.skip} kayıt kapsam dışında veya
        inceleme gerektiriyor.{" "}
        <Link href="/panel/kayitlar?event=Satış%20eşitleme">
          Eşitleme ayrıntıları
        </Link>
      </p>
    );
  return query.msg && Object.hasOwn(messages, query.msg) ? (
    <p
      role={
        [
          "connection",
          "date",
          "amount",
          "invalid",
          "failed",
          "binding",
          "rates",
          "publishError",
        ].includes(query.msg)
          ? "alert"
          : "status"
      }
    >
      {messages[query.msg]}
    </p>
  ) : null;
}
const money = (n: number) =>
  (n / 100).toLocaleString("tr-TR", { style: "currency", currency: "TRY" });
export function Payments({ user, query }: { user: User; query: Query }) {
  const admin = user.role === "admin";
  const choices = admin
    ? (db()
        .prepare(
          "SELECT c.id,c.name,c.company,c.number,m.id AS merchant FROM customers c JOIN pay_merchants m ON c.id=m.uid WHERE m.enabled=1 AND c.active=1 AND c.role='customer'",
        )
        .all() as {
        id: string;
        name: string;
        company: string;
        number: string;
        merchant: string;
      }[])
    : [];
  const m = admin ? undefined : merchant(user.id);
  const ready =
    sameScope() && linkReady && (admin ? choices.length > 0 : m?.enabled);
  const rows = db()
    .prepare(
      "SELECT l.*,u.name,u.active,u.role FROM pay_links l JOIN users u ON u.id=l.uid WHERE ? OR l.uid=? ORDER BY l.rowid DESC LIMIT 50",
    )
    .all(Number(admin), user.id) as Record<string, string>[];
  const day = (i: number) =>
    String(
      db()
        .prepare("SELECT date('now',?) AS d")
        .get(i + " days")?.d,
    );
  if (!sameScope())
    return (
      <article className="box">
        Payinall hesabı veya ortamı bu veritabanıyla eşleşmiyor.
      </article>
    );
  return (
    <>
      <Notice query={query} />
      <Checkout
        key={query.msg}
        nonce={randomUUID()}
        admin={admin}
        choices={
          admin
            ? choices.map((c) => ({ ...c, id: String(c.id) }))
            : [
                {
                  id: String(user.id),
                  name: user.name,
                  company: m?.name || "",
                  merchant: m?.id || "",
                  number: "RP-" + (100000 + user.id),
                },
              ]
        }
        mode={mode}
        ready={!!ready}
        connected={linkReady}
      />
      <div className="mb-5">
        {admin ? (
          <article className="box">
            <h2>Payinall bağlantısı</h2>
            <p>
              Ana bayi · {maskedMain} ·{" "}
              {priceReady
                ? "Fiyat servisi ayarları tanımlı"
                : "Fiyat yayını kapalı"}
            </p>
            {configured ? (
              <>
                <p>
                  {mode === "test" ? "Test" : "Canlı"} ortamı ·{" "}
                  {reportReady
                    ? "Rapor ayarları tanımlı"
                    : "Rapor birimi veya entegratör ayarları eksik"}{" "}
                  ·{" "}
                  {linkReady
                    ? "Ödeme linki alanları tanımlı"
                    : "Ödeme linki ayarları eksik"}
                </p>
                <CheckConnection />
              </>
            ) : (
              <p>
                Sunucuda <code>npm run payinall:setup</code> komutunu
                çalıştırın.
              </p>
            )}
            <p>
              {configured
                ? "Sunucu ayarları tanımlı."
                : "API erişim bilgileri eksik."}{" "}
              {merchants().filter((x) => x.enabled).length} aktif alt bayi.
              Eşleştirme için{" "}
              <Link href="/panel/musteriler">müşteri detayını</Link> açın.{" "}
              <Link href="/panel/aktarim">Mevcut müşterileri aktar →</Link>
            </p>
            <form action={refresh}>
              <button disabled={!configured} className="light">
                Alt bayileri güncelle
              </button>
            </form>
            <form action={sync} className="rowform">
              <h2 className="w-full">İşlemleri eşitle</h2>
              <label>
                Başlangıç
                <input
                  type="date"
                  name="start"
                  required
                  defaultValue={day(-2)}
                />
              </label>
              <label>
                Bitiş
                <input type="date" name="end" required defaultValue={day(0)} />
              </label>
              <button disabled={!reportReady}>Satışları getir</button>
            </form>
          </article>
        ) : (
          <article className="box">
            <h2>Taksit oranları</h2>
            {m?.enabled ? (
              <Tariff remote={m.remote} />
            ) : (
              <p>Aktif tarife bulunmuyor.</p>
            )}
          </article>
        )}
      </div>
      <article className="box">
        <h2>Son ödeme bağlantıları</h2>
        <p>
          Bağlantının oluşturulması tahsilatın tamamlandığı anlamına gelmez.
        </p>
        {!rows.length && <p>Henüz bağlantı yok.</p>}
        {rows.map((row) => (
          <div key={row.ref} className="rowform">
            <div className="grow">
              <b>
                {money(Number(row.amount))} · {row.state}
              </b>
              <div>
                {admin && row.name + " · "}
                {row.note}
              </div>
              <div className="text-xs">
                {row.created} UTC · {row.ref}
              </div>
            </div>
            {row.state === "Beklemede" &&
              row.url &&
              safeLink(row.url) &&
              row.active &&
              row.role === "customer" &&
              ready &&
              merchant(Number(row.uid))?.enabled === 1 && (
                <>
                  <Copy url={row.url} />
                  <a
                    href={row.url}
                    className="cta"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Ödemeye git ↗
                  </a>
                </>
              )}
          </div>
        ))}
      </article>
    </>
  );
}
function Tariff({ remote }: { remote: string }) {
  const rates = JSON.parse(remote) as (string | null)[];
  return (
    <div className="grid grid-cols-3 gap-3 mt-3">
      {rates.map((v, i) => (
        <div className="rounded-xl bg-gray-50 p-3" key={i}>
          {i ? i + 1 + " taksit" : "Tek çekim"}
          <div>
            <strong>{v ? "%" + v.replace(".", ",") : "—"}</strong>
          </div>
        </div>
      ))}
    </div>
  );
}
export function Pricing({
  user,
  number,
  uid,
  query,
}: {
  user: User;
  number: string;
  uid: number;
  query: Query;
}) {
  const admin = user.role === "admin",
    m = merchant(uid);
  const prices: Price[] = JSON.parse(m?.draft || "[]");
  const remote = JSON.parse(m?.remote || "[]");
  return (
    <article className="box mb-5">
      <h2>Payinall · Alt bayi ve taksitler</h2>
      <Notice query={query} />
      {admin && (!m || !m.uuid) && (
        <form action={pricing} className="rowform">
          <input type="hidden" name="number" value={number} />
          <label>
            Aktif alt bayi
            <select name="merchant" required defaultValue={m?.id || ""}>
              <option value="">Alt bayi seçin</option>
              {merchants()
                .filter((x) => x.enabled && (m ? x.uid === uid : !x.uid))
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} · {x.id}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Alt bayi UUID (fiyat yayını için)
            <input name="uuid" placeholder="Alt bayinin UUID değeri" />
          </label>
          <label>
            <input type="checkbox" name="confirm" required /> Firma eşleşmesini
            doğruladım
          </label>
          <button name="op" value="bind">
            Eşleştir
          </button>
        </form>
      )}
      {!m ? (
        <p>
          Henüz alt bayi eşleşmedi.{" "}
          {admin && <Link href="/panel/tahsilat">Alt bayileri güncelle →</Link>}
        </p>
      ) : (
        <>
          <p>
            {m.name} · {m.enabled ? "Aktif" : "Pasif"} · TRY / T+1
          </p>
          <form action={pricing}>
            <input type="hidden" name="number" value={number} />
            <input type="hidden" name="version" value={m.version || ""} />
            <div className="overflow-auto">
              <table>
                <thead>
                  <tr>
                    <th>Vade</th>
                    <th>Payinall (%)</th>
                    <th>Ana bayi maliyeti (%)</th>
                    <th>Satış (%)</th>
                    <th>Fark (puan)</th>
                  </tr>
                </thead>
                <tbody>
                  {installments.map((i) => {
                    const p = prices[i - 1];
                    return (
                      <tr key={i}>
                        <td>{i === 1 ? "Tek çekim" : i + " taksit"}</td>
                        <td>{remote[i - 1] ?? "—"}</td>
                        <td>
                          <input
                            aria-label={i + " maliyet"}
                            name={"cost" + i}
                            inputMode="decimal"
                            required
                            defaultValue={p?.cost}
                          />
                        </td>
                        <td>
                          <input
                            aria-label={i + " satış"}
                            name={"rate" + i}
                            required
                            inputMode="decimal"
                            defaultValue={p?.rate ?? remote[i - 1] ?? ""}
                          />
                        </td>
                        <td>
                          {p
                            ? (Number(p.rate) - Number(p.cost)).toFixed(4)
                            : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p>
              Ana bayi maliyetini sözleşmenize göre girin. Fark, kaydedilen
              oranların yüzde puan farkıdır.
            </p>
            <button name="op" value="save">
              Taslağı kaydet
            </button>
          </form>
          {m.published && (
            <p>
              Son doğrulanan yayında kaldırılan özel fiyat sayısı: {m.removed}
            </p>
          )}
          {admin && m.draft && (
            <form action={pricing} className="rowform">
              <input type="hidden" name="number" value={number} />
              <input type="hidden" name="version" value={m.version || ""} />
              <label>
                <input type="checkbox" required name="confirm" /> Kaydedilen 12
                oranı kontrol ettim. Yayın özel banka ve kart fiyatlarını
                kaldırabilir.
              </label>
              <button
                disabled={!priceReady || !m.uuid || !m.enabled}
                name="op"
                value="publish"
              >
                Payinall’a yayınla
              </button>
              {(!priceReady || !m.uuid) && (
                <p>
                  Yayın için canlı ortam ve ana bayi ile alt bayi UUID bilgileri
                  gerekli.
                </p>
              )}
            </form>
          )}
        </>
      )}
    </article>
  );
}
