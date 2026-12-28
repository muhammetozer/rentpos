"use client";
import { useState } from "react";
export default function Copy({ url }: { url: string }) {
  const [state, set] = useState("");
  return (
    <>
      <button
        className="light"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            set("Kopyalandı");
          } catch {
            set("manual");
          }
        }}
      >
        {state === "Kopyalandı" ? state : "Linki kopyala"}
      </button>
      {state === "manual" && (
        <input
          aria-label="Ödeme adresi"
          readOnly
          value={url}
          onFocus={(e) => e.target.select()}
        />
      )}
    </>
  );
}
