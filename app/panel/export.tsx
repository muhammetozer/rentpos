"use client";
import { Download } from "lucide-react";
function cell(value: unknown) {
  const str = String(value);
  return (
    '"' + (/^\s*[=+@-]/.test(str) ? "'" : "") + str.replaceAll('"', '""') + '"'
  );
}
export default function Export({
  rows,
  admin,
}: {
  rows: Record<string, unknown>[];
  admin: boolean;
}) {
  function download() {
    const lines = [
      [
        "İşlem no",
        ...(admin ? ["Müşteri"] : []),
        "Tarih (UTC)",
        "Durum",
        "Brüt tutar (TL)",
        "İptal / iade (TL)",
      ],
      ...rows.map((r) => [
        r.reference,
        ...(admin ? [r.email] : []),
        r.created,
        r.status,
        (Number(r.amount) / 100).toFixed(2).replace(".", ","),
        (Number(r.returned) / 100).toFixed(2).replace(".", ","),
      ]),
    ];
    save(lines, "sanal-pos.csv");
  }
  return (
    <button className="light mb-3" onClick={download}>
      <Download size={16} />
      CSV indir
    </button>
  );
}

function save(lines: unknown[][], filename: string) {
  const csv = lines.map((row) => row.map(cell).join(";")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
  );
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function FinanceExport({ lines }: { lines: (string | number)[][] }) {
  return (
    <button className="light" onClick={() => save(lines, "rentpos-finans.csv")}>
      <Download size={16} />
      Finans CSV indir
    </button>
  );
}
