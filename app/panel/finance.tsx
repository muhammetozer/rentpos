import { FinanceExport } from "./export";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { db } from "@/lib/db";
import { sales, summarize } from "@/lib/finance";
import { turkeyDay, reversalReady, mode } from "@/lib/payinall";
import { financeAction } from "./finance-actions";

const money = (v: number) =>
  (v / 100).toLocaleString("tr-TR", { style: "currency", currency: "TRY" });
const input = (v: number | null) => (v === null ? "" : (v / 100).toFixed(2));
const messages: Record<string, string> = {
  saved: "Mutabakat kaydedildi.",
  done: "Payinall iptali doğruladı.",
  pending: "Talep onay bekliyor. Payinall sonucunu kontrol edin.",
  unknown:
    "Sonuç doğrulanamadı. Tekrar göndermeyin. Payinall kayıtlarını kontrol edin.",
  error:
    "İşlem kaydedilemedi. Tutarı, tarihi ve son talep durumunu kontrol edin.",
};
export default function Finance({
  query,
}: {
  query: Record<string, string | undefined>;
}) {
  const today = turkeyDay(),
    start = query.start || today.slice(0, 8) + "01",
    end = query.end || today;
  const uid = Number(query.uid || 0);
  const valid =
    [start, end].every(
      (d) =>
        /^\d{4}-\d\d-\d\d$/.test(d) &&
        Number.isFinite(Date.parse(d)) &&
        new Date(d).toISOString().startsWith(d),
    ) &&
    start <= end &&
    Number.isSafeInteger(uid) &&
    uid >= 0;
  const clients = db()
    .prepare(
      "SELECT DISTINCT u.id,u.name FROM users u JOIN transactions t ON u.id=t.uid ORDER BY u.name",
    )
    .all();
  const rows = valid ? sales(start, end, uid) : [],
    s = summarize(rows);
  const pages = Math.max(1, Math.ceil(rows.length / 25)),
    page = Math.min(pages, Math.max(1, Math.floor(Number(query.page) || 1)));
  const path = (p: number) =>
    "/panel/finans?" +
    new URLSearchParams({ start, end, uid: String(uid), page: String(p) });
  const stats = [
    ["Brüt satış", s.gross],
    ["İptal ve iade", s.returned],
    ["Net tahsilat", s.net],
    ["Sonuç bekleyen", s.pending],
  ] as const;
  const summary = [
    ["Müşteri komisyonu", s.fee],
    ["Payinall maliyeti", s.cost],
    ["Diğer giderler", s.expense],
    ["Müşteri hakedişi", s.payout],
  ] as const;
  return (
    <div className="grid min-w-0 gap-5">
      <form
        className="box flex flex-wrap items-end gap-3"
        action="/panel/finans"
      >
        <label>
          Satış başlangıcı
          <input required type="date" name="start" defaultValue={start} />
        </label>
        <label>
          Bitiş
          <input required type="date" name="end" defaultValue={end} />
        </label>
        <label className="flex-1 min-w-48">
          Müşteri
          <select name="uid" defaultValue={uid}>
            <option value="0">Tüm müşteriler</option>
            {clients.map((c) => (
              <option key={String(c.id)} value={String(c.id)}>
                {String(c.name)} · RP-{100000 + Number(c.id)}
              </option>
            ))}
          </select>
        </label>
        <button>Raporu getir</button>
      </form>
      {!valid && (
        <p role="alert">Geçerli bir tarih aralığı ve müşteri seçin.</p>
      )}
      {query.result && Object.hasOwn(messages, query.result) && (
        <p
          role={
            ["unknown", "error"].includes(query.result) ? "alert" : "status"
          }
        >
          {messages[query.result]}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(([label, v]) => (
          <article
            className={"box " + (label === "Net tahsilat" ? "accent" : "")}
            key={label}
          >
            {label}
            <div className="text-xl font-bold mt-2">{money(v)}</div>
          </article>
        ))}
      </div>
      <section className="box grid gap-5 lg:grid-cols-2">
        <div>
          <h2>RentPos net kârı</h2>
          <div className="text-3xl font-bold my-3">
            {s.verified ? money(s.profit) : "—"}
          </div>
          <p>
            {rows.length} satışın {s.verified} tanesi için tutarlar doğrulandı.
            Kâr yalnızca bu satışlardaki komisyonlardan Payinall maliyeti ve
            girilen giderler düşülerek hesaplanır.
          </p>
          <progress
            aria-label="Mutabakat oranı"
            className="w-full accent-rose-900"
            value={s.verified}
            max={rows.length || 1}
          />
        </div>
        <div>
          {summary.map(([label, v]) => (
            <div
              key={label}
              className="flex justify-between gap-3 border-b border-gray-100 py-2"
            >
              <span>{label}</span>
              <strong>{s.verified ? money(v) : "—"}</strong>
            </div>
          ))}
        </div>
        <div className="lg:col-span-2 text-sm rounded-xl bg-slate-50 p-4">
          Mutabakat dışı {rows.length - s.verified - s.missing} satışın tahmini
          komisyon farkı <strong>{money(s.estimate)}</strong>. {s.missing}{" "}
          satışta tutar bilgisi eksik. Bekleyen iadeler net tahsilattan
          düşülmez.
        </div>
      </section>
      <section className="box min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2>Satış bazında mutabakat</h2>
          {!!rows.length && (
            <FinanceExport
              lines={[
                [
                  "Gün",
                  "Müşteri no",
                  "Ad",
                  "İşlem",
                  "Satış (TL)",
                  "İptal / iade (TL)",
                  "Bekleyen (TL)",
                  "Komisyon (TL)",
                  "Maliyet (TL)",
                  "Gider (TL)",
                  "Net kâr (TL)",
                  "Kaynak",
                ],
                ...rows.map((r) => [
                  r.day,
                  "RP-" + (100000 + r.uid),
                  r.name,
                  r.reference,
                  ...[
                    r.amount,
                    r.returned,
                    r.requested,
                    r.fee,
                    r.cost,
                    r.verified ? r.expense : null,
                    r.verified
                      ? Number(r.fee) - Number(r.cost) - r.expense
                      : null,
                  ].map((v) => input(v).replace(".", ",")),
                  r.verified
                    ? "Doğrulandı"
                    : r.fee === null
                      ? "Eksik"
                      : "Tahmin",
                ]),
              ]}
            />
          )}
        </div>
        <p>
          Türkiye saatine göre satış dönemini gösterir. İptal ve iadeler satışın
          dönemine yansır. Payinall panelinden yapılan düzeltmeler otomatik
          aktarılmaz.
        </p>
        {!reversalReady && <p>İptal ve iade gönderimi kapalı.</p>}
        {!rows.length && (
          <p>
            Bu dönemde başarılı satış bulunamadı.{" "}
            <Link href="/panel/tahsilat">Satışları eşitle</Link>
          </p>
        )}
        {rows.slice((page - 1) * 25, page * 25).map((r) => {
          const remaining = r.amount - r.returned,
            cancel = r.day === today;
          const hidden = Object.entries({
            start,
            end,
            uid,
            page,
            ref: r.reference,
            returned: r.returned,
          }).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ));
          return (
            <details
              key={r.reference}
              className="border-t border-gray-200 py-4"
            >
              <summary className="cursor-pointer">
                <span className="font-semibold">
                  {r.name} · {money(remaining)}
                </span>{" "}
                <span className="pill">
                  {r.request
                    ? "Kontrol bekliyor"
                    : r.verified
                      ? "Doğrulandı"
                      : r.fee === null
                        ? "Tutar eksik"
                        : "Tahmini"}
                </span>
                <div className="mt-2 text-sm text-slate-600">
                  {r.day} · {r.reference} ·{" "}
                  {r.installment
                    ? r.installment === 1
                      ? "Tek çekim"
                      : r.installment + " taksit"
                    : "Taksit bilinmiyor"}{" "}
                  ·{" "}
                  {r.fee !== null && r.cost !== null
                    ? (r.verified ? "Kâr " : "Tahmini fark ") +
                      money(r.fee - r.cost - r.expense)
                    : "Mutabakat gerekli"}
                </div>
              </summary>
              <p>
                Satış {money(r.amount)} · İptal ve iade {money(r.returned)} ·
                Kalan {money(remaining)}
              </p>
              {r.request ? (
                <form action={financeAction} className="grid gap-3">
                  {hidden}
                  <strong>
                    {r.state === "pending"
                      ? "Onay bekliyor"
                      : "Sonucu kontrol edin"}{" "}
                    · {money(Number(r.requested))} · {r.provider || r.request}
                  </strong>
                  <input type="hidden" name="id" value={r.request} />
                  <label>
                    Payinall sonucu
                    <select required name="state" defaultValue="">
                      <option disabled value="">
                        Sonucu seçin
                      </option>
                      <option value="done">Tamamlandı</option>
                      <option value="rejected">Kesin olarak reddedildi</option>
                    </select>
                  </label>
                  <label>
                    <input type="checkbox" required name="confirm" /> Sonucu ve
                    tutarı Payinall kayıtlarından doğruladım.
                  </label>
                  <button name="op" value="resolve">
                    Yerel kaydı güncelle
                  </button>
                </form>
              ) : (
                <>
                  <form
                    action={financeAction}
                    className="grid gap-3 sm:grid-cols-3 bg-slate-50 p-4 rounded-xl"
                  >
                    {hidden}
                    <strong className="sm:col-span-3">
                      İadeler sonrası kesin tutarlar (TL)
                    </strong>
                    {(
                      [
                        ["fee", "Komisyon", r.fee],
                        ["cost", "Payinall maliyeti", r.cost],
                        ["expense", "Diğer giderler", r.expense],
                      ] as const
                    ).map(([key, label, v]) => (
                      <label key={key}>
                        {label}
                        <input
                          required
                          inputMode="decimal"
                          name={key}
                          defaultValue={input(v)}
                        />
                      </label>
                    ))}
                    <label className="sm:col-span-2">
                      <input type="checkbox" required name="confirm" />{" "}
                      Tutarları hesap özetiyle karşılaştırdım.
                    </label>
                    <button name="op" value="settle">
                      Doğrula
                    </button>
                  </form>
                  {reversalReady &&
                    remaining > 0 &&
                    r.merchant &&
                    r.day <= today && (
                      <details className="mt-4">
                        <summary className="cursor-pointer font-bold text-rose-900">
                          {cancel ? "Satışı iptal et" : "İade talebi oluştur"} ·{" "}
                          {mode === "live" ? "Canlı" : "Test"}
                        </summary>
                        <form
                          className="grid gap-3 mt-3"
                          action={financeAction}
                        >
                          {hidden}
                          <input type="hidden" name="id" value={randomUUID()} />
                          <label>
                            Tutar (TL)
                            <input
                              name="amount"
                              inputMode="decimal"
                              defaultValue={input(remaining)}
                              required
                              readOnly={cancel}
                            />
                          </label>
                          <label>
                            Gerekçe
                            <input
                              required
                              minLength={5}
                              maxLength={200}
                              name="reason"
                            />
                          </label>
                          <label>
                            <input type="checkbox" required name="confirm" />{" "}
                            İşlem numarası ve kalan tutarı Payinall üzerinden
                            kontrol ettim.{" "}
                            {cancel ? "Tam iptali" : "İade talebini"}{" "}
                            onaylıyorum.
                          </label>
                          <button name="op" value={cancel ? "void" : "refund"}>
                            Payinall’a gönder
                          </button>
                        </form>
                      </details>
                    )}
                </>
              )}
            </details>
          );
        })}
        {pages > 1 && (
          <div className="flex justify-between">
            {page > 1 && <Link href={path(page - 1)}>Önceki</Link>} {page} /{" "}
            {pages} {page < pages && <Link href={path(page + 1)}>Sonraki</Link>}
          </div>
        )}
      </section>
    </div>
  );
}
