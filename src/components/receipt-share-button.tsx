"use client";

import { useState, useTransition } from "react";
import { createReceiptShare, revokeReceiptShare } from "@/app/actions";

type ShareState = { shareId: string; url: string; expiresAt: string };

export default function ReceiptShareButton({ saleId }: { saleId: string }) {
  const [share, setShare] = useState<ShareState | null>(null);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  function createLink() {
    setMessage("");
    startTransition(async () => {
      const result = await createReceiptShare(saleId);
      if ("error" in result) {
        setMessage(result.error);
        return;
      }
      setShare({ shareId: result.shareId, url: result.url, expiresAt: result.expiresAt });
      setMessage("Tautan struk berhasil dibuat dan berlaku selama 30 hari.");
    });
  }

  function copyLink() {
    if (!share) return;
    if (!navigator.clipboard?.writeText) {
      setMessage("Salin tautan dari kolom di bawah secara manual.");
      return;
    }
    navigator.clipboard.writeText(share.url)
      .then(() => setMessage("Tautan berhasil disalin."))
      .catch(() => setMessage("Salin tautan dari kolom di bawah secara manual."));
  }

  function revokeLink() {
    if (!share) return;
    setMessage("");
    startTransition(async () => {
      const result = await revokeReceiptShare(share.shareId);
      if (result.error) {
        setMessage(result.error);
        return;
      }
      setShare(null);
      setMessage("Tautan publik sudah dicabut.");
    });
  }

  return (
    <div className="space-y-2">
      {!share ? (
        <button
          type="button"
          onClick={createLink}
          disabled={pending}
          className="rounded-full border border-forest px-4 py-2 text-sm font-medium text-forest disabled:opacity-50"
        >
          {pending ? "Membuat tautan..." : "Bagikan struk"}
        </button>
      ) : (
        <div className="space-y-2 rounded-xl border border-forest/10 bg-white p-3">
          <p className="text-xs font-medium text-forest">Tautan struk aktif</p>
          <a href={share.url} target="_blank" rel="noopener noreferrer" className="block break-all text-xs text-forest underline underline-offset-2">
            {share.url}
          </a>
          <p className="text-xs text-ink/50">Kedaluwarsa {new Date(share.expiresAt).toLocaleString("id-ID")}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={copyLink} className="rounded-full bg-forest px-3 py-1.5 text-xs text-white">
              Salin tautan
            </button>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(`Berikut struk belanja Anda: ${share.url}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full border border-forest px-3 py-1.5 text-xs text-forest"
            >
              Bagikan via WhatsApp
            </a>
            <button type="button" onClick={revokeLink} disabled={pending} className="rounded-full border border-red-700 px-3 py-1.5 text-xs text-red-700 disabled:opacity-50">
              {pending ? "Memproses..." : "Cabut tautan"}
            </button>
          </div>
        </div>
      )}
      {message && <p role="status" className="text-xs text-ink/60">{message}</p>}
    </div>
  );
}
