"use server";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/db";
import { reverseSale, decimal } from "@/lib/payinall";
import { settle, confirmReversal } from "@/lib/finance";
export async function financeAction(form: FormData) {
  const user = await requireUser(["admin"]);
  const value = (key: string) => String(form.get(key) ?? "").trim();
  const ref = value("ref"),
    op = value("op"),
    returned = Number(value("returned"));
  let result = "saved";
  try {
    if (!form.has("confirm")) throw Error();
    if (op === "settle")
      settle(
        user.id,
        ref,
        returned,
        decimal(value("fee"), 2),
        decimal(value("cost"), 2),
        decimal(value("expense"), 2),
      );
    else if (op === "resolve")
      confirmReversal(user.id, value("id"), value("state"));
    else
      result = await reverseSale(
        user.id,
        ref,
        value("id"),
        op,
        decimal(value("amount"), 2),
        value("reason"),
        returned,
      );
  } catch {
    result = "error";
  }
  const q = new URLSearchParams({
    result,
    start: value("start"),
    end: value("end"),
    uid: value("uid"),
    page: value("page"),
  });
  redirect("/panel/finans?" + q);
}
