# RentPos ve Payinall kurulumu

Kod, yerel taklit sunucu ve örnek yanıtlarla sınandı. Payinall test ortamıyla uyumluluk henüz doğrulanmadı. Gerçek tahsilat ve fiyat gönderimi yapılmadı. Ana bayi adına alt bayi için sabit tutarlı link oluşturulabildiği iş gereksinimi olarak teyit edildi. Rehberin [metin görünümündeki](https://r.jina.ai/https://posdeveloper.payinall.com/) link örneği yalnızca merchantId, secretKey ve backrefUrl alanlarını gösteriyor. Özel alan adlarını tahmin ederek canlıya geçmeyin.

## Kurulum

1. Node.js 24 ile npm ci, npm test, npm run lint ve npm run build çalıştırın. npm test ağ erişimi kullanmadan geçici bir SQLite dosyasıyla çalışır. Önce PANEL.md içindeki kullanıcı kurulumunu tamamlayın.
2. .env.example alanlarını sunucudaki gizli ayarlara taşıyın. APP_URL dışarıdan erişilebilir HTTPS kök adresidir. Her test, canlı ve ana bayi hesabı için ayrı RENTPOS_DIR kullanın. Aynı veritabanının ortam ve ana hesap değiştirmesine karşı kontrol vardır.
3. PAYINALL_MODE başlangıçta off kalır. test için payinallpostestapi.erpapay.com, live için payinallposapi.erpapay.com kullanılır. PAYINALL_MAIN_ID ile PAYINALL_SECRET ana bayi bilgileridir. Entegratör kimliği veya anahtarı farklıysa PAYINALL_INTEGRATOR_ID ve PAYINALL_INTEGRATOR_SECRET ayrıca tanımlanır. Bu değerler yalnızca sunucuya verilmelidir.
4. Payinall'dan hesap için geçerli sabit tutarlı link istek ve yanıt örneği ile aynı ödemenin virtualPos.list rapor satırını isteyin. Test kart bilgileri ve anahtarlar paylaşılmamalıdır. POST JSON, TRY ödeme, alt bayi kimliği, doğrulama yöntemi ve zaman dilimini teyit edin.
5. PAYINALL_LINK_SUB_FIELD alt bayi kimliğinin, PAYINALL_LINK_AMOUNT_FIELD sabit tutarın JSON anahtar adıdır. PAYINALL_LINK_UNIT ile PAYINALL_REPORT_UNIT ayrı ayrı TRY veya kurus olmalıdır. Tutar sayısal gönderilir. Rapor para birimi yoksa yalnızca TRY sözleşmesi varsayılır. İstek ve raporda farklı bir yapı gerekiyorsa lib/payinall.ts uyarlanmalıdır.
6. En az bir bağlama yolu gerekir. PAYINALL_LINK_REF_FIELD, raporun TransactionId alanına aynen yansıtılan istekteki referans anahtarıdır. PAYINALL_REPORT_LINK_FIELD, raporda createpaylink yanıtındaki linkId değerini taşıyan alanın adıdır. Desteklenmeyen alanı boş bırakın. PAYINALL_CHECKOUT_HOST yalnızca doğrulanmış ödeme sayfası sunucu adıdır. Testte farklıysa değiştirin.
7. Payinall tarafında sunucunun sabit çıkış IP adresini ve gerekiyorsa dönüş adresini izin listesine ekletin. Canlıya geçmeden önce test hesabında iki ayrı alt bayiyle aşağıdaki kontrolleri tamamlayın.

## İşletim

- Süper admin olarak Tahsilat → Alt bayileri güncelle ile /api/payorder/listAllMerchantInfo çağrılır. Yalnızca etkin, genel TRY T+1 sanal POS fiyatı görünen firmalar seçilebilir. Müşteri detayında doğru firmayı kontrol edip eşleştirin. Firma adıyla otomatik bağ kurulmaz. Eşleşmeler bire birdir. Yeni alt bayi Payinall'da açılmalıdır. RentPos müşteri onayı sağlayıcıya kimlik veya başvuru evrakı göndermez.
- Tahsilat ekranında müşteri kendi hesabıyla, süper admin seçtiği müşteri adına link oluşturabilir. Pasif ve salt okunur hesaplara tahsilat açılmaz. /api/payorderlink/createpaylink çağrısı sonrası link kopyalanabilir veya açılabilir. Açıklama panel içinde kalır. Zaman aşımında yeni link oluşturmadan önce Payinall kayıtlarını kontrol edin. Aynı form gönderiminin tekrarı yeni link üretmez. Yerel olarak linki gizlemek sağlayıcı linkini iptal etmez.
- GET veya POST /api/payinall/return/{ref} yalnızca dönüşü kaydeder. İstemciden gelen başarı alanı dikkate alınmaz. Admin en fazla 31 günlük aralık seçerek /api/payorder/listAllMerchantPayorder üzerinden satışları getirir. Raporun MerchantId alanı eşleştirilen alt bayinin kimliği kabul edilir. Gelen satışlar, dışarıdan başlatılanlar dahil, işlem listesine eklenir. Bağlantı ancak referans veya link kimliği ile bayi ve tutar uyuştuğunda ödendi sayılır. Başarısız deneme, linkin tekrar kullanılamayacağı anlamına gelmez. İade ve iptal aktarımı bu sürüme dahil değildir.
- Otomatik eşitleme için en az 32 karakterli rastgele PAYINALL_SYNC_TOKEN belirleyin. Güvenli zamanlayıcıdan POST /api/payinall/sync isteğini Authorization başlığında Bearer ve bu anahtarla çağırın. Tarama UTC olarak iki gün öncesinden yarına kadardır. Zamanlayıcı kurulmadıysa manuel eşitleme gerekir. count yeni veya değişen satışların, skipped kapsam dışı veya eşleşmeyen kayıtların sayısıdır. Özetleri sağlayıcı raporuyla karşılaştırın.

## Taksit fiyatları

Maliyet sözleşmeden elle girilir. Satış oranı maliyetten düşük olamaz. 1–12 satır birlikte kaydedilir, yüzde değerleri dört ondalığa kadar desteklenir. Puan farkı tahmini brüt marjdır. Muhasebeleşmiş gelir değildir. Eski yerel komisyon notu ayrı tutulur. Müşteri yalnızca sağlayıcıdan alınan satış tarifesini görür.

Komisyon izni olan personel taslak hazırlayabilir. Yayın sadece süper admin için canlı ortamda açıktır. PAYINALL_MAIN_UUID ile müşteri detayındaki alt bayi UUID bilgisi ve fiyat yetkisi gereklidir. Rehberde fiyat servisi için sadece canlı adres verilmiştir. Kaydedilen sürümü kontrol edin. Yayın özel kart ve banka fiyatlarını kaldırabilir. PUT /api/integrations/submerchants/{uuid}/sale-prices/next-day çağrısı zaman damgası, imza ve taslağa özel tekrarlı işlem anahtarı kullanır. Belirsiz sonuçta önce uzaktaki fiyatları yenileyin. Aynı istek için yeni taslak oluşturmayın.

## Kabul kontrolleri

İki ayrı firma, tutarın kuruşa çevrilmesi, yanlış kullanıcı erişimi, ödeme sayfasındaki gerçek tutar ve firma, tekrarlı form ve bildirim, başarısız deneme, ödeme sonrası tarayıcının kapanması, gecikmiş rapor, farklı tutar ve para birimi, aynı satışın tekrar gelmesi ve fiyat yetkisini doğrulayın. İlk canlı yayından önce sağlayıcıyla kimlik ve rapor alanlarını, ana bayi maliyetlerini ve özel fiyat etkisini karşılaştırın.

[Servisler](https://posdeveloper.payinall.com/#services) · [API](https://posdeveloper.payinall.com/#about) · [Entegratör](https://posdeveloper.payinall.com/#entegrator) · [Alt bayi](https://posdeveloper.payinall.com/#submerchant) · [Kodlar](https://posdeveloper.payinall.com/#kodlar) · [Satış fiyatı](https://posdeveloper.payinall.com/#alt-bayi-satis-fiyati)
