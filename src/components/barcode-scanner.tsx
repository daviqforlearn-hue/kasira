"use client";

import { useEffect, useRef, useState } from "react";

type BarcodeResult = { rawValue: string };
type BarcodeDetectorLike = {
  detect: (source: ImageBitmapSource) => Promise<BarcodeResult[]>;
};
type BarcodeDetectorConstructor = {
  new (options?: { formats?: string[] }): BarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
};

export default function BarcodeScanner({
  onDetected,
  onClose,
}: {
  onDetected: (value: string) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const onDetectedRef = useRef(onDetected);
  const onCloseRef = useRef(onClose);
  const [error, setError] = useState("");

  useEffect(() => {
    onDetectedRef.current = onDetected;
    onCloseRef.current = onClose;
  }, [onDetected, onClose]);

  useEffect(() => {
    let cancelled = false;
    let frame = 0;
    let stream: MediaStream | null = null;

    const stop = () => {
      cancelled = true;
      if (frame) cancelAnimationFrame(frame);
      stream?.getTracks().forEach((track) => track.stop());
      stream = null;
      if (videoRef.current) videoRef.current.srcObject = null;
    };

    const start = async () => {
      const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector;
      if (!Detector) {
        setError("Browser ini belum mendukung pemindaian barcode melalui kamera. Gunakan kolom pencarian barcode manual.");
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("Kamera tidak tersedia. Pastikan aplikasi dibuka melalui HTTPS dan izin kamera diaktifkan.");
        return;
      }

      try {
        const requestedFormats = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf", "qr_code"];
        const supportedFormats = Detector.getSupportedFormats
          ? await Detector.getSupportedFormats()
          : requestedFormats;
        const formats = requestedFormats.filter((format) => supportedFormats.includes(format));
        if (formats.length === 0) {
          setError("Browser tidak menyediakan format barcode yang didukung. Gunakan kolom pencarian manual.");
          return;
        }
        const detector = new Detector({ formats });
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" } },
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) {
          stop();
          return;
        }
        video.srcObject = stream;
        await video.play();

        let lastScan = 0;
        const scan = async (timestamp: number) => {
          if (cancelled) return;
          if (timestamp - lastScan >= 160 && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
            lastScan = timestamp;
            try {
              const results = await detector.detect(video);
              const value = results.find((result) => result.rawValue?.trim())?.rawValue.trim();
              if (value) {
                stop();
                onDetectedRef.current(value);
                onCloseRef.current();
                return;
              }
            } catch {
              setError("Gagal membaca gambar kamera. Coba atur ulang posisi barcode atau gunakan input manual.");
              stop();
              return;
            }
          }
          if (!cancelled) frame = requestAnimationFrame(scan);
        };
        frame = requestAnimationFrame(scan);
      } catch {
        setError("Kamera tidak dapat dibuka. Izinkan akses kamera pada browser atau gunakan input barcode manual.");
        stop();
      }
    };

    void start();
    return stop;
  }, []);

  return (
    <section className="mb-4 rounded-xl border border-forest/15 bg-white p-3">
      <div className="mb-2 flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">Pemindai barcode</h3>
          <p className="text-xs text-ink/50">Arahkan kamera ke barcode produk.</p>
        </div>
        <button type="button" onClick={onClose} className="rounded-full border border-forest/20 px-3 py-1.5 text-xs text-forest">Tutup</button>
      </div>
      {error ? (
        <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{error}</p>
      ) : (
        <video ref={videoRef} autoPlay muted playsInline className="max-h-72 w-full rounded-lg bg-black object-contain" />
      )}
    </section>
  );
}
