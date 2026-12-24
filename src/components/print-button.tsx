"use client";

export default function PrintButton() {
  return (
    <button
      onClick={() => window.print()}
      className="rounded-full bg-forest px-5 py-2 text-sm font-medium text-white print:hidden"
    >
      Cetak struk
    </button>
  );
}
