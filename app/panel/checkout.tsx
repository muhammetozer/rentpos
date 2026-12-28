"use client";
import { useState } from "react";
import { useFormStatus } from "react-dom";
import {
  ArrowUpRight,
  CreditCard,
  LockKeyhole,
  Link2,
  ShieldCheck,
} from "lucide-react";
import { collect } from "./pay-actions";
type Choice = {
  id: string;
  name: string;
  company: string;
  number: string;
  merchant: string;
};
function Submit({ ready }: { ready: boolean }) {
  const { pending } = useFormStatus();
  return (
    <div className="grid gap-2">
      <button disabled={!ready || pending} name="go" value="pay">
        {pending ? "Hazırlanıyor…" : "Ödeme al"}
        <ArrowUpRight size={18} />
      </button>
      <button
        className="light"
        disabled={!ready || pending}
        name="go"
        value="link"
      >
        <Link2 size={17} />
        Ödeme linki oluştur
      </button>
    </div>
  );
}
export default function Checkout({
  nonce,
  choices,
  admin,
  ready,
  mode,
  connected,
}: {
  nonce: string;
  choices: Choice[];
  admin: boolean;
  ready: boolean;
  mode: string;
  connected: boolean;
}) {
  const [uid, select] = useState(
    choices.length === 1 ? String(choices[0].id) : "",
  );
  const [amount, setAmount] = useState("");
  const current = choices.find((c) => String(c.id) === uid);
  const value = Number(amount.replace(",", "."));
  const valid = /^\d{1,9}([,.]\d{1,2})?$/.test(amount) && value > 0;
  return (
    <form className="checkout" action={collect}>
      <article className="box">
        <h2>
          <CreditCard /> Ödeme bilgileri
        </h2>
        <input type="hidden" name="nonce" value={nonce} />
        <label>
          Üye işyeri
          <select
            required
            name="uid"
            disabled={!admin}
            value={uid}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">İşyeri seçin</option>
            {choices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.company || c.name} · {c.number}
              </option>
            ))}
          </select>
        </label>
        {current?.merchant && (
          <div className="text-xs text-gray-500">{current.merchant}</div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <label>
            Ödeyenin adı
            <input
              name="first"
              maxLength={45}
              placeholder="Ad"
              autoComplete="off"
            />
          </label>
          <label>
            Soyadı
            <input
              name="last"
              maxLength={45}
              placeholder="Soyad"
              autoComplete="off"
            />
          </label>
        </div>
        <label>
          Tutar (₺)
          <input
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            name="amount"
            inputMode="decimal"
            placeholder="0,00"
            maxLength={12}
          />
        </label>
        {amount && !valid && <span role="alert">Örn. 1250,50</span>}
        <label>
          Para birimi
          <select disabled>
            <option>Türk lirası (TRY)</option>
          </select>
        </label>
        <label>
          Açıklama
          <textarea
            rows={3}
            placeholder="Sipariş veya fatura numarası"
            name="note"
            maxLength={120}
          />
        </label>
      </article>
      <article className="box">
        <h2>
          <LockKeyhole /> Kartla ödeme
        </h2>
        <div className="bankcard">
          <div className="flex justify-between">
            <b>RentPos</b>
            <span>{mode === "test" ? "TEST" : "TRY"}</span>
          </div>
          <div className="dots">•••• •••• •••• ••••</div>
          <div>{current?.company || current?.name || "Üye işyeri"}</div>
        </div>
        <div className="flex justify-between items-center">
          <b>Ödenecek tutar</b>
          <h2>
            {(valid ? value : 0).toLocaleString("tr-TR", {
              style: "currency",
              currency: "TRY",
            })}
          </h2>
        </div>
        <div className="flex items-start gap-2 my-5 text-sm text-gray-600">
          <ShieldCheck size={21} className="shrink-0" />
          Kart numarası, son kullanma tarihi ve CVV Payinall’ın güvenli ödeme
          ekranında girilir.
        </div>
        <Submit ready={ready && !!uid && valid} />
        {!ready && (
          <p>
            {connected
              ? "Aktif alt bayi eşleştirmesi gerekli."
              : "Payinall bağlantı ayarları tamamlanmadı."}
          </p>
        )}
      </article>
    </form>
  );
}
