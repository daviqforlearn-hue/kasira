"use client";

import { useEffect, useState, useTransition } from "react";
import { recordReceiptPrint } from "@/app/actions";

export default function PrintButton({ saleId, initialCopy }: {
  saleId: string;
  initialCopy: boolean;
}) {
  const [isCopy, setIsCopy] = useState(initialCopy);
  const [shouldPrint, setShouldPrint] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!shouldPrint) return;
    window.print();
    setShouldPrint(false);
  }, [shouldPrint]);

  function printReceipt() {
    setMessage("");
    startTransition(async () => {
      const result = await recordReceiptPrint(saleId);
      if (result.error) {
        setMessage(result.error);
        return;
      }
      setIsCopy(Boolean(result.isCopy));
      setShouldPrint(true);
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={printReceipt}
        disabled={pending}
        className="rounded-full bg-forest px-5 py-2 text-sm font-medium text-white disabled:opacity-50 print:hidden"
      >
        {pending ? "Menyiapkan struk..." : isCopy ? "Cetak ulang (COPY)" : "Cetak struk"}
      </button>
      {isCopy && (
        <p className="my-2 text-center text-xs font-bold tracking-widest">
          *** SALINAN / COPY ***
        </p>
      )}
      {message && <p role="alert" className="mt-2 text-xs text-red-700 print:hidden">{message}</p>}
    </>
  );
}
