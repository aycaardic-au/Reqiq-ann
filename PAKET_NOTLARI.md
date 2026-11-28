# GitHub_Upload_20261128_1 — paket notları

Kaynak: `main` (22 Kasım, ui_texts 2.36) üzerine. Yalnız değişen dosyalar var; aynı yola kopyalayın.

## Değişenler
- K5: ilerleme "Gereksinim n / N" (bakılan gereksinim); sayı gezintisi (ileri atlama yalnız ulaşılmış öğeye kadar); Metrik/Puanlama düğmeleri eşit boyut, aralıklı, kart renginde (nane/lavanta); not kutusu beyaz zemin, ince gri kenarlık, koyu gri sol bar; metrik adı İngilizce büyük, Türkçe küçük.
- UI dili: K3, K4, K4b, K5'te üst çubukta Türkçe | English düğmesi (varsayılan Türkçe, K1–K2 Türkçe). Metrik/puanlama kartları dahil tüm metinler UI dilini izler; gereksinim metni kendi dilinde kalır. BOTH briefing'inde tek dil.
- ui_texts 2.38 (2.37 daha önce içe aktarıldı; 2.38 yönerge, İngilizce etiket ve süre paragrafı düzeltmelerini ekler): K3 İngilizce metinler, ilerleme metni, K3 dil ipucu, süre paragrafı (29–45 dk, 20 gereksinim).
- Migrasyon 0044: BOTH oturumlarında tek gereksinimler, karışık sıra, aynı base_id'nin iki dili aynı batch'te gelmez; `sessions.ui_lang` + `set_ui_lang` (en son seçilen UI dili); `withdraw_session` ui_lang'i siler. Dışa aktarımda `ui_lang` sütunu.

## Sıra
1. Supabase SQL Editor: `0044_both_single_ui_lang.sql` (0043'ten sonra, tekrar çalıştırılabilir).
2. Yönetici → İçe aktar: `config/ui_texts.json` (rubrik/ipucu importu bu paketten ÖNCE yapılacak; ui_texts'i, yönerge değişikliklerini içeren güncel dosyayla birleştirmek için önce bana haber verin).
3. Kodu GitHub'a yükleyin (Actions yayınlar).

Uyumluluk: eski kod + yeni migrasyon çalışır; yeni kod + eski migrasyon çalışır (ui_lang çağrısı sessizce geçer, BOTH çiftli kalır).

## Geri alma
- Kod: `GitHub_Upload_20261122_1` içeriğini geri yükleyin.
- Yapılandırma: Yönetici'de önceki sürümü etkinleştirin.
- BOTH atama: 0042'deki `assign_batch` ve 0043'teki `pick_requirements` yeniden çalıştırılır. `ui_lang` sütunu kalabilir.

## Yapılan testler
- Derleme ve lint temiz (lint'te önceden var olan 2 uyarı).
- PGlite: 0001–0044 hatasız; 0044 iki kez çalıştırıldı; BOTH 12 oturum × 4 batch × 3 strateji: aynı base_id aynı batch'te 0 kez, dil payı ≈ %50, ProjectID ≤ 4, dikkat soruları ≥ 3 öğe sonra; EN/TR oturumları değişmedi; küçük havuzda tükenme hatasız.
- Playwright (yerel mod): toggle, ilerleme, gezinti, taslak korunması, renkler, telefon genişliği; sayfa hatası 0.
- Henüz yapılmadı: gerçek Supabase'de canlı test, Safari/Firefox, gerçek telefon.
- ui_texts 2.38 ek: Değerlendirme yönergesi 10 madde (Scoring_Rubric_v1.9.xlsx / Degerlendirme_Yonerge), İngilizce düğme adları Metric/Scoring explanations ve "Pause / End session"; süre paragrafı sadeleştirildi.
- K5 görünüm (28 Kasım akşamı, D-93): düz TR | EN düğmesi, dil etiketi kaldırıldı, düğme içeriği sola yaslı, "Metrik rehberi / Puanlama rehberi" adları, 10'arlı numara çubuğu. Değişen dosyalar: src/index.css, src/screens/SessionChrome.tsx, src/screens/Annotate.tsx, config/ui_texts.json.
