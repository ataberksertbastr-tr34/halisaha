/**
 * Kural kitabının PDF'i (public/kurallar.pdf, kaynağı kurallar/*.docx; scripts/kurallar-pdf.sh).
 * Kurallar sayfası açılınca dosya önceden yüklenir; böylece paylaşım dokunuşun içinde,
 * beklemeden çağrılabilir (Safari başka türlü izin vermez). Dosya paylaşılamıyorsa indirilir.
 */
import { t } from "../i18n";
import { toast } from "./toast";

export const BOOK_PDF_URL = "kurallar.pdf";
export const BOOK_PDF_NAME = "Hali_Saha_ve_Etkinlik_Kurallari.pdf";

let file: File | null = null;
let loading: Promise<File | null> | null = null;

/** PDF'i bir kez indirir (service worker önbelleğinden, internetsiz de gelir). */
export function preloadBookPdf(): Promise<File | null> {
  if (file) return Promise.resolve(file);
  if (!loading) {
    loading = fetch(BOOK_PDF_URL)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((b) => (file = new File([b], BOOK_PDF_NAME, { type: "application/pdf" })))
      .catch(() => {
        loading = null;
        return null;
      });
  }
  return loading;
}

function canShareFile(f: File): boolean {
  try {
    return typeof navigator.canShare === "function" && navigator.canShare({ files: [f] });
  } catch {
    return false;
  }
}

function download(f: File): void {
  const url = URL.createObjectURL(f);
  const a = document.createElement("a");
  a.href = url;
  a.download = f.name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  toast(t("bookPdfSaved"));
}

function send(f: File): void {
  if (!canShareFile(f)) return download(f);
  navigator.share({ files: [f], title: t("bookPdfTitle") }).catch((e) => {
    if (!(e instanceof DOMException && e.name === "AbortError")) download(f);
  });
}

/** "Kural kitabını paylaş": PDF dosyası paylaşım menüsüne (WhatsApp), olmazsa cihaza iner. */
export function shareBookPdf(): void {
  if (file) return send(file);
  void preloadBookPdf().then((f) => (f ? send(f) : toast(t("bookPdfError"))));
}
