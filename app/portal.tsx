import Link from "next/link";
import Image from "next/image";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  UserRound,
  CheckCircle2,
} from "lucide-react";
import { Suspense } from "react";
import { apply, login } from "./actions";
import "./portal.css";
export type Props = {
  searchParams: Promise<Record<string, string | undefined>>;
};
export function Brand() {
  return (
    <Link href="/">
      <Image alt="RentPos" src="/loog.png" width={108} height={64} priority />
    </Link>
  );
}
export function Portal(props: Props & { signin?: boolean }) {
  return (
    <div className="portal">
      <header>
        <div className="shell">
          <Brand />
          <Link href="/">
            <ArrowLeft size={16} /> Ana sayfaya dön
          </Link>
        </div>
      </header>
      <Suspense fallback={<main>Yükleniyor…</main>}>
        <Content {...props} />
      </Suspense>
    </div>
  );
}
async function Content({ searchParams, signin }: Props & { signin?: boolean }) {
  const { kind, ok, error, changed, fileError } = await searchParams;
  const business = kind === "kurumsal";
  if (!signin && fileError)
    return (
      <main className="compact box">
        <p role="alert">En fazla 5 MB PDF, JPEG veya PNG yükleyin.</p>
        <Link href="/basvuru">Başvuruya dön</Link>
      </main>
    );
  if (!signin && ok)
    return (
      <main className="compact box text-center">
        <CheckCircle2 className="mx-auto text-emerald-700 mb-4" size={44} />
        <h1>Başvurunuz alındı</h1>
        <p>Ekibimiz başvurunuzu inceleyip sizinle iletişime geçecek.</p>
        <Link href="/">Ana sayfaya dön</Link>
      </main>
    );
  if (!signin && !business && kind !== "bireysel")
    return (
      <main className="choice">
        <div className="text-center">
          <small>RENTPOS BAŞVURU MERKEZİ</small>
          <h1>Başvuru türünüzü seçin</h1>
          <p>Size uygun seçenekle devam edin.</p>
        </div>
        <div className="grid md:grid-cols-2 gap-6 my-9">
          {[UserRound, Building2].map((Icon, i) => (
            <Link
              key={i}
              className="box option"
              href={"/basvuru?kind=" + (i ? "kurumsal" : "bireysel")}
            >
              <Icon size={56} />
              <h2>{i ? "Kurumsal" : "Bireysel"}</h2>
              <p>
                {i
                  ? "Şirketiniz adına başvurun. İşletme ve yetkili bilgilerinizi paylaşın."
                  : "Kendi adınıza başvurun. İletişim bilgilerinizi paylaşarak ilk adımı atın."}
              </p>
              <span>
                Başvuru yap <ArrowRight size={18} />
              </span>
            </Link>
          ))}
        </div>
        {error && (
          <p role="alert">
            Bilgileri kontrol edip tekrar deneyin. Telefon numarası alan koduyla
            birlikte 10 haneli olmalı.
          </p>
        )}
        <div className="text-center">
          Hesabınız var mı? <Link href="/giris">Giriş yapın</Link>
        </div>
      </main>
    );
  return (
    <main className="compact box">
      <small>RENTPOS</small>
      <h1>
        {signin
          ? "Panel girişi"
          : business
            ? "Kurumsal başvuru"
            : "Bireysel başvuru"}
      </h1>
      <p>
        {signin
          ? "Hesabınıza kayıtlı e-posta adresiyle giriş yapın."
          : "Başvurunuzu değerlendirmek ve size ulaşmak için bu bilgileri kullanacağız."}
      </p>
      {signin && changed === "1" && (
        <p role="status">
          Şifreniz değiştirildi. Tüm oturumlar kapatıldı. Yeni şifrenizle giriş
          yapın.
        </p>
      )}
      {error && (
        <p role="alert">
          Giriş yapılamadı. Bilgilerinizi kontrol edin veya 10 dakika sonra
          tekrar deneyin.
        </p>
      )}
      <form action={signin ? login : apply} className="grid gap-4">
        {!signin && (
          <>
            <input type="hidden" name="kind" value={kind} />
            {business && (
              <label>
                Şirket unvanı
                <input name="company" required maxLength={150} />
              </label>
            )}
            <label>
              {business ? "Yetkili adı soyadı" : "Ad soyad"}
              <input required name="name" minLength={3} maxLength={100} />
            </label>
            <label>
              Başvuru eki (isteğe bağlı, en fazla 5 MB)
              <input type="file" name="file" accept=".pdf,.jpg,.jpeg,.png" />
            </label>
            <label>
              Telefon
              <input
                name="phone"
                type="tel"
                required
                placeholder="05xxxxxxxxx"
                pattern="([+]90|0)?[1-9][0-9]{9}"
              />
            </label>
          </>
        )}
        <label>
          E-posta
          <input
            required
            type="email"
            name="email"
            autoComplete={signin ? "username" : "email"}
          />
        </label>
        {signin && (
          <label>
            Şifre
            <input
              required
              type="password"
              name="password"
              autoComplete="current-password"
            />
          </label>
        )}
        <button>
          {signin ? "Giriş yap" : "Başvuruyu gönder"}
          <ArrowRight size={18} />
        </button>
      </form>
      {signin && (
        <div>
          <Link className="mt-5" href="/sifre">
            Şifremi unuttum
          </Link>
        </div>
      )}
      <Link className="mt-5" href="/basvuru">
        {signin ? "Yeni başvuru yap" : "Başvuru türünü değiştir"}
      </Link>
    </main>
  );
}
