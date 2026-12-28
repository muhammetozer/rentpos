"use server";
import { requireUser } from "@/lib/db";
import { directory, providerContacts, merchants } from "@/lib/payinall";
import { importCustomers, type Transfer } from "@/lib/transfer";
import { revalidatePath } from "next/cache";

export async function loadDirectory() {
  await requireUser(["admin"]);
  try {
    await directory();
  } catch {
    return {
      rows: [],
      message:
        "Payinall bayi listesi doğrulanamadı. Bağlantı ve yetkileri kontrol edin.",
    };
  }
  const contacts = await providerContacts().catch(() => null);
  const rows = merchants()
    .filter((m) => m.enabled && !m.uid)
    .map((m) => ({
      id: m.id,
      company: m.name,
      ...(contacts?.get(m.id) || { email: "", name: "", phone: "" }),
    }));
  revalidatePath("/panel/aktarim");
  return {
    rows,
    message: !rows.length
      ? "Aktarılacak yeni aktif bayi yok."
      : rows.some((r) => !r.email)
        ? "Ortak kimlik bulunmayan satırların iletişim bilgilerini elle veya CSV ile tamamlayın."
        : "İletişim bilgilerini aktarmadan önce doğrulayın.",
  };
}
export async function transfer(rows: Transfer[], confirmed: boolean) {
  const user = await requireUser(["admin"]);
  if (confirmed !== true) return false;
  try {
    importCustomers(rows, user.id);
  } catch {
    return false;
  }
  revalidatePath("/panel", "layout");
  return true;
}
