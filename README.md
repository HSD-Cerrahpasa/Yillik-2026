# 📒 Yıllık 2026

Arkadaşlarınla oda kurup birbirinize **not** yazdığınız ve **yılın ödüllerini oyladığınız** bir site.
Her şey açılış zamanına (varsayılan: 1 Ocak 2027 00:00) kadar kilitli kalır. Sonra herkes kendi
yıllığını görür ve PDF olarak indirir.

## Nasıl çalışıyor?

| Özellik | Kural |
|---|---|
| Oda | Giriş yapan herkes kendi odasını kurabilir. Davet linkiyle katılınır. |
| Notlar | Sadece alıcı okuyabilir, o da açılıştan sonra. Yazan kişi kendi notunu görür ve açılışa kadar silebilir. Fotoğraf eklenebilir. Notlar anonim değildir. |
| Bekleyen notlar | Notun içeriği görünmez ama kişinin yanında "✉ 3" gibi bir sayaç çıkar. |
| Oylama | Herkes soru ekleyebilir. Seçenekler odadaki herkestir (kendine de oy verebilirsin), istenirse yeni cevap da eklenebilir. |
| Oy sonuçları | Herkes oy verince **ya da** açılışta açılır. Oylama bittikten sonra odaya katılan kişi sonuçları ancak kendi oyunu verince görür. Kimin neye oy verdiği görünür. |
| Moderasyon | Soruları ve sonradan eklenen seçenekleri sadece oda kurucusu silebilir. |
| 🎄 Ağaç | Kilitli değil, herkes anında görür. Süs olarak çizim, resim (yuvarlak kesilebilir) ya da hazır süs asılır. Süsü ekleyen kişi ve kurucu süsü taşıyabilir, büyütüp küçültebilir ve kaldırabilir. Ağaç yıllık PDF'ine de girer. |
| Oda ayarları | Kurucu açılış zamanını değiştirebilir ve odayı silebilir. |
| Yıllığım | Açılıştan sonra: sana yazılan notlar, kazandığın ödüller ve tüm oylamalar. "PDF olarak indir" ile kaydedilir. |

Bu kuralların hepsi `firestore.rules` dosyasında **sunucu tarafında** uygulanır. Yani biri tarayıcıda
F12'yi açsa bile başkasının notunu okuyamaz.

> Fotoğraflar Firebase Storage'a değil, tarayıcıda küçültülüp (en fazla ~650 KB JPEG) notun içine
> kaydediliyor. Storage artık kredi kartı isteyen Blaze planına bağlı olduğu için böylesi daha kolay;
> ücretsiz **Spark** planı yeterli.

## Kurulum (bir kerelik, ~15 dk)

1. **Firebase projesi oluştur:** <https://console.firebase.google.com> → "Proje ekle". Analytics gerekmez.
2. **Web uygulaması ekle:** Proje ayarları → "Uygulamalarınız" → `</>` simgesi. Çıkan `firebaseConfig`
   değerlerini `public/js/firebase-config.js` dosyasına yapıştır.
3. **Google ile girişi aç:** Build → Authentication → "Başlayın" → Sign-in method → **Google** → Etkinleştir.
4. **Firestore'u aç:** Build → Firestore Database → "Veritabanı oluştur" → konum olarak
   `eur3 (europe-west)` → **production mode**.
5. `.firebaserc` dosyasındaki `PROJE-ID` yerine kendi proje kimliğini yaz.
6. Terminalde (proje klasöründe):
   ```bash
   npm install -g firebase-tools
   firebase login
   firebase deploy --only firestore:rules
   ```

## Çalıştırma

**Kendi bilgisayarında denemek için:**
```bash
firebase serve --only hosting
```
Sonra <http://localhost:5000> adresini aç. VS Code'daki Live Server eklentisi de olur, yeter ki
`public` klasörünü sunsun. Dosyayı çift tıklayıp açınca çalışmaz, çünkü modüller bir sunucu ister.

**İnternete koymak (arkadaşlarına link atmak) için:**
```bash
firebase deploy
```
Site `https://PROJE-ID.web.app` adresinde yayına girer. Oda sayfasındaki "🔗 Davet linkini kopyala"
düğmesiyle linki gönder.

> İpucu: Kuralları denemek için açılış zamanı birkaç dakika sonrası olan bir test odası kur.
> İkinci bir Google hesabıyla (ya da gizli pencerede) katılıp birbirinize not yazın, kilidin açılmasını izleyin.

## Veri yapısı

```
rooms/{roomId}                     name, ownerUid, members[], revealAt, createdAt
  members/{uid}                    name, photoURL, joinedAt
  notes/{noteId}                   fromUid, toUid, text, photo, createdAt
  marks/{noteId}                   toUid      ← sadece sayaç için, içerik yok
  ornaments/{id}                   ownerUid, kind (draw | image | sticker), src, x, y, size, createdAt
  questions/{qId}                  text, authorUid, customOptions[], voters[], done, createdAt
    votes/{uid}                    kind ("m" = kişi, "c" = eklenen cevap), value, createdAt
```

## Dosyalar

```
public/index.html            sayfa iskeleti
public/css/style.css         tasarım + PDF (yazdırma) görünümü
public/js/app.js             tüm uygulama (giriş, odalar, notlar, oylama, yıllık)
public/js/firebase-config.js senin Firebase ayarların
firestore.rules              güvenlik kuralları (asıl gizlilik burada)
firebase.json / .firebaserc  Firebase CLI ayarları
```

## Sıradaki fikirler

- [ ] Açılış anı animasyonu (konfeti, kapak açılması)
- [ ] Notu silmek yerine düzenleyebilmek
- [ ] Odaya tema/kapak rengi seçme
