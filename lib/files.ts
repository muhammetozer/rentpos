import { db } from "./db";
import { redirect } from "next/navigation";
export async function readFile(f: FormData, fail: string) {
  const file = f.get("file");
  if (!(file instanceof File) || !file.size) return null;
  if (file.size > 5242880) redirect(fail);
  const data = Buffer.from(await file.arrayBuffer());
  const sig = data.subarray(0, 8).toString("hex");
  const ext = sig.startsWith("255044462d")
    ? "pdf"
    : sig.startsWith("ffd8ff")
      ? "jpg"
      : sig === "89504e470d0a1a0a"
        ? "png"
        : "";
  if (!ext) redirect(fail);
  return { data, ext };
}
export function saveFile(
  file: NonNullable<Awaited<ReturnType<typeof readFile>>>,
  label: string,
  aid: number | null,
  uid: number | null,
) {
  db()
    .prepare("INSERT INTO documents(aid,uid,label,ext,data) VALUES(?,?,?,?,?)")
    .run(aid, uid, label, file.ext, file.data);
}
