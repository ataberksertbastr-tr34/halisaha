# Predators · Organizatör

Predators grubunun haftalık halı saha maçlarını ve diğer etkinliklerini
(paintball, airsoft, voleybol, ayak tenisi, masa tenisi, tenis, kıraathane ve
diğerleri) organize etmek için telefonun ana ekranına kurulan, **internetsiz de
çalışan** uygulama: kadro, yedek listesi, takımlar ve kura, skor tabelası,
ödemeler, kasa, disiplin, duyurular, istatistikler ve
[Halı Saha ve Etkinlik Kuralları](KURALLAR.md) tek yerde.

**Uygulama adresi:** <https://ataberksertbastr-tr34.github.io/halisaha/>

> Telefonuna hiçbir şey kurman gerekmez (uygulama mağazası yok). Adresi açıp
> "Ana ekrana ekle" demen yeterli. Veriler cihazında durur; Google hesabınla
> giriş yaparsan telefonda ve bilgisayarda kendiliğinden aynı kalır.

---

## 1. Telefona kurulum

### Android (Chrome)

1. Chrome'da uygulama adresini aç.
2. Üstte **Yükle** düğmesi çıkar (ya da Chrome menüsü ⋮ → **Uygulamayı yükle**).
3. Onayla. Ana ekranda Predators armasıyla **Predators** belirir.

### iPhone (Safari)

1. Safari'de uygulama adresini aç (Chrome'da değil, Safari'de).
2. Alttaki **Paylaş** düğmesine (kare ve yukarı ok) dokun.
3. **Ana Ekrana Ekle** → **Ekle**.

> iPhone'da ana ekrandaki uygulama Safari'deki verileri **görmez** (depolamaları
> ayrı). Uygulamayı önce Safari'de kullandıysan kurmadan önce Ayarlar →
> **Yedeği paylaş** de, sonra ana ekrandaki uygulamada **Yedekten yükle**. Ya da
> eşitlemeye giriş yap; ana ekrandaki uygulamada aynı e-posta ve şifreyle girince
> veriler gelir. Uygulama bunu Safari'de ve ana ekrandaki boş uygulamada da
> hatırlatır.

Kurduktan sonra uygulama tam ekran açılır ve internet olmadan da çalışır.
Yeni sürüm yayınlandığında üstte **"Yeni sürüm hazır → Güncelle"** şeridi
çıkar; dokununca güncellenir, verilerin aynen kalır. Eşitleme "başka bir cihaz
daha yeni bir sürüm kullanıyor" derse oradaki **Güncelle** yeni sürümü hemen
indirip açar. Uygulama başka bir pencerede güncellenirse açık kalan pencerede
"Uygulama güncellendi → Yenile" şeridi çıkar.

---

## 2. Eski uygulamadan veri taşıma

Eski tek dosyalık uygulamadaki her şey (oyuncular, mevki/seviye/telefon,
aktif/pasif, maçlar, katılım, yedek listesi, misafirler, takımlar, skorlar,
sahalar, ödemeler, muafiyetler, ayarlar) eksiksiz taşınır.

1. **Eski uygulamada:** Ayarlar → Yedekleme → **Yedeği kopyala** → **Kopyala**.
2. **Yeni uygulamada:** Daha → Ayarlar → Yedekleme → **Yedekten yükle**.
3. Kopyaladığın metni kutuya yapıştır → **Yükle**.
4. Özet ekranında oyuncu ve maç sayısını kontrol et → **Yükle**.

İpucu: Yedek metnini önce kendine WhatsApp'tan gönderip oradan da
kopyalayabilirsin. Yanlış bir şey olursa bildirimdeki **Geri al**'a dokun ya da
Ayarlar → Yedekleme → **Otomatik yerel sürümler**'den önceki hale dön.

> Eski uygulamadaki ödeme işaretleri yeni uygulamada hesap defterine
> ("Ödedi" kayıtları) dönüşür; biriken borçlar birebir aynı kalır. Bu, otomatik
> testlerle eski uygulamanın kendi hesabıyla karşılaştırılarak doğrulanır.

---

## 3. Cihazlar arası eşitleme

Telefonda, bilgisayarda, hangi cihazda açarsan aç veriler güncel olsun diye
uygulama verileri senin Firebase projende (Google) saklar ve eşitler.

**Her cihazda bir kez:** Daha → Ayarlar → **Cihazlar arası eşitleme** →
**Google ile giriş yap**. (Henüz giriş yapılmamış cihazda üstte "Verilerin
başka bir cihazda mı?" şeridi de çıkar.)

- Cihazda zaten veri varsa buluttakiyle **birleştirilir**, hiçbir şey silinmez;
  birleştirmeden önce cihazdaki hâl otomatik yerel sürüm olarak saklanır.
- Her değişiklik birkaç saniye içinde gönderilir. Uygulama açılınca, öne gelince
  ve açık kaldıkça en geç 30 saniyede bir diğer cihazların değişiklikleri alınır.
- İnternet yokken uygulama aynen çalışır; bağlantı gelince eşitlenir. İki
  cihazda aynı anda farklı şeyler değiştirilirse ikisi de korunur (aynı alan
  iki yerde değiştiyse son yapılan geçerli olur).
- Üst köşedeki rozet durumu gösterir: **Eşitlendi**, **Eşitleniyor**,
  **Çevrimdışı**.
- **iPhone'da ana ekrandaki uygulamada** Google penceresi açılmazsa: başka bir
  cihazda Google ile giriş yap → Eşitleme → **Şifre belirle**; iPhone'da
  **E-posta ve şifreyle giriş**'i kullan.
- **Çıkış yap** dersen veriler cihazda kalır, yalnızca eşitleme durur.

Güvenlik: Verine yalnızca kendi Google hesabınla erişilir (Firestore kuralı:
herkes yalnızca kendi verisini okur/yazar, `firestore.rules`). Veriler bu
repoya hiçbir zaman girmez.

### Firebase kurulumu (bir kez, bilgisayardan ~10 dakika)

1. <https://console.firebase.google.com> → **Proje oluştur** → ad: `halisaha`
   (Gemini ve Google Analytics'i kapat/atla).
2. **Build → Authentication → Başlayın**:
   - **Google** → Etkinleştir → destek e-postası seç → Kaydet.
   - **Yeni sağlayıcı ekle → E-posta/Şifre** → ilk anahtarı aç → Kaydet.
   - **Ayarlar → Yetkili alan adları → Alan adı ekle** →
     `ataberksertbastr-tr34.github.io`.
3. **Build → Firestore Database → Veritabanı oluştur** → Standard, Avrupa'da
   bir konum, **Üretim modunda başlat**.
4. Firestore → **Kurallar** → [`firestore.rules`](firestore.rules) içeriğini
   yapıştır → **Yayınla**.
5. ⚙️ **Proje ayarları → Uygulamalarınız → `</>`** → takma ad → **Uygulamayı
   kaydet** → çıkan `firebaseConfig` değerlerini `src/sync/config.ts` içindeki
   `BUILT_IN`'e yaz ve `main`'e gönder. (Kod değiştirmeden denemek için aynı
   metni uygulamada Ayarlar → Eşitleme kutusuna da yapıştırabilirsin; o zaman
   yalnızca o cihazda geçerli olur.)

`firebaseConfig` gizli değildir (apiKey bir şifre değil, projenin herkese açık
kimliğidir); veriyi 4. adımdaki kural korur.

### Yardımcı organizatör

Güvendiğin biri kendi telefonunda aynı verilerle çalışabilir (sen yokken sonucu ya da
ödemeyi girer). Firebase'de bir şey değiştirmen gerekmez.

1. Ayarlar → **Cihazlar arası eşitleme**: Google ile girdiysen önce **Şifre belirle** ile bu
   uygulama için bir şifre belirle (Google şifren değil).
2. **Yardımcı organizatör** → **Yardımcıya davet gönder**: mesajda uygulamanın adresi ve giriş
   e-postan yazar; şifreyi ona ayrıca söyle (mesajda yazmaz).
3. Yardımcı uygulamayı açar, Ayarlar → Cihazlar arası eşitleme → **E-posta ve şifreyle giriş**.

- Yardımcı her şeyi görür ve değiştirebilir (telefonlar, IBAN, borçlar). Aynı anda
  çalışsanız da değişiklikler birleşir.
- **Yardımcıyı çıkar:** aynı yerde yeni bir şifre yazıp **Şifreyi değiştir, yardımcıyı çıkar**.
  Firebase diğer oturumları kapatır: yardımcı en geç bir saat içinde çıkarılır; senin diğer
  cihazların da bir kez yeniden giriş ister.

### Oyuncu sayfası

Oyuncular "kadroda mıyım, yedekte kaçıncıyım" diye sormasın diye yaklaşan
etkinliklerin kadrosu ve yedek sırası salt okunur bir bağlantıda gösterilebilir.
Eşitlemeye giriş yapmış olmak gerekir; sayfa senin Firebase projende durur.

1. **Bir kez, bilgisayardan:** Firebase konsolu → Firestore → **Kurallar** →
   [`firestore.rules`](firestore.rules)'ın **güncel** içeriğini yapıştır →
   **Yayınla**. (Eşitlemeyi daha önce kurduysan bu adım yine gerekir: oyuncu
   sayfası için yeni bir kural eklendi. Yapılmazsa uygulama "Firestore
   kurallarını güncellemen gerekiyor" der.)
2. Ayarlar → **Oyuncu sayfası** → **Sayfayı aç** → **Bağlantıyı paylaş** ile
   WhatsApp grubuna gönder (grup açıklamasına sabitlemek iyi olur).

- Sayfada yalnızca yaklaşan (14 gün içindeki) ilk üç etkinliğin tarihi, saati,
  mekânı, kadrosu (misafirler etiketli), yedek sırası, Belki sayısı, kadronun
  kesinleşme anı, kişi başı ücret, **paylaştığın** takımlar ve **paylaştığın** tenis kort
  sırası görünür. Telefon, IBAN, seviye, borç ve disiplin kaydı görünmez.
- **Kişi başı ücret** (Kural 2.1–2.3, 15.4): kadro kesinleşene kadar davet
  mesajındaki gibi "~" ile tahmin (örneğin "Kişi başı ~260 ₺"), kesinleşme anından
  sonra ödenecek pay yazar. Sabit kişi başı ücret açıksa hep o tutar yazar.
  Kaleciler ücretsizse kalecilerin yanında "ücretsiz" yazar. IBAN numarası yazmaz;
  yalnızca "başlamadan önce organizatörün IBAN'ına gönderilir" hatırlatması çıkar.
- **Ben kimim?** Oyuncu sayfanın üstünden kendi adını seçer. Her etkinliğin
  kartında "Kadrodasın (7.)", "Yedekte 2. sıradasın" ya da "Kadroda da yedekte de
  adın yok" yazar, kendi adı vurgulanır. Seçim yalnızca oyuncunun kendi
  telefonunda saklanır; sana ya da buluta gitmez. Misafirler listede yer almaz.
- **Tenis kort sırası (Kural 22.2):** sırayı (metin ya da görsel) paylaşınca
  sayfada turların saati, kortlar, eşleşmeler, bekleyenler ve biten maçların
  skoru görünür. Adını seçen oyuncu "Kortta: 1., 2., 4. tur · Bekliyorsun: 3. tur"
  satırını görür, kendi maçı vurgulanır. Sırayı yeniden çıkarırsan yeniden
  paylaşana kadar sayfada eski sıra görünmez.
- Uygulamanın kendiliğinden açtığı ama senin hiç el sürmediğin maçlar (davet
  gönderilmemiş, kimse yazılmamış) sayfada görünmez; oyuncular o gün maç var sanmaz.
  Maç günlerin her hafta değişiyorsa Ayarlar → **Önümüzdeki 4 maçı otomatik oluştur**'u
  kapat: kendiliğinden açılmış boş maçlar da kalkar.
- Her değişiklikten birkaç saniye sonra kendiliğinden güncellenir (başka
  cihazda yapılan değişiklik de).
- Bağlantı tahmin edilemez ama bilen herkes açabilir. **Sayfayı kapat** dersen
  bağlantı "kapalı" der; yeniden açınca yeni bir bağlantı oluşur.

---

## 4. Yedekleme (önemli)

Veriler cihazında saklanır. Eşitleme açık değilse telefon kaybolduğunda ya da
tarayıcı verisi silindiğinde veriler gider; bu yüzden **düzenli yedek al**.
Eşitleme açıksa veriler bulutta da durur; yine de arada bir yedek almak iyidir.

- **Yedeği paylaş:** Ayarlar → Yedekleme → **Yedeği paylaş**. Yedek dosyasını
  (`halisaha-yedek-YYYY-AA-GG.json`) WhatsApp'ta kendine, Google Drive'a ya da
  e-postaya gönder. Paylaşım yoksa dosya indirilir.
- **Dosya olarak indir** ve **Yedeği kopyala** (metin) seçenekleri de var.
- **Hatırlatma:** 7 gün yedek almazsan üstte "Yedek alma zamanı" şeridi
  çıkar (eşitleme çalışıyorsa 30 günde bir).
- **Otomatik yerel sürümler:** Her değişiklik telefonda otomatik kaydedilir.
  Son 10 sürüm, son 14 günün her günü için o günün son sürümü ve silme, iptal,
  yedek yükleme, eşitleme gibi işlemlerden önce alınan sürümler (30 gün, en çok
  20) saklanır. Ayarlar → Yedekleme → **Otomatik yerel sürümler**.
- **Depolama açılamazsa:** Telefonun depolaması (IndexedDB) açılışta geçici
  olarak açılamazsa uygulama birkaç kez yeniden dener. Yine açılamazsa üstte
  "Veriler asıl depoya yazılamıyor" şeridi çıkar; o sırada girilenler yedek
  alana yazılır ve bir sonraki açılışta asıl veriyle birleştirilerek geri
  yüklenir (çakışmada asıl veri kazanır; önceki hâl otomatik sürümlerde
  "Kurtarma öncesi" olarak durur). Veriler uygulamanın daha yeni bir
  sürümüyle kaydedilmişse uygulama hiçbir şeyi değiştirmeden "Önce güncelle" der.

**Geri yükleme:** Ayarlar → Yedekleme → **Yedekten yükle** → **Dosya seç**
(yedek dosyasını seç) ya da metni yapıştır → **Yükle**.

> Yedek dosyaları kişisel veri içerir (isim, telefon, IBAN). Paylaşırken dikkat
> et; bu repoya asla eklenmez.

---

## 5. Neler yapabilirsin?

**Haftalık işi kısaltanlar**

- **Sıradaki iş (Etkinlik sekmesi):** davet → kadro → saha → takımlar/kura →
  sonuç → ödemeler adımları tek listede; her satırda o adımı yapan tek düğme
  (Gönder, Kur, Gir, Aç…). Gönderilen mesajlar işaretlenir, takımlar
  paylaşıldıktan sonra değişirse yeniden uyarır. Sonucu ya da ödemesi açık
  kalan geçmiş etkinlikler (son 30 gün) de listede durur.
- **Hatırlatmalar (Ayarlar):** her haftalık maç günü için daveti gönder, sahayı
  teyit et, kadroyu tamamla, sonucu gir, ödemeleri kapat hatırlatmaları
  telefonun takvimine haftalık tekrarlı olarak eklenir (iPhone'da takvim
  dosyası, Android'de Google Takvim). Davet günü ve saati seçilir; uygulama
  kapalıyken de bildirim gelir.
- **Ayarlar düzeni:** en sık değişenler (haftalık maç günleri, format, varsayılan
  saha, ücret, IBAN) en üstte "Maç ve ödeme" bölümünde açık durur. Seyrek
  kullanılanlar (oyuncu sayfası, takım kurma, takım adları ve renkleri, mesaj
  şablonları, yedekleme, uygulama: dil, tema, sürüm) tek satırlık kapalı
  bölümlerdir; dokununca açılır, son açık/kapalı hâli o cihazda hatırlanır.
  Oyuncu listesi boşken (ilk kurulum) Yedekleme açık başlar.
- **Katılım günlüğü (Kural 1.4–1.6, 15.3):** kimin ne zaman kadroya ya da
  yedeğe yazıldığı, çıktığı, yedekten girdiği ve geç iptal ettiği saatiyle
  kaydedilir (etkinlikten sonra 90 gün saklanır); "Günlüğü paylaş" ile gruba
  gönderilir. Geç iptal bildiriminde **Haber saati** (kişi önceden haber
  verdiyse saatini yaz) ve **Geç iptal sayma** seçenekleri çıkar.
- **Borç dökümü ve sırayla hatırlatma (Kural 2.4):** Ödemeler'de her borçlunun
  yanında **Döküm**: hangi maçtan ne kadar, ödenenler ve toplam tek mesajda.
  **Sırayla hatırlat** bütün borçluları tek tek açar; her birine kısa
  hatırlatma ya da döküm gönderip sonrakine geçilir.
- **Panodan al:** metni WhatsApp'ta ya da banka uygulamasında kopyalayıp **WhatsApp
  listesini yapıştır** ya da **Banka bildirimini yapıştır**a dokununca uygulama panoya
  bakar: liste varsa liste önizlemesi, banka bildirimi varsa banka önizlemesi doğrudan
  açılır (hangi düğmeye dokunulduğu fark etmez; farklıysa bildirim söyler). Pano boşsa,
  izin verilmezse ya da metin tanınmazsa yapıştırma kutusu açılır. Android'de ilk seferde
  pano izni sorulur; iPhone'da her seferinde "Yapıştır" onayı çıkar.
- **Banka bildirimi (Kural 2.3):** Ödemeler → **Banka bildirimini yapıştır**;
  bankanın havale/FAST bildirimleri ya da hesap hareketleri yapıştırılınca
  tutar, tarih ve gönderen bulunur, kişiyle eşleştirilir. Önizlemede kontrol
  edip onaylarsın; ödemeler en eski borçtan başlayarak kapanır. Giden para ve
  daha önce işlenmiş bildirim atlanır. Metin saklanmaz; yalnızca elle
  eşlediğin gönderen adı o oyuncuya kaydedilir.
- **Disiplin kararı (Kural 9.3, 12.1):** ihlal kaydedilince ve disiplin
  kaydında **Kararı paylaş**: kişi, ihlal, kural maddesi ve kademeli yaptırım
  tek mesajda.
- **Karar bekleyenler (Kural 1.6, 2.4, 9.3):** iş listesinin altında, sınırı
  aşan oyuncular kendiliğinden önerilir: son 3 ayda 3 maçın payını geç ödeyen
  (maçtan 2 gün sonrası ya da hâlâ ödenmemiş; Kural 2.4) ve grubun oynanmış son
  5 etkinliğinde 2 kez habersiz gelmeyen (Kural 1.6, tekrarı 9.3 kademesinde).
  **Kaydı aç** disiplin penceresini kişi, ihlal, son etkinlik ve gerekçe dolu
  açar; yaptırımı pencere önerir, son söz organizatörün (Kural 12.1). Karar
  yazılınca o güne kadarki olaylar yeniden sayılmaz. **Geç** öneriyi bir ay
  gizler. Eşikler Ayarlar'dan değiştirilir ya da kapatılır; davet edilmeyen,
  çıkarılan ve pasif oyuncu önerilmez.
- **Takım dengesi (Kural 3.1–3.2):** Takımlar'da **Denge özeti**: iki takımın
  kişi sayısı, ortalama gücü, kalecileri, güç farkı ve geçen maçla tekrar oranı.
- **Kadro görseli (Kural 1.3, 1.4):** Etkinlik sekmesinde **Kadro görseli**:
  o etkinliğin kadrosu armalı, Predators renklerinde kare bir resim olarak
  hazırlanır (WhatsApp sohbette resmi kare keser; kare resim olduğu gibi görünür)
  (tarih, saat, saha, numaralı kadro, kaleci ve misafir etiketleri, boş yerler,
  yedek sırası, kesinleşme durumu). **Paylaş** resmi doğrudan WhatsApp'a
  gönderir, **İndir** galeriye kaydeder. Telefon, IBAN ve borç yazmaz. Kadro
  kesinleştikten sonra paylaşılınca iş listesinde kadro duyurusu yapılmış sayılır.
- **Maç afişi:** halı saha maçlarında Etkinlik sekmesinde **Maç afişi**: solda
  arma ve maçın günü, tarihi, saati, sahası; sağda gece ışıklı halı saha; sağ
  üstte "HALI SAHA VAR, MAÇ VAR, ÇARPIŞACAZ!". Kadrodan önce gruba atmak için;
  tarih ve gün maçtan geldiği için yanlış yazılamaz.
- **Takım görseli (Kural 3.3):** Takımlar sekmesinde **Takım görseli**: iki takım
  yelek renginde başlıklarla, numaralı oyuncular, kaleci ve misafir etiketleri.
  Seviye yazmaz. Paylaşınca iş listesinde takımlar duyurulmuş sayılır.
- **Kort sırası görseli (Kural 22.2):** tenis kort sırasında **Kort sırası görseli**:
  her tur saatiyle, kortlar, eşleşmeler (soyadsız), bekleyenler; biten maçlarda
  skor ve kazanan altınla. Kişi başı kort süresi ve bekleyen varsa "tek kısa set"
  notu altta. Tur çoksa satırlar sığacak kadar küçülür, sığmayanlar "+N tur daha"
  olarak yazılır.
- **Oyuncu sayfası:** yukarıdaki [Oyuncu sayfası](#oyuncu-sayfası) bölümü.

**Her şey**

- **Etkinlikler (Kısım 3):** "+ Yeni etkinlik" ile halı saha, paintball,
  airsoft, voleybol, ayak tenisi, masa tenisi, tenis, kıraathane ya da diğer etkinlik.
  Her türün kontenjanı, katılım kesinleşme süresi (Kural 15.3), hazırlık listesi
  (maske, krono, brifing, ön ödeme…), yönetmeliğin "önceden anlaşılır" dediği
  konular (Kural 3.5, 4.1, 6.2, 16.6, 17.5, 18.2, 19.1, 20.7, 21.4, 22.2–22.3…), brifing
  mesajı ve araç paylaşımı
  (yakıt/geçiş kişi başı, Kural 15.8) var.
- **Sonuçlar türe göre:** halı sahada maç saati (60 dk / 2×30, devre arası ve
  kaleci değişimi hatırlatması; "2 golde bir" anlaşıldıysa gol yiyen takıma
  kaleci değişimi hatırlatması, Kural 3.5), gol ve maçın oyuncusu; paintball/airsoft'ta
  raunt sayacı; voleybol, ayak tenisi ve masa tenisinde servis takipli
  skorbord (25-25-15, 2 fark, 11'lik oyunlar, 10-10 sonrası servis); tenis
  maçı canlı tutulur (Kural 22.3–22.7): sayıyı kazanan tarafa dokunulur, tabela
  15-30-40, beraberlik ve avantajı, oyunu, seti, 6-6'da 7 sayılık tie-break'i,
  kısa setleri (4 oyun) ve üçüncü set yerine 10 sayılık maç tie-break'ini kendisi
  sayar; servisi kimin hangi taraftan attığını (çiftlerde eşler sırayla), taraf
  değiştirme zamanını (tek sayılı oyunlardan sonra, tie-break'te 6 sayıda bir) ve
  maç/set/break sayısını gösterir, son sayı geri alınır. İstenirse set skorları maç
  bitince elle de girilir (6-4, 3-6, 7-6); kurala uymayan skor hangi set olduğu
  söylenerek geri çevrilir, süre biterse yarım set yazılıp kazanan elle seçilir;
  kıraathanede masa sonuçları ve tavla (mars 2 sayı).
- **Kura:** ayak tenisi tekli/çiftli/üçlü ve tenis çiftleri için dengeli
  takım kurası (tenis teklerinde kura yok, maç iki oyuncu seçilerek açılır), masa tenisi
  "kazanan kalır" sırası (üst üste sınır), kıraathane masa ve eş kurası
  (okey, 101, batak, king, pişti, tavla).
- **Turnuva (Kural 20.1):** masa tenisinde (tekler/çiftler) ve ayak tenisinde
  "Düzen: Turnuva" seçilince kurayla eleme tablosu kurulur; bay geçenler
  dengeli dağılır, eşleşmeye dokununca skor tabelası açılır, kazanan bir
  sonraki tura kendiliğinden çıkar, şampiyon ilan edilir ve tablo tek
  dokunuşla paylaşılır. Masa tenisi turnuvasında maçlar 5 oyunda 3 olur.
  Tenis turnuvası (Kural 22.2) teklerde katılımcılardan, çiftlerde kuradaki
  çiftlerden kurulur; maçlar tenis skor tabelasında anlaşılan formatla oynanır.
- **Tenis kort sırası (Kural 22.1–22.2):** "Düzen: Kort sırası" seçilince
  kort sayısı (1–4) ve kort süresine (1–3 saat) göre turlar çıkarılır; kort
  süresi bekleyenlerle eşit paylaşılır (önce en az oynayan ve en son bekleyen
  girer), eşleşmeler seviyeye göre dengelenir, aynı eş ve rakip tekrarı
  azaltılır. Tur sayısı seçilir (ör. 5 kişi 1 kortta: 5 tur × 24 dk, herkes 4
  tur oynar), her turun saati ve bekleyeni görünür. Bekleyen varsa maçlar tek
  kısa set (4 oyun, 4-4'te tie-break), yoksa anlaşılan format. Kort maçına
  dokununca skor tabelası açılır; sıra WhatsApp'a sonuçlarıyla paylaşılır.
  Kontenjanı aşan yedekler uyarıyla gösterilir.
- **Tenis mesajları (Kural 22.1–22.3):** davet ve kadro mesajında
  "🕒 Kort: 2 kort, 20:00–22:00" satırı (bitiş anlaşılan kort süresinden);
  takvim kaydı da o süre kadar. Çiftler kurası tek dokunuşla paylaşılır
  ("• Takım 1: Ali & Can"). Sonuç mesajında oynanan maçlar set skoru ve
  kazananla, turnuvada şampiyon, birden çok maç oynandıysa günün sıralaması
  (galibiyet, oyun averajı).
- **Puan cetveli (Kural 21.1–21.2):** kıraathanede her masa için el el puan;
  usul masada seçilir (101'de düşük, batak/king/pişti/puanlı okeyde yüksek
  toplam kazanır, okey 20'den başlar) ve el yazıldıktan sonra değişmez. Toplam
  ve önde olan anında görünür; "Masayı bitir" sonucu kaydeder.
- **Maç günü yardımcıları:** üç korner bir penaltı anlaşıldıysa korner serisi
  sayacı (Kural 7.6), ilk 15–20 dakikada 3+ fark olursa takas hatırlatması
  (3.4), sakatlananların kaydı ve bir sonraki etkinlikte hatırlatma (8.3, 15.6),
  her türe özel kapanış listesi (yelekler 3.3, soyunma odası 10.1, replikalar
  17.4, raket ve masa 20.8, hesap ve masa düzeni 21.7–21.8 …).
- **Disiplin (Bölüm 9, Ek tablo):** ihlal kaydı; yönetmeliğin öngördüğü yaptırım
  önerilir (1. uyarı → 2. bir maç ceza → 3. davet edilmez; kavga, replika,
  maske, alkol, zarar bedeli…). Bir maç ceza, o maç iptal edilir ya da silinirse
  sıradaki maça kayar. Etkinlik seçilmeden kaydedilen kavgada kişi o gün oynadığı
  maçtan silinmez, oyundan alınır (payını öder). Cezalı, uzaklaştırılmış ya da borçlu kişi
  listeye yazılırken sorulur; son söz organizatörün (Kural 12.1).
- **Duyurular:** uygulamaya geçiş (Kural 14.3), iptal (1.9; iptal edilmiş maçlar
  da seçilebilir), kural değişikliği (12.2) ve grup kuralları hatırlatması için
  hazır, düzenlenebilir metinler.
- **Kural kitabı güncellendi:** uygulama güncellenip KURALLAR.md'de bir madde
  değiştiyse, eklendiyse ya da çıkarıldıysa Kurallar ve Daha sayfalarının üstünde
  bir şerit, Duyurular'ın en üstünde bir kart çıkar ("Değişen maddeler: 2.4, 14.1").
  Duyur, değişen maddelerin yeni hâlini ve "duyurudan sonraki ilk maçtan geçerli"
  notunu (Kural 12.2) tek mesajda gönderir; paylaşınca ya da kopyalayınca kart kalkar,
  istenirse duyurmadan kapatılır. Kitabın son görülen hâli yalnızca cihazda tutulur
  (eşitlenmez); ilk açılışta sessizce kaydedilir.
- **Maç:** haftalık günlere göre ileriye 4 maç otomatik planlanır. Maç günü ya da
  saati değişince (ör. Salı/Perşembe 21:00 → Cuma 22:00) eski günlere açılmış, el
  sürülmemiş boş maçlar kendiliğinden kalkar; içine yazılan, rezerve edilen ya da
  taşınan maça dokunulmaz. Ayarlar'da format, saha ücreti ya da varsayılan saha
  değişince kadrosu henüz kesinleşmemiş maçlar da yeni değeri alır (maça özel
  girilen değer kalır). Katılım
  (Var / Belki / Yok / Geç iptal), yedek listesi, misafir (getiren kişiyle),
  "Geçen haftayı kopyala", "WhatsApp listesini yapıştır" (gruptaki dolu davet
  listesinden katılım tek seferde; önce önizlenir; listede başka bir günün tarihi yazıyorsa
  liste o günün açık maçına işlenir (önce aynı saat), o gün maç yoksa önizlemede **… maçı aç
  ve listeyi işle** ile listedeki tarih ve saatte açılır (geçmiş tarihe ya da oynanmış güne
  önerilmez); listedeki gün tarihe uymuyorsa ("20.12.2026 Cuma" aslında Pazar) tahmin
  edilmez, uyarılır; yeniden yapıştırılan listede adı olmayan "Var/Belki"ler önizlemenin
  başında **Listede artık yok** altında "Yok yaz" önerisiyle çıkar, kadro kesinleştiyse geç
  iptal sayılır ve yerine giren söylenir, Kural 1.5; liste kısmiyse kimse önerilmez, sabit
  oyuncu varsayılan olarak kalır), sabit oyuncular, saha haritası/yol tarifi/arama,
  "Sahayı rezerve ettim" ve hatırlatması (saha ve sonuç şeritleri yalnızca Etkinlik'te çıkar;
  diğer sayfaların üstünü kaplamaz), takvime ekleme (Google Takvim / .ics),
  gol ve maçın oyuncusu, habersiz gelmeyenler. Sonuç bölümü maç gününe kadar
  kapalı durur (sayfa kısalır; iptal ve silme her zaman görünür).
- **Toplu oyuncu ekleme:** her satıra bir isim; istenirse virgülle mevki ve seviye
  ("Ali Yılmaz, DOS, 4").
- **Maç sonu:** saati geçtiği hâlde bitirilmeyen maç için Etkinlik sekmesinin üstünde "Sonuç bekleniyor"
  uyarısı (tek dokunuşla sonuç bölümüne götürür). Gece yarısını geçse de saati yeni
  biten maç (başlangıçtan 6 saat boyunca) sonucu girilene kadar seçili kalır. Maç
  bitince Ödemeler o maçı açar; ertesi günlerde de sıradaki maçın kadrosu
  kesinleşene kadar ödemesi tamamlanmamış son maç açılır. Geçmiş maçlardan sonuç mesajı (skor, goller, maçın oyuncusu, tatlı
  iddiası) ve günü gelmemiş iptal edilmiş maçın duyurusu paylaşılır.
- **Kurallarla uyum:** kadro kesinleştikten sonra kadrodan çıkan ("Yok", "Belki"
  ya da "Var"ı kaldırarak) geç iptal sayılır; yerine yedekten biri girerse payı
  o öder (Kural 1.5), habersiz gelmeyen sonraki maçta sıranın sonuna (Kural 1.6),
  borçlu oyuncu yazılırken sorulur, toplu yazmada atlanır (Kural 2.4); ödemeyi
  sürekli geciktirme kararı için oyuncu kartında ve disiplin penceresinde son 3
  ayın ödeme düzeni (geç ödenen / hâlâ ödenmeyen maç; maçtan 2 gün sonrası geç
  sayılır, Kural 2.4), kaleciler ücretsiz (Kural 2.1),
  pay 5 ₺'ye yukarı yuvarlanır (Kural 2.2). İkisi de Ayarlar'dan kapatılabilir.
- **Misafir (Kural 1.8):** getiren, misafirinin ödemesinden ve davranışından
  sorumludur. Misafirin ödenmemiş payı getirenin borç engeline sayılır; hatırlatma
  getirene misafirin adıyla gider ("Misafir ödeme hatırlatması" şablonu). Önceki
  misafirler adıyla önerilir, getireni/seviyesi/mevkii gelir; eski gelişinden
  ödenmemiş payı ya da cezası varsa eklemeden önce sorulur. Misafire ihlal
  yazılınca getirene de kademeli 1.8 kaydı önerilir.
- **Mevkiler:** kaleci, defans, defansif orta saha (DOS), orta saha, ofansif orta
  saha (OOS), forvet. Takım kurarken savunma, orta saha (DOS, OS, OOS) ve hücum
  hatları dengelenir; DOS ve OOS da iki takıma dağıtılır. Sahada DOS orta saha
  hattının biraz gerisinde, OOS biraz önünde durur.
  Oyuncu eklerken mevki listeden, seviye 1–5 düğmelerinden seçilir (1 zayıf, 5 çok iyi).
- **Takımlar:** güç + mevki + kaleci dengeli otomatik kurma, elle kurma, sahada
  sürükle-bırak takas, oyuncuyu takıma kilitleme, "aynı takımda olsun/olmasın"
  kuralları, geçen maçın takımlarını tekrar etmeme, maç sonuçlarından performans
  puanı (Elo, senin verdiğin seviyeyle harmanlanır, kapatılabilir). Halı sahada
  iki takım eşit sayıda değilse (ör. 8–7) uyarı çıkar (Kural 4.2).
- **Kişi başı ücret:** saha ücreti ödeyenlere bölünür; kadro kesinleşene kadar tahmin
  kontenjana göre yapılır (az kişi yazılıyken şişmez). İstersen Ayarlar → **Sabit kişi başı
  ücret** (ör. 320 ₺): kaç kişi gelirse gelsin herkes bunu öder, fazla/eksik kasaya yazılır.
- **Ödemeler:** maç bazlı takip, muafiyet, kişi bazlı hesap defteri (kısmi
  ödeme, avans, iade), biriken borçlar, kişiye özel WhatsApp hatırlatma, aylık
  özet, organizatör giderleri (top, yelek, su) ve kasa durumu. Etkinliklerde
  kişiye ya da herkese eşit bölünen ek harcamalar (boya, mermi, masa; Kural 15.4).
- **Aylık özeti paylaş** (Ödemeler → Kasa, Kural 2.2): seçili ayın özeti gruba gider:
  oynanan maç ve etkinlik sayısı, sahaya ödenen, oyunculara düşen paylar ve paylardan
  artan (yuvarlama ya da sabit ücret), toplanan ödemeler, giderler kategori kategori
  (top, yelek, su) ve kasada kalan. Kişi adı, borç ve gider notları yazmaz; mesaj
  göndermeden önce düzenlenebilir.
- **Paylaşım:** davet, kadro, takım, brifing, maç sonucu, araç, iptal ve ödeme mesajları
  tek dokunuşla WhatsApp'a. Halı saha şablonları Ayarlar'dan düzenlenebilir;
  diğer etkinliklerin mesajları türüne göre hazır gelir. Takım adları ve yelek
  renkleri Ayarlar'dan seçilir.
- **Kısa liste biçimi:** Ayarlar → Mesaj şablonları → Davet → **Kısa liste biçimi
  (1-İsim)** davet şablonunu WhatsApp'ta elle tutulan kalıba çevirir:
  "18.12.2026 CUMA 22:00-23:00", "1-İsim" satırları, boş yerler ("14-"), yedekler,
  "14 kişi, kişi başı 320 ₺". Yer tutucular: `{tamtarih}` (gün.ay.yıl), `{bitis}`
  (bitiş saati), `{tireliliste}`; büyük harfle yazılan yer tutucu büyük harf yazar
  (`{GUN}` → CUMA). Davet bir kez gönderildikten sonra aynı düğme **Güncel listeyi
  paylaş** olur: "gelemiyorum" diyeni ✕ ile çıkarınca (haber saati o an kaydedilir,
  Kural 1.5) güncel liste tek dokunuşla gruba gider. Paylaşılan liste geri
  yapıştırılınca aynen okunur.
- **İstatistik:** oyuncu kartı (disiplin sicili dahil), sezon tablosu, en çok
  maça gelenler, gol krallığı, güvenilirlik puanı, etkinlik tablosu, tenis tablosu
  (maç, galibiyet, mağlubiyet, aldığı-verdiği set ve oyun; Kural 22.3). Oyuncu
  kartında tenis satırı.
- **Kurallar:** KURALLAR.md uygulamada kapak, kısımlar, altın kurallar,
  "Sıfır tolerans / Güvenlik" vurguları ve yaptırımlar tablosuyla; aranabilir,
  maddeler arası bağlantılı. Her bölüm yanındaki **Paylaş** ile bütün maddeleriyle
  (ör. 17, 17.1, 17.2 …) tek mesajda gider. Kapaktaki **Kural kitabını paylaş (PDF)**
  kitabın güncel PDF'ini (arma, İçindekiler, bütün bölümler, yaptırımlar tablosu)
  dosya olarak WhatsApp'a gönderir; dosya paylaşamayan tarayıcıda PDF indirilir. PDF uygulamayla birlikte önbelleğe alınır, internetsiz de gider.
  Doğrudan bağlantısı: <https://ataberksertbastr-tr34.github.io/halisaha/kurallar.pdf>.
  **Metin olarak paylaş** Predators tanıtımı, altın kurallar, bütün bölümler ve
  yaptırımlarla tüm kitabı tek mesajda gönderir.
- **Geri al:** silme, iptal, takım değişikliği gibi her işlemden sonra.
- Türkçe / İngilizce, açık (fildişi) / koyu (gece) tema; Predators renkleri
  (gece siyahı, altın, bordo, krem). Etkinlik sekmesinde armalı "maç günü"
  başlığı ve kadro doluluk çubuğu; diğer sayfalarda ince kulüp çubuğu ve
  sıradaki etkinlik rozeti. Ana ekrandan açılınca armalı açılış ekranı
  (uygulama hazır olunca kalkar).
- **Akıcı geçişler:** sekme ve sayfa değişince yeni sayfa kısa bir kaymayla gelir
  (sağdaki sekmeye sağdan, geri dönüşte soldan); sekme çubuğundaki altın çizgi
  yeni sekmeye kayar; alt pencereler kayarak açılıp kapanır; düğmeler basınca
  hafifçe içe göçer (iPhone'da da). Telefonda "Hareketi azalt" açıksa animasyon yok.
- **Titreşim:** kura ve takım kurma, skor, ödeme alma, maçı bitirme ve "Emin misin?"
  onayında kısa titreşim (Android; iPhone'da iOS 18 ve sonrası). Ayarlar → Uygulama →
  "Dokunuşta titreşim" ile o cihazda kapatılır.

---

## 6. Geliştirici notları

Organizatörün bu bölümle işi yok; test, derleme ve yayın GitHub Actions'ta
otomatik çalışır.

**Teknoloji:** Vite + TypeScript. Veriler IndexedDB'de; service worker tüm
dosyaları önbelleğe alır. Tek çalışma zamanı bağımlılığı Firebase Auth'tur
(`firebase`); yalnızca giriş yapılmış ya da giriş istenen cihazda, ayrı bir
dosya olarak sonradan yüklenir. Firestore'a SDK'sız REST ile erişilir
(`src/sync/firestore.ts`). Yönlendirme hash
tabanlıdır (`#/match`, `#/rules/2.3`), GitHub Pages'te ek ayar gerekmez; taban yol
görelidir (`base: "./"`), `/halisaha/` altında da özel alan adında da çalışır.

```bash
npm ci            # bağımlılıklar
npm run dev       # geliştirme sunucusu
npm run typecheck # TypeScript kontrolü
npm test          # birim testleri (Vitest)
npm run build     # dist/ (service worker dahil)
npm run e2e       # uçtan uca testler (Playwright, derlenmiş uygulama üzerinde)

# Eşitleme testleri: Firebase emülatörleri (Java 21 gerekir)
npm run build:emu
npx firebase-tools emulators:exec --only auth,firestore --project demo-halisaha \
  "npm run test:emu && npm run e2e:sync"
```

**Klasörler**

| Yol | İçerik |
|---|---|
| `src/domain/` | Saf iş mantığı: kadro, pay/borç, hesap defteri, takım kurma, Elo, planlama, takvim, şablonlar, kurallar, şema ve migration; etkinlik türleri (`kinds.ts`), skor motoru (`scoring.ts`), kura ve sıra (`draw.ts`), turnuva tablosu (`bracket.ts`), tenis kort sırası (`courtplan.ts`), puan cetveli (`sheet.ts`), araçlar (`cars.ts`), disiplin (`discipline.ts`), takım görünümü (`teamstyle.ts`), katılım günlüğü (`attlog.ts`), iş listesi (`todo.ts`), organizatör hatırlatmaları (`reminders.ts`), banka bildirimi (`bank.ts`), oyuncu sayfası verisi (`pubpage.ts`), görsel içerikleri (`squadcard.ts`, `matchcards.ts`; çizimler `src/ui/squadImage.ts`, `teamImage.ts`, `posterImage.ts`, `planImage.ts`, ortak araçlar `imgkit.ts`) |
| `src/data/` | IndexedDB, otomatik yerel sürümler, yedek dosyası |
| `src/sync/` | Cihazlar arası eşitleme: üç yönlü birleştirme (`merge.ts`), eşitleme motoru (`engine.ts`), Firestore REST (`firestore.ts`), bulut belgesi (`envelope.ts`), Firebase girişi (`auth.ts`), yapılandırma (`config.ts`) |
| `src/ui/` | Görünümler, alt sayfalar, saha çizimi ve sürükle-bırak |
| `src/app/` | Durum (Geri al dahil), eylemler, yönlendirme |
| `durum.html`, `src/pub/` | Oyuncu sayfası (salt okunur, uygulamadan bağımsız küçük sayfa) |
| `src/sw.ts`, `scripts/vite-plugin-sw.ts` | Service worker ve önbellek listesi |
| `legacy/index.html` | Eski uygulama (yalnızca uyumluluk testleri için, yayınlanmaz) |
| `tests/`, `e2e/` | Vitest ve Playwright testleri, uydurma isimli fikstürler |

**Veri şeması:** Güncel sürüm `src/domain/schema.ts` → `SCHEMA_VERSION`. Şema
değişirse sürüm artar, `src/domain/migrate.ts`'e adım ve test eklenir. Eski
uygulamanın v1/v2 yedekleri `tests/migrate.test.ts` ve
`e2e/legacy-compat.spec.ts` ile sürekli doğrulanır (ikincisi eski uygulamayı
gerçek tarayıcıda kullanıp yedeğini yeni uygulamaya yükler).

**Eşitleme nasıl çalışır:** Firestore'da hesap başına tek belge
(`users/{uid}/halisaha/state`, gzip + base64). Her cihaz buluttakiyle en son
anlaştığı hâli ("taban") saklar; bulut değiştiyse taban–cihaz–bulut üç yönlü
birleştirilir (kayıtlar `id` ile, alanlar tek tek; silme ile düzenleme çakışırsa
düzenleme korunur). Yazmalar ön koşulludur (`updateTime`); araya başka cihaz
girerse yeniden okunur. Uygulama açıkken 30 sn'de bir kontrol edilir; cihazda
gönderilecek değişiklik yoksa önce yalnızca belgenin `updateTime`'ı istenir
(maskeli okuma, ~360 bayt), belge ancak bulut değiştiyse tam indirilir.
Otomatik planlanan maçların kimliği tarih/saatten
türetilir, iki cihaz aynı maçı ayrı ayrı oluşturmaz.

**Oyuncu sayfası nasıl çalışır:** Sayfa açıkken her değişiklikten 3 sn sonra
yalnızca paylaşılabilir alanlardan oluşan bir anlık görüntü (`pubpage.ts`)
`pub/{rastgele kimlik}` belgesine yazılır; içerik aynıysa gönderilmez.
Kurallar: herkes kimliğini bildiği belgeyi okuyabilir ama listeleyemez;
yalnızca sahibi yazar ve siler, alanlar ve boyut sınırlıdır
(`tests/emulator/firestore.emu.test.ts`).

**Dokunuş bütçesi:** `e2e/taps.spec.ts` haftalık akışın (davet, kadro, takım,
sonuç, ödeme) kaç dokunuş sürdüğünü ölçer ve bütçeyi aşarsa düşer.
`TAPS_MEASURE=1` ile yalnızca ölçüp yazar.

**Kuralları güncellemek:** üç dosya birlikte değişir:
1. `KURALLAR.md`: uygulamanın Kurallar sayfası buradan okunur.
2. `kurallar/Hali_Saha_ve_Etkinlik_Kurallari.docx`: paylaşılan PDF'in Word kaynağı
   (arma, kapak, İçindekiler bağlantıları); aynı değişiklik buna da işlenir.
3. `scripts/kurallar-pdf.sh` (LibreOffice gerekir) Word dosyasından
   `public/kurallar.pdf`'i üretir ve iki dosyanın özetini `kurallar/pdf.sha256`'ya yazar.

`tests/rulebook.test.ts` Word dosyasındaki her maddeyi, bölüm başlığını,
İçindekiler satırını, altın kuralı ve yaptırımı KURALLAR.md ile karşılaştırır ve
PDF'in güncel Word dosyasından üretildiğini denetler; biri unutulursa CI düşer.
Uygulama bir sonraki yayında güncellenir.

**Yayın:** `main`'e her merge'de `.github/workflows/ci.yml` testleri çalıştırır
ve geçerse GitHub Pages'e yayınlar. İlk seferde depo ayarlarında
**Settings → Pages → Source: GitHub Actions** seçilmelidir. Yayın yalnızca dış
ağa bağlı olmayan testleri bekler. Gerçek Google'a bağlanan "Google ile giriş"
testleri ayrı bir işte çalışır (bir kez yeniden denenir); kırmızıysa PR'da
görünür ama yayını durdurmaz. Testler her pazartesi de kendiliğinden çalışır;
bozulan bir şey varsa GitHub e-postayla haber verir.

**Arma ve ikonlar:** `brand/predators-crest.png` kaynak; ikonlar
`scripts/make-icons.ts` ile üretilir, üst bölümdeki arma `public/brand/crest.webp`.

**Fontlar:** Barlow ve Barlow Condensed (SIL Open Font License 1.1,
`src/assets/fonts/OFL.txt`) uygulamaya gömülüdür. Beş kalınlığın ve Türkçe
harf dosyalarının (latin-ext) hepsi HTML'de ön yüklenir; ilk ekran fontlar
hazır olunca çizilir (`src/ui/fonts.ts`, ağ yavaşsa en fazla 0,5 sn beklenir),
yazı yedek fonttan Barlow'a atlamaz. Canlı değişen sayaç ve tutarlar eşit
genişlikli rakamla yazılır (`tabular-nums`). Yeni bir kalınlık eklenirse
`fonts.css` ile `src/ui/fonts.ts` birlikte güncellenir (`e2e/fonts.spec.ts`).

**Okunurluk:** yazılar iki temada da en az 4,5:1 kontrastla okunur (WCAG AA).
`e2e/contrast.spec.ts` mevki etiketlerini, para renklerini (`.gain`/`.loss`;
mevki etiketinin `.pos` sınıfıyla karışmasın), ipucu yazısını (`--ph`), "Muaf
tut" düğmesini ve sekme adlarını ölçer. Yeni bir soluk renk eklenirse oraya da
eklenir. Boş ekranlar `emptyState()` ile kurulur: ikon, kısa açıklama, tek bir
sonraki adım. 360 px'te iki temada hiçbir sayfada yazı "…" ile kesilmez
(`e2e/fit.spec.ts`); oyuncu satırındaki "borçlu" gibi etiketler sığmazsa alt
satıra iner. Yeni bir düğme ya da etiket eklenince bu test kısaltma gerekip
gerekmediğini söyler.
