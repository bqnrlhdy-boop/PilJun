# Security Specification — Pilih Jurnal Kesehatan

## 1. Data Invariants
1. Koleksi `/journals/{journalId}` bersifat katalog publik (baca `get` dan `list` diperbolehkan untuk `type` valid `Penelitian` atau `Pengabdian`), namun seluruh operasi tulis (`create`, `update`, `delete`) wajib terbatas hanya untuk admin yang terautentikasi dengan `email_verified == true`.
2. Identitas admin berasal dari salah satu sumber tepercaya:
   - Email admin utama (`bqnrlhdy@gmail.com`) dengan `request.auth.token.email_verified == true`, atau
   - Keberadaan dokumen `/admins/{request.auth.uid}`.
3. Tidak ada pengguna publik maupun pengguna biasa yang boleh menetapkan dirinya sendiri sebagai admin (self-assigned role dicegah pada `/admins/{adminId}`).
4. Setiap dokumen `/journals/{journalId}` wajib mematuhi skema ketat (`hasAll` dan `hasOnly` saat `create`, `affectedKeys().hasOnly(...)` saat `update`), batas panjang string, validasi format URL/email/tanggal/e-ISSN, serta validasi `publicationMonths` (`size() <= 12`).
5. Kolom `createdAt` bersifat *immutable* setelah dibuat; `createdAt` dan `updatedAt` wajib sama dengan `request.time`; `updatedBy` wajib sama dengan `request.auth.uid`.
6. Kontak redaksi (`editorName`, `editorEmail`, `editorPhone`) merupakan kontak kantor redaksi resmi publik yang memang diminta tampil di katalog jurnal untuk keperluan pengiriman naskah dan pertanyaan penulis.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unauthenticated Create**: Mengirim `POST` ke `/journals/j1` tanpa login → `PERMISSION_DENIED`.
2. **Non-Admin Verified User Create**: Pengguna login terverifikasi bukan admin mencoba membuat `/journals/j1` → `PERMISSION_DENIED`.
3. **Email Spoofing Attack**: Token dengan `email: "bqnrlhdy@gmail.com"` tetapi `email_verified: false` mencoba menulis `/journals/j1` → `PERMISSION_DENIED`.
4. **Shadow Field Injection**: Admin mengirim payload `create` dengan field tambahan `isVerifiedBySystem: true` → `PERMISSION_DENIED`.
5. **ID Poisoning Attack**: Admin mencoba membuat dokumen dengan `journalId` sepanjang 200 karakter atau mengandung spasi/simbol ilegal → `PERMISSION_DENIED`.
6. **Value Poisoning on SINTA**: Admin mengirim `sintaRank: 99` atau `sintaRank: "2"` → `PERMISSION_DENIED`.
7. **Value Poisoning on APC**: Admin mengirim `apcAmount: -50000` atau `apcAmount: "Gratis"` → `PERMISSION_DENIED`.
8. **Invalid URL Scheme**: Admin mengirim `websiteUrl: "javascript:alert(1)"` → `PERMISSION_DENIED`.
9. **Array Flood on Months**: Admin mengirim `publicationMonths` berisi 20 elemen → `PERMISSION_DENIED`.
10. **Immutable Field Tampering**: Admin mencoba mengubah `createdAt` pada operasi `update` → `PERMISSION_DENIED`.
11. **Fake Client Timestamp**: Admin mengirim `updatedAt` dengan waktu lokal buatan sendiri (bukan `request.time`) → `PERMISSION_DENIED`.
12. **Self-Assigned Admin Escalation**: Pengguna biasa mencoba membuat `/admins/{uid}` untuk dirinya sendiri → `PERMISSION_DENIED`.
