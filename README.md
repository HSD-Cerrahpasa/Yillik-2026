# 📒 Yıllık 2026

**🔗 Siteye git: [yillik-2026-b842f.web.app](https://yillik-2026-b842f.web.app)**

Arkadaşlarınla bir oda kurup birbirinize **not** yazdığınız, **yılın ödüllerini oyladığınız** ve hep
birlikte bir **yılbaşı ağacı** süslediğiniz bir site. Notlar ve oy sonuçları yılbaşı gecesine kadar
kilitli kalır. Açılışta herkes kendi yıllığını görür ve PDF olarak indirip saklar.

## Nasıl kullanılır?

1. Google hesabınla giriş yap.
2. Bir oda kur ve açılış zamanını seç (varsayılan: 1 Ocak 00:00).
3. **🔗 Davet linkini kopyala** ile linki arkadaşlarına gönder.
4. Birbirinize not yazın, soru ekleyip oy verin, ağaca süs asın.
5. Açılış anında notlar ve sonuçlar açılır. **📒 Yıllığım** sekmesinden PDF'ini indir.

## Özellikler

### ✉ Notlar
- Notu sadece yazıldığı kişi okuyabilir, o da açılış zamanında.
- Notlar isimlidir, kimin yazdığını bilerek okursun. Fotoğraf da eklenebilir.
- Açılışa kadar kişilerin yanında kaç not beklediği görünür, notun içeriği görünmez.
- Açılışa kadar yazdığın notu silebilirsin.

### 🏆 Oylama
- Herkes soru ekleyebilir ("Yılın en çok geç kalanı kim?" gibi).
- Seçenekler odadaki herkestir, kendine de oy verebilirsin. Soruya yeni cevap da eklenebilir.
- Sonuçlar herkes oy verince **ya da** açılışta açılır. Kimin neye oy verdiği görünür.
- Oylama bittikten sonra odaya katılan kişi sonuçları ancak kendi oyunu verince görür.

### 🎄 Ağaç
- Başta boş bir ağaç var, herkes üstüne ya da etrafına süs asar.
- Süs olarak kendi çizimini (telefonda parmakla), bir resmi (yuvarlak süs topu gibi kesilebilir) ya da hazır süsleri kullanabilirsin.
- Süse dokununca kimin eklediği görünür. Kendi süslerini taşıyabilir, büyütüp küçültebilir ve kaldırabilirsin.
- Ağaç kilitli değil, herkes anında görür.

### 📒 Yıllığım
- Açılıştan sonra sana yazılan notlar, kazandığın ödüller, ağacınız ve tüm oylamalar tek bir sayfada.
- **PDF olarak indir** ile kalıcı olarak saklanır.

### ⚙️ Oda kurucusu
- Açılış zamanını değiştirebilir ve odayı silebilir.
- Soruları, eklenen cevapları ve ağaçtaki süsleri kaldırabilir.

## Gizlilik

Kilitler sadece ekranda değil, veritabanının kendi güvenlik kurallarında
([`firestore.rules`](firestore.rules)) uygulanıyor. Yani tarayıcıda F12'yi açan biri de başkasının
notunu ya da açılmamış oy sonuçlarını okuyamaz.

> Not: Kurallar kullanıcıları birbirinden korur. Proje yöneticileri ise Firebase konsolundan veritabanına
> teknik olarak erişebilir. Bu yüzden sitede hassas bilgi paylaşmayın.

## Kullanılan teknolojiler

- **HTML, CSS, JavaScript** (framework yok, ES modülleri)
- **Firebase Authentication** (Google ile giriş)
- **Cloud Firestore** (canlı veri + güvenlik kuralları)
- **Firebase Hosting**

Fotoğraflar ve çizimler tarayıcıda küçültülüp doğrudan Firestore'a kaydediliyor, Firebase Storage
kullanılmıyor.

<details>
<summary>Veri yapısı</summary>

```
rooms/{roomId}                     name, ownerUid, members[], revealAt, createdAt
  members/{uid}                    name, photoURL, joinedAt
  notes/{noteId}                   fromUid, toUid, text, photo, createdAt
  marks/{noteId}                   toUid      ← sadece "kaç not bekliyor" sayacı için
  ornaments/{id}                   ownerUid, kind (draw | image | sticker), src, x, y, size, createdAt
  questions/{qId}                  text, authorUid, customOptions[], voters[], done, createdAt
    votes/{uid}                    kind ("m" = kişi, "c" = eklenen cevap), value, createdAt
```
</details>

---

Nisa Nur Şafak tarafından **HSD Cerrahpaşa** için, 2026 yılbaşına özel yapıldı 🎄
