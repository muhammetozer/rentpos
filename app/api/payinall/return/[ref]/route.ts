import { db } from "@/lib/db";
// Browser returns and provider callbacks are hints, never evidence of settlement.
export async function POST(
  _: Request,
  { params }: { params: Promise<{ ref: string }> },
) {
  const { ref } = await params;
  if (/^[0-9a-f]{32}$/.test(ref))
    db().prepare("UPDATE pay_links SET returned=1 WHERE ref=?").run(ref);
  return new Response(
    "Ödeme sonucu Payinall kayıtlarıyla kontrol edilecektir. Bu sayfayı kapatabilirsiniz.",
    {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    },
  );
}
export const GET = POST;
