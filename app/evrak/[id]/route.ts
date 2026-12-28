import { can, db, requireUser } from "@/lib/db";
export async function GET(
  _: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const user = await requireUser();
  const doc = db()
    .prepare(
      `SELECT ext,data FROM documents WHERE id=? AND (? OR uid=? OR aid IN (SELECT aid FROM profiles WHERE uid=?))`,
    )
    .get(id, Number(can(user, "files")), user.id, user.id);
  if (!doc || (!can(user, "files") && user.role === "review"))
    return new Response(null, { status: 404 });
  return new Response(new Uint8Array(doc.data as Uint8Array), {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition":
        'attachment; filename="evrak-' + Number(id) + "." + doc.ext + '"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
