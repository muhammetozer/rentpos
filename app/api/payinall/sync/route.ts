import { timingSafeEqual } from "node:crypto";
import { reconcile } from "@/lib/payinall";
import { digest } from "@/lib/db";
export async function POST(request: Request) {
  const key = process.env.PAYINALL_SYNC_TOKEN;
  if (
    !key ||
    key.length < 32 ||
    !timingSafeEqual(
      Buffer.from(digest(request.headers.get("authorization") || "")),
      Buffer.from(digest("Bearer " + key)),
    )
  )
    return new Response(null, { status: 401 });
  const day = (offset: number) =>
    new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  try {
    return Response.json(await reconcile(day(-2), day(1)));
  } catch {
    return Response.json({ error: "sync" }, { status: 502 });
  }
}
