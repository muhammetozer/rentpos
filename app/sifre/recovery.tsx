"use client";
import { use, useActionState, useSyncExternalStore } from "react";
import Link from "next/link";
import { requestReset, resetPassword } from "./actions";
import type { Props } from "../portal";
function subscribe(notify: () => void) {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
}
export default function Recovery({ searchParams }: Props) {
  const query = use(searchParams);
  const token = useSyncExternalStore(
    subscribe,
    () => location.hash.slice(1),
    () => "",
  );
  const [state, action, pending] = useActionState(
    async (_: unknown, data: FormData) => resetPassword(data),
    { error: "" },
  );
  if (query.done)
    return (
      <>
        <h1>Şifre güncellendi</h1>
        <p>Tüm oturumlar kapatıldı.</p>
        <Link href="/giris">Yeni şifrenizle giriş yapın →</Link>
      </>
    );
  if (token)
    return (
      <>
        <h1>Yeni şifre belirleyin</h1>
        <p>En az 12 karakter kullanın. Mevcut oturumlarınız kapatılacak.</p>
        <form className="grid gap-4" action={action}>
          <input type="hidden" name="token" value={token} />
          <label>
            Yeni şifre
            <input
              type="password"
              name="password"
              required
              minLength={12}
              maxLength={256}
              autoComplete="new-password"
            />
          </label>
          <label>
            Yeni şifre tekrar
            <input
              type="password"
              name="confirm"
              required
              minLength={12}
              maxLength={256}
              autoComplete="new-password"
            />
          </label>
          {state.error && <p role="alert">{state.error}</p>}
          <button disabled={pending}>Şifreyi kaydet</button>
        </form>
        <a href="/sifre" className="mt-5">
          Yeni bağlantı iste
        </a>
      </>
    );
  return (
    <>
      <h1>Şifremi unuttum</h1>
      {query.sent ? (
        <p role="status">
          Bu e-posta aktif bir hesaba bağlıysa sıfırlama bağlantısı
          gönderilecektir. Bağlantı 30 dakika geçerlidir. Tekrar istemeden önce
          bir dakika bekleyin.
        </p>
      ) : query.offline ? (
        <p role="alert">
          E-posta hizmeti henüz yapılandırılmadı. Yöneticiyle iletişime geçin.
        </p>
      ) : (
        <p>
          {query.expired && "Bağlantı geçersiz. "}Hesabınıza kayıtlı e-posta
          adresine tek kullanımlık bir bağlantı göndereceğiz.
        </p>
      )}
      <form action={requestReset} className="grid gap-4">
        <label>
          E-posta
          <input
            type="email"
            name="email"
            autoComplete="email"
            required
            maxLength={254}
          />
        </label>
        <button>Bağlantı gönder</button>
      </form>
    </>
  );
}
