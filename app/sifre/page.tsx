import { Brand, type Props } from "../portal";
import { Suspense } from "react";
import Link from "next/link";
import Recovery from "./recovery";
export default function Page({ searchParams }: Props) {
  return (
    <div className="portal">
      <header>
        <div className="shell">
          <Brand />
          <Link href="/giris">Girişe dön</Link>
        </div>
      </header>
      <main className="compact box">
        <small>RENTPOS · HESAP GÜVENLİĞİ</small>
        <Suspense fallback="Yükleniyor…">
          <Recovery searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}
