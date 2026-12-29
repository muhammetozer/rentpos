"use client";
import { useActionState } from "react";
import { testConnection } from "./pay-actions";
export default function CheckConnection() {
  const [result, action, pending] = useActionState(testConnection, null);
  return (
    <form action={action}>
      <button disabled={pending} className="light">
        {pending ? "Kontrol ediliyor…" : "Bağlantıyı test et"}
      </button>
      {result && <p role={result.ok ? "status" : "alert"}>{result.message}</p>}
    </form>
  );
}
