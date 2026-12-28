"use client";
import { useState, useTransition } from "react";
import { parse } from "csv-parse/browser/esm/sync";
import Link from "next/link";
import { Download, RefreshCw, Upload } from "lucide-react";
import type { Transfer } from "@/lib/transfer";
import { loadDirectory, transfer } from "./migrate-actions";

export default function Migrate({
  initial,
  existing,
  configured,
  linked,
  mail,
}: {
  initial: Transfer[];
  existing: string[];
  configured: boolean;
  linked: number;
  mail: boolean;
}) {
  const [rows, setRows] = useState(initial),
    [message, say] = useState(""),
    [selected, choose] = useState<string[]>([]),
    [ok, confirm] = useState(false),
    [pending, start] = useTransition(),
    [filter, search] = useState("");
  const used = new Set(existing);
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.email, (counts.get(r.email) || 0) + 1);
  function problem(r: Transfer) {
    if (!r.name.trim() || !r.email) return "Eksik bilgi";
    if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(r.email))
      return "E-posta hatalı";
    if (used.has(r.email)) return "Hesap mevcut";
    if (counts.get(r.email)! > 1) return "Tekrarlı e-posta";
    if (
      r.phone &&
      !/^(?:\+90|0)?[1-9]\d{9}$/.test(r.phone.replace(/[ ()-]/g, ""))
    )
      return "Telefon hatalı";
    return "";
  }
  const shown = rows.filter((r) =>
    [r.id, r.company, r.name, r.email]
      .join(" ")
      .toLocaleLowerCase("tr")
      .includes(filter.toLocaleLowerCase("tr")),
  );
  const checked = shown.filter((r) => !problem(r) && selected.includes(r.id));
  function clear() {
    choose([]);
    confirm(false);
  }
  async function csv(file: File) {
    try {
      if (file.size > 1000000) throw Error();
      const text = await file.text();
      const values = parse(text, {
        bom: true,
        trim: true,
        skip_empty_lines: true,
        delimiter: text.split(/\r?\n/)[0].includes(";") ? ";" : ",",
      }) as string[][];
      if (
        values.shift()?.join(",") !== "merchantId,name,email,phone" ||
        !values.length
      )
        throw Error();
      const data = new Map<string, string[]>();
      for (const line of values) {
        if (!line[0] || data.has(line[0])) throw Error();
        data.set(line[0], line);
      }
      let matched = 0;
      const next = rows.map((r) => {
        const v = data.get(r.id);
        if (!v) return r;
        matched++;
        return { ...r, name: v[1], email: v[2].toLowerCase(), phone: v[3] };
      });
      setRows(next);
      clear();
      say(
        matched +
          " bayi eşleşti. " +
          (values.length - matched) +
          " satır aktif ve bağlantısız bayi listesinde bulunamadı. Henüz hesap açılmadı.",
      );
    } catch {
      say(
        "CSV okunamadı. Şablon başlıklarını ve benzersiz bayi kimliklerini kontrol edin. Dosya en fazla 1 MB olabilir.",
      );
    }
  }
  return (
    <>
      <article className="box mb-5">
        <small>PAYINALL · {linked} BAĞLI HESAP</small>
        <h2>Mevcut alt bayileri RentPos’a taşı</h2>
        <p>
          Önce aktif bayileri getirin. Eksik iletişim bilgilerini doldurun veya
          bayi kimliğiyle CSV yükleyin. Yalnızca seçtiğiniz satırlar için yeni
          hesap açılır.
        </p>
        <div className="flex gap-3 flex-wrap items-center">
          <button
            disabled={pending || !configured}
            onClick={() =>
              start(async () => {
                const result = await loadDirectory();
                setRows(result.rows);
                say(result.message);
                clear();
                search("");
              })
            }
          >
            <RefreshCw size={16} />
            Bayileri getir
          </button>
          <a download href="/rentpos-aktarim.csv">
            <Download size={16} />
            CSV şablonu
          </a>
          <label className="inline-flex gap-2 items-center cursor-pointer">
            <Upload size={16} />
            CSV yükle
            <input
              hidden
              style={{ display: "none" }}
              type="file"
              accept=".csv"
              disabled={pending}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void csv(file);
                e.target.value = "";
              }}
            />
          </label>
        </div>
        {!configured && (
          <p>
            Payinall API bağlantısı yapılandırılmadı. Aktarım için doğrulanmış
            bayi listesi gerekir.
          </p>
        )}
        {!mail && (
          <p>
            SMTP ayarları eksik. Müşteriler ilk şifrelerini henüz e-posta ile
            oluşturamaz.
          </p>
        )}
      </article>
      <article className="box">
        <h2>Aktarım önizlemesi · {rows.length}</h2>
        <p>
          Mevcut RentPos hesabını bağlamak için{" "}
          <Link href="/panel/musteriler">müşteri detayını</Link> açın. Aynı
          e-postayla ikinci hesap oluşturulmaz.
        </p>
        {message && <p role="status">{message}</p>}
        {rows.length > 0 && (
          <fieldset disabled={pending}>
            <input
              aria-label="Bayi ara"
              placeholder="Firma, kimlik veya e-posta ara"
              value={filter}
              onChange={(e) => {
                search(e.target.value);
                clear();
              }}
            />
            <div className="flex gap-4 my-4">
              <button
                className="light"
                onClick={() => {
                  choose(
                    shown
                      .filter((r) => !problem(r))
                      .slice(0, 50)
                      .map((r) => r.id),
                  );
                  confirm(false);
                }}
              >
                Hazır olanları seç (en fazla 50)
              </button>
              <button className="light" onClick={clear}>
                Temizle
              </button>
            </div>
            {shown.map((r) => (
              <div key={r.id} className="rowform">
                <label className="grow">
                  <input
                    type="checkbox"
                    disabled={!!problem(r)}
                    checked={checked.includes(r)}
                    onChange={(e) => {
                      choose(
                        e.target.checked
                          ? [...selected, r.id]
                          : selected.filter((x) => x !== r.id),
                      );
                      confirm(false);
                    }}
                  />{" "}
                  {r.company}
                  <div className="text-xs text-gray-500">{r.id}</div>
                </label>
                {(["name", "email", "phone"] as const).map((k, i) => (
                  <label key={k}>
                    {["Yetkili", "E-posta", "Telefon"][i]}
                    <input
                      value={r[k]}
                      maxLength={[100, 254, 25][i]}
                      onChange={(e) => {
                        const value = e.target.value;
                        setRows(
                          rows.map((x) =>
                            x === r
                              ? {
                                  ...x,
                                  [k]:
                                    k === "email"
                                      ? value.toLowerCase().trim()
                                      : value,
                                }
                              : x,
                          ),
                        );
                        confirm(false);
                      }}
                    />
                  </label>
                ))}
                <span className="pill">{problem(r) || "Hazır"}</span>
              </div>
            ))}
            <label>
              <input
                type="checkbox"
                checked={ok}
                onChange={(e) => confirm(e.target.checked)}
              />{" "}
              Seçilen firmaların bayi kimliklerini ve e-posta sahipliğini
              doğruladım. Bu hesaplar ilgili firmanın işlem geçmişini görebilir.
            </label>
            <button
              className="mt-4"
              disabled={!ok || !checked.length || checked.length > 50}
              onClick={() =>
                start(async () => {
                  const success = await transfer(checked, ok);
                  if (success)
                    setRows(rows.filter((x) => !checked.includes(x)));
                  clear();
                  say(
                    success
                      ? checked.length +
                          " hesap açıldı. İlk giriş için müşteriler Şifremi unuttum bağlantısını kullanabilir. Satış geçmişini Tahsilat sayfasından eşitleyin."
                      : "Aktarım yapılmadı. Listeyi yenileyip kayıtları kontrol edin.",
                  );
                })
              }
            >
              {checked.length} müşteriyi aktar
            </button>
          </fieldset>
        )}
        {pending && <p>İşleniyor…</p>}
      </article>
    </>
  );
}
