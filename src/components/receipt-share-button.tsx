"use client";

import { useState, useTransition } from "react";
import { createReceiptShare, revokeReceiptShare } from "@/app/actions";

type ShareState = { shareId: string; url: string; expiresAt: string };
type ActiveShare = { shareId: string; expiresAt: string; createdAt: string };

export default function ReceiptShareButton({
  saleId,
  initialShares,
}: {
  saleId: string;
  initialShares: ActiveShare[];
}) {
  const [share, setShare] = useState<ShareState | null>(null);
  const [activeShares, setActiveShares] = useState<ActiveShare[]>(initialShares);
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
      const nextShare = { shareId: result.shareId, url: result.url, expiresAt: result.expiresAt };
      setShare(nextShare);
      setActiveShares((current) => [
        { shareId: result.shareId, expiresAt: result.expiresAt, createdAt: new Date().toISOString() },
        ...current,
      ]);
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

  function revokeLink(shareId: string) {
    setMessage("");
    startTransition(async () => {
      const result = await revokeReceiptShare(shareId);
      if (result.error) {
        setMessage(result.error);
        return;
      }
      setActiveShares((current) => current.filter((item) => item.shareId !== shareId));
      setShare((current) => current?.shareId === shareId ? null : current);
      setMessage("Tautan publik sudah dicabut.");
    });
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={createLink}
        disabled={pending || activeShares.length >= 5}
        className="rounded-full border border-forest px-4 py-2 text-sm font-medium text-forest disabled:opacity-50"
      >
        {pending ? "Memproses..." : activeShares.length >= 5 ? "Batas tautan aktif tercapai" : "Bagikan struk"}
      </button>

      {share && (
        <div className="space-y-2 rounded-xl border border-forest/10 bg-white p-3">
          <p className="text-xs font-medium text-forest">Tautan terbaru</p>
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
          </div>
        </div>
      )}

      {activeShares.length > 0 && (
        <div className="space-y-2 rounded-xl border border-forest/10 bg-white p-3">
          <p className="text-xs font-medium">Tautan aktif yang pernah dibuat</p>
          {activeShares.map((item) => (
            <div key={item.shareId} className="flex items-center justify-between gap-3 text-xs">
              <span className="text-ink/60">Berlaku sampai {new Date(item.expiresAt).toLocaleString("id-ID")}</span>
              <button type="button" onClick={() => revokeLink(item.shareId)} disabled={pending} className="text-red-700 underline underline-offset-2 disabled:opacity-50">
                Cabut
              </button>
            </div>
          ))}
        </div>
      )}
      {message && <p role="status" className="text-xs text-ink/60">{message}</p>}
    </div>
  );
}
