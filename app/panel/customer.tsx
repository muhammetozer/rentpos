import { Pricing } from "./pay";
import { notFound } from "next/navigation";
import Link from "next/link";
import { db, can, type User } from "@/lib/db";
import { rate } from "../actions";
import { Documents } from "./operations";
export default function Customer({
  user,
  query,
}: {
  user: User;
  query: Record<string, string | undefined>;
}) {
  if (!can(user, "clients")) notFound();
  const c = db()
    .prepare("SELECT * FROM customers WHERE number=?")
    .get(String(query.no)) as Record<string, string> | undefined;
  if (!c) notFound();
  const billing = can(user, "commission");
  const bps = billing
    ? db().prepare("SELECT bps FROM rates WHERE uid=?").get(c.id)?.bps
    : undefined;
  const totals =
    user.role === "admin"
      ? db()
          .prepare(
            "SELECT COUNT(*) n,coalesce(sum(amount),0) paid FROM transactions WHERE uid=? AND status='Başarılı'",
          )
          .get(c.id)
      : null;
  return (
    <>
      <Link className="mb-4" href="/panel/musteriler">
        ← Müşterilere dön
      </Link>
      <div className="grid md:grid-cols-2 gap-5 mb-5">
        <article className="box accent">
          <small style={{ color: "white" }}>
            {c.number} · {c.active ? "Aktif" : "Pasif"}
          </small>
          <h1>{c.company || c.name}</h1>
          {c.company && <div>{c.name}</div>}
          <div>{c.email}</div>
          <div>{c.phone}</div>
        </article>
        <article className="box">
          <h2>Hesap bilgileri</h2>
          <p>
            {c.role === "reader" ? "Salt okunur müşteri" : "Müşteri"} ·{" "}
            {c.aid ? "Başvuru #" + c.aid : "Manuel kayıt"}
          </p>
          {totals && (
            <>
              <strong>
                {Number(totals.n)} başarılı işlem ·{" "}
                {(Number(totals.paid) / 100).toLocaleString("tr-TR", {
                  style: "currency",
                  currency: "TRY",
                })}
              </strong>
              <div>
                <Link
                  className="mt-4"
                  href={"/panel/kullanicilar#user-" + c.id}
                >
                  Hesap ve yetkiler →
                </Link>
              </div>
            </>
          )}
        </article>
      </div>
      {billing && (
        <Pricing
          user={user}
          number={c.number}
          uid={Number(c.id)}
          query={query}
        />
      )}
      {billing && (
        <article className="box mb-5">
          <h2>
            Yerel komisyon notu ·{" "}
            {bps === undefined
              ? "Tanımlanmadı"
              : "%" + (Number(bps) / 100).toFixed(2).replace(".", ",")}
          </h2>
          <p>
            Bu oran müşteri kaydında saklanır. Ödemelere otomatik uygulanmaz.
          </p>
          {query.error && (
            <p role="alert">
              0 ile 100 arasında, en fazla iki ondalık basamaklı bir oran girin.
            </p>
          )}
          {query.ok && <p role="status">Komisyon güncellendi.</p>}
          <form action={rate} className="rowform">
            <input type="hidden" name="number" value={c.number} />
            <label>
              Komisyon (%)
              <input
                required
                name="rate"
                inputMode="decimal"
                placeholder="Örn. 2,75"
                defaultValue={bps === undefined ? "" : Number(bps) / 100}
              />
            </label>
            <button>Oranı kaydet</button>
            {bps !== undefined && (
              <button
                formNoValidate
                name="operation"
                value="clear"
                className="light"
              >
                Oranı kaldır
              </button>
            )}
          </form>
        </article>
      )}
      {can(user, "files") && (
        <article className="box">
          <h2>Evraklar</h2>
          <Documents user={user} uid={c.id} />
        </article>
      )}
    </>
  );
}
