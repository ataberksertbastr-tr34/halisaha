#!/usr/bin/env bash
# Kural kitabının PDF'ini Word dosyasından üretir (LibreOffice):
#   kurallar/Hali_Saha_ve_Etkinlik_Kurallari.docx → public/kurallar.pdf
# İki dosyanın özetini kurallar/pdf.sha256'ya yazar; tests/rulebook.test.ts PDF'in
# güncel Word dosyasından üretildiğini ve Word dosyasının KURALLAR.md ile aynı olduğunu denetler.
# KURALLAR.md değişince: Word dosyasını aynı değişiklikle güncelle, sonra bu betiği çalıştır.
set -euo pipefail
cd "$(dirname "$0")/.."
DOCX=kurallar/Hali_Saha_ve_Etkinlik_Kurallari.docx
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
soffice --headless -env:UserInstallation=file://"$TMP"/profile --convert-to pdf --outdir "$TMP" "$DOCX" >/dev/null
mv "$TMP"/Hali_Saha_ve_Etkinlik_Kurallari.pdf public/kurallar.pdf
sha256sum "$DOCX" public/kurallar.pdf > kurallar/pdf.sha256
echo "public/kurallar.pdf: $(pdfinfo public/kurallar.pdf 2>/dev/null | sed -n 's/^Pages: *//p') sayfa"
