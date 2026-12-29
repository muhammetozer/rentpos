import { input, password, select, confirm } from "@inquirer/prompts";
import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { parseEnv } from "node:util";
import { randomUUID } from "node:crypto";

const file = ".env.local";
const original = () => (existsSync(file) ? readFileSync(file, "utf8") : "");
const before = original();
const old = parseEnv(before);
const updates: Record<string, string> = {};
const valid = (v: string) =>
  (!!v.trim() && !/[\r\n"\\]/.test(v)) ||
  "Boş veya desteklenmeyen değer. Özel karakterli anahtarlar için .env.local dosyasını elle düzenleyin.";
async function key(k: string, label: string, hidden = false) {
  const message = label + (hidden && old[k] ? " (korumak için Enter)" : "");
  const value = hidden
    ? await password({
        message,
        mask: true,
        validate: (v) => valid(v || old[k] || ""),
      })
    : await input({ message, default: old[k] || undefined, validate: valid });
  updates[k] = (value || old[k] || "").trim();
}
async function main() {
  console.log(
    "RentPos • Payinall bağlantısı\nBu komut yalnızca bayi listesini sorgular. Ödeme başlatmaz.",
  );
  updates.PAYINALL_MODE = await select({
    message: "Payinall ortamı",
    choices: [
      { name: "Test", value: "test" },
      { name: "Canlı", value: "live" },
    ],
  });
  if (
    old.PAYINALL_MODE &&
    old.PAYINALL_MODE !== "off" &&
    old.PAYINALL_MODE !== updates.PAYINALL_MODE
  ) {
    console.log(
      "Ortam değişikliği için önce ayrı veritabanı ve .env.local ayarları hazırlayın.",
    );
    process.exitCode = 1;
    return;
  }
  const supplied = process.argv
    .find((x) => x.startsWith("--merchant-id="))
    ?.slice("--merchant-id=".length);
  if (supplied) {
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(supplied)) throw Error();
    if (old.PAYINALL_MAIN_ID && old.PAYINALL_MAIN_ID !== supplied) {
      console.error(
        "Kayıtlı ana bayi farklı. Bu hesap için ayrı bir .env.local ve veritabanı kullanın.",
      );
      process.exitCode = 1;
      return;
    }
    updates.PAYINALL_MAIN_ID = supplied;
    console.log("Ana bayi ••••" + supplied.slice(-4));
  } else await key("PAYINALL_MAIN_ID", "Ana bayi Merchant ID");
  if (old.PAYINALL_MAIN_ID && old.PAYINALL_MAIN_ID !== updates.PAYINALL_MAIN_ID)
    throw Error();

  await key("PAYINALL_SECRET", "Ana bayi Secret Key", true);
  if (
    await confirm({
      message: "İşlem raporu için entegratör bilgileriniz ayrı mı?",
      default: !!old.PAYINALL_INTEGRATOR_ID,
    })
  ) {
    await key("PAYINALL_INTEGRATOR_ID", "Entegratör Merchant ID");
    await key("PAYINALL_INTEGRATOR_SECRET", "Entegratör Secret Key", true);
  } else {
    updates.PAYINALL_INTEGRATOR_ID = "";
    updates.PAYINALL_INTEGRATOR_SECRET = "";
  }
  if (
    await confirm({
      message:
        "Payinall’ın teyit ettiği ödeme linki ve rapor alanlarını da girecek misiniz?",
      default: false,
    })
  ) {
    await key(
      "APP_URL",
      "RentPos HTTPS adresi (örn. https://panel.example.org)",
    );
    await key("PAYINALL_LINK_SUB_FIELD", "Link isteğindeki alt bayi alan adı");
    await key("PAYINALL_LINK_AMOUNT_FIELD", "Link isteğindeki tutar alan adı");
    for (const [k, message] of [
      ["PAYINALL_LINK_UNIT", "Link tutar birimi"],
      ["PAYINALL_REPORT_UNIT", "Rapor tutar birimi"],
    ]) {
      updates[k] = await select({ message, choices: ["TRY", "kurus"] });
    }
    for (const [k, message] of [
      ["PAYINALL_LINK_REF_FIELD", "İstekteki sipariş referansı alanı"],
      ["PAYINALL_REPORT_LINK_FIELD", "Rapordaki link kimliği alanı"],
    ]) {
      updates[k] = (
        await input({
          message: message + " (yoksa boş bırakın)",
          default: old[k] || undefined,
        })
      ).trim();
    }
    await key(
      "PAYINALL_CHECKOUT_HOST",
      "Payinall ödeme sayfası alan adı (https:// olmadan)",
    );
    if (
      !/^[a-z0-9.-]+$/i.test(updates.PAYINALL_CHECKOUT_HOST) ||
      [
        updates.PAYINALL_LINK_REF_FIELD,
        updates.PAYINALL_REPORT_LINK_FIELD,
      ].some((v) => v && !/^[A-Za-z][A-Za-z0-9_]*$/.test(v))
    )
      throw Error();
  }
  if (!updates.APP_URL && !old.PAYINALL_REPORT_UNIT) {
    updates.PAYINALL_REPORT_UNIT = await select({
      message: "Payinall satış raporundaki tutar birimi",
      choices: [
        { name: "Henüz doğrulanmadı (raporlar kapalı)", value: "" },
        { name: "Türk lirası", value: "TRY" },
        { name: "Kuruş", value: "kurus" },
      ],
    });
  }
  Object.assign(process.env, old, updates);
  const api = await import("../lib/payinall");
  if (updates.APP_URL && !api.linkReady) {
    console.error(
      "Ödeme alanları eksik veya geçersiz. HTTPS adresini ve en az bir referans alanını kontrol edin.",
    );
    process.exitCode = 1;
    return;
  }
  console.log("Yalnızca ana bayi listeleme erişimi kontrol ediliyor.");
  const result = await api.checkDirectory();
  console.log(result.message);
  if (!result.ok) {
    console.error("Ayarlar kaydedilmedi.");
    process.exitCode = 1;
    return;
  }
  if (
    !(await confirm({
      message: "Doğrulanan bağlantıyı .env.local dosyasına kaydet?",
      default: true,
    }))
  )
    return;
  let content = before;
  for (const [name, value] of Object.entries(updates)) {
    const line = name + '="' + value.replaceAll("$", "\\$") + '"';
    const pattern = new RegExp(
      "^[ \\t]*(?:export[ \\t]+)?" + name + "[ \\t]*=.*$",
      "gm",
    );
    if (pattern.test(content)) content = content.replace(pattern, () => line);
    else content += (content.endsWith("\n") ? "" : "\n") + line + "\n";
  }
  if (original() !== before) throw Error();
  const tmp = file + "." + randomUUID();
  writeFileSync(tmp, content, { mode: 0o600, flag: "wx" });
  renameSync(tmp, file);
  console.log(
    "Ayarlar kaydedildi. Sunucuyu yeniden başlatın. " +
      (api.linkReady
        ? "Ödeme alanları tanımlı."
        : "Tahsilat için ödeme alanları eksik."),
  );
}
main().catch(() => {
  console.error("Kurulum tamamlanmadı. .env.local değiştirilmedi.");
  process.exitCode = 1;
});
