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
- GET veya POST /api/payinall/return/{ref} yalnızca dönüşü kaydeder. İstemciden gelen başarı alanı dikkate alınmaz. Admin en fazla 31 günlük aralık seçerek /api/payorder/listAllMerchantPayorder üzerinden satışları getirir. Raporun MerchantId alanı eşleştirilen alt bayinin kimliği kabul edilir. Gelen satışlar, dışarıdan başlatılanlar dahil, işlem listesine eklenir. Bağlantı ancak referans veya link kimliği ile bayi ve tutar uyuştuğunda ödendi sayılır. Başarısız deneme, linkin tekrar kullanılamayacağı anlamına gelmez. Payinall panelinden başlatılan iptal ve iadeler bu rapordan otomatik içeri alınmaz.
- Otomatik eşitleme için en az 32 karakterli rastgele PAYINALL_SYNC_TOKEN belirleyin. Güvenli zamanlayıcıdan POST /api/payinall/sync isteğini Authorization başlığında Bearer ve bu anahtarla çağırın. Tarama UTC olarak iki gün öncesinden yarına kadardır. Zamanlayıcı kurulmadıysa manuel eşitleme gerekir. count yeni veya değişen satışların, skipped kapsam dışı veya eşleşmeyen kayıtların sayısıdır. Özetleri sağlayıcı raporuyla karşılaştırın.

## Taksit fiyatları

Maliyet sözleşmeden elle girilir. Satış oranı maliyetten düşük olamaz. 1–12 satır birlikte kaydedilir, yüzde değerleri dört ondalığa kadar desteklenir. Puan farkı tahmini brüt marjdır. Muhasebeleşmiş gelir değildir. Eski yerel komisyon notu ayrı tutulur. Müşteri yalnızca sağlayıcıdan alınan satış tarifesini görür.

Komisyon izni olan personel taslak hazırlayabilir. Yayın sadece süper admin için canlı ortamda açıktır. PAYINALL_MAIN_UUID ile müşteri detayındaki alt bayi UUID bilgisi ve fiyat yetkisi gereklidir. Rehberde fiyat servisi için sadece canlı adres verilmiştir. Kaydedilen sürümü kontrol edin. Yayın özel kart ve banka fiyatlarını kaldırabilir. PUT /api/integrations/submerchants/{uuid}/sale-prices/next-day çağrısı zaman damgası, imza ve taslağa özel tekrarlı işlem anahtarı kullanır. Belirsiz sonuçta önce uzaktaki fiyatları yenileyin. Aynı istek için yeni taslak oluşturmayın.

## Kabul kontrolleri

İki ayrı firma, tutarın kuruşa çevrilmesi, yanlış kullanıcı erişimi, ödeme sayfasındaki gerçek tutar ve firma, tekrarlı form ve bildirim, başarısız deneme, ödeme sonrası tarayıcının kapanması, gecikmiş rapor, farklı tutar ve para birimi, aynı satışın tekrar gelmesi ve fiyat yetkisini doğrulayın. İlk canlı yayından önce sağlayıcıyla kimlik ve rapor alanlarını, ana bayi maliyetlerini ve özel fiyat etkisini karşılaştırın.

[Servisler](https://posdeveloper.payinall.com/#services) · [API](https://posdeveloper.payinall.com/#about) · [Entegratör](https://posdeveloper.payinall.com/#entegrator) · [Alt bayi](https://posdeveloper.payinall.com/#submerchant) · [Kodlar](https://posdeveloper.payinall.com/#kodlar) · [Satış fiyatı](https://posdeveloper.payinall.com/#alt-bayi-satis-fiyati)

## Mevcut Payinall müşterilerini taşıma

1. Süper admin ile /panel/aktarim sayfasında **Bayileri getir** seçeneğini kullanın. /api/payorder/listAllMerchantInfo kaynağından gelen, genel TRY T+1 Sanal POS fiyatı bulunan ve henüz bağlanmamış bayiler gösterilir. Önceden açılmış RentPos hesaplarını /panel/musteriler ekranındaki müşteri detayı üzerinden bağlayın.
2. /api/submerchants/listSubMerchants yanıtında PAYINALL_CONTACT_ID_FIELD alanı, firma listesindeki merchantId ile tam olarak aynı değeri taşıyorsa ad, e-posta ve telefon önerilir. Varsayılan alan merchantId değeridir. Rehberdeki örnek ortak kimlik içermediği için gerçek yanıtı doğrulayın. Kimlik boş veya tekrarlıysa otomatik isim eşleştirmesi yapılmaz. IBAN, kimlik numarası ve eski parolalar aktarılmaz.
3. Eksikleri elle veya /rentpos-aktarim.csv başlıklarına uygun UTF-8 dosyayla tamamlayın. Noktalı virgül ve virgül desteklenir. Telefon boş bırakılabilir. CSV tarayıcıda okunur ve sadece mevcut bayi kimliğiyle eşleşen satırları doldurur. Firma adını ve e-postanın doğru yetkiliye ait olduğunu bağımsız doğrulayın. Bir hesabı yalnızca bir bayiye bağlayın.
4. En fazla 50 satırı seçip onaylayın. Bir satırda çakışma olursa tüm seçim geri alınır. Yeni hesaplar yeniden başvuru yapmaz. İlk parola bilinmeyen rastgele bir değerdir. Otomatik davet gönderilmez. SMTP ve APP_URL ayarlarını test ettikten sonra müşteriyi /sifre adresine yönlendirin. Payinall hesabı ve erişimleri değişmez.
5. Tahsilat ekranında en fazla 31 günlük dönemler halinde satışları eşitleyin. İlk olarak bir pilot müşterinin işlem sayısı ve toplamını Payinall ile karşılaştırın. İade ve iptaller dahil değildir.
6. Ödeme al seçeneği oluşturulan Payinall adresine yönlendirir. Ödeme linki oluştur seçeneği kullanıcıyı RentPos içinde tutar. Ödeyenin ad ve soyadı girilirse açıklamayla birlikte yerel talep kaydına yazılır. Kart verisi alınmaz. Komisyon müşteriye otomatik eklenmez.

## Etkileşimli yerel kurulum

Node.js 24 ile proje dizininde `npm ci` sonrasında `npm run payinall:setup` çalıştırın. İlk bağlantı için Test seçin ve o ortama ait ana bayi kimliği ile gizli anahtarı terminale girin. Ayrı entegratör varsa onun bilgilerini girin. Link sözleşmesini henüz almadıysanız ilgili soruya hayır yanıtı verin. Bu durumda yeni kurulumda bayi listesi test edilebilir, tahsilat kapalı kalır.

Komut listAllMerchantInfo çağrısı ile kullanılan entegratör hesabının bayi listesini doğrular. Ödeme ve fiyat yetkilerini doğrulamaz. Başarılı sonuç ve kaydetme onayından sonra .env.local güncellenir. Bu dosyayı paylaşmayın. Ortam veya hesap değiştirirken ayrı veritabanı kullanın. Sunucuyu yeniden başlatıp süper admin olarak Tahsilat → Bağlantıyı test et düğmesine basın. Bu kontrol veritabanına bayi veya ödeme kaydetmez.

## Ana bayi kimliği ile kurulum

`npm run payinall:setup -- --merchant-id=ANA_BAYI_KIMLIGI` komutunda örnek kimliğin yerine Payinall'ın ilgili ortam için verdiği Merchant ID değerini kullanın. Secret Key yalnızca maskeli terminal sorusuna girilmelidir. Üretim kimliğini test ortamına göndermeyin.

- [Bayi listesi](https://posdeveloper.payinall.com/#services) için listAllMerchantInfo çağrısı entegratorMerchantId adındaki alanda ana bayi kimliğini, secretKey alanında aynı hesabın anahtarını kullanır. Ayrı raporlama hesabı bu isteği değiştirmez. Rapor birimini bilmeden müşteri listesi kontrol edilebilir.
- [Alt bayi bilgileri](https://posdeveloper.payinall.com/#submerchant) için listSubMerchants çağrısı mainMerchantId kullanır. Ana bayi kimliğini alt bayi kartına yazmayın.
- [Satış fiyatı](https://posdeveloper.payinall.com/#alt-bayi-satis-fiyati) için PAYINALL_MAIN_UUID verilmediyse UUID biçimindeki PAYINALL_MAIN_ID imzanın X-Merchant-Id başlığında kullanılır. Payinall farklı bir ana bayi UUID verdiyse bunu ayrıca tanımlayın. Adres için doğrudan bağlı alt bayinin ayrı UUID değeri gerekir. Tüm taksitler yayın öncesinde tekrar doğrulanır.
- [Kartla ödeme](https://posdeveloper.payinall.com/#odeme) bölümündeki SubMerchantId ve Amount parametreleri [link oluşturma](https://posdeveloper.payinall.com/#link) örneğinde belirtilmemiştir. Hesaba özel link sözleşmesi doğrulanmadıysa sihirbazda link ayarlarını atlayın. Bağlantı testi yalnızca liste erişimini doğrular.

## Tekrarlanan talepler ve eşitleme kontrolü

Aynı form isteği tekrar gelirse müşteri, alt bayi, kuruş tutarı ve açıklama aynı olduğu sürece yalnızca bekleyen, izinli ödeme bağlantısı yeniden döndürülür. Ödenmiş, henüz oluşturulan veya sonucu belirsiz taleplerde ikinci bir API çağrısı yapılmaz. Yeni form yeni istek numarası üretir. Sonuç belirsizse yeni talep açmadan önce Payinall üzerinden kontrol edin.

Süper admin işlem günlüğünde “Satış eşitleme” filtresiyle tarih aralığını, değişen kayıt sayısını ve atlama nedenlerinin toplamlarını görebilir. Aynı durumdaki tekrarlı satışlar değişiklik sayılmaz. Başarısız eşitlemeler ayrı bir işlem türüdür. Ham sağlayıcı yanıtı günlüğe yazılmaz.

## Bağlantıyı gerçek hesapla sınama

1. Önce ayrı bir test ortamında, Node 24 ile `npm run payinall:setup` çalıştırın. Ortama ait ana bayi kimliği ve gizli anahtarı girin. Ayrı entegratör kullanılıyorsa rapor bilgilerini de girin. Kurulum komutu yalnızca bayi listesini kontrol eder. Tutar birimini sağlayıcıdan teyit etmeden tahmin etmeyin.
2. Sunucuyu yeniden başlatın. Süper admin olarak Tahsilat → Bağlantıyı test et seçeneğini kullanın. Bayi ve rapor sorguları ödeme oluşturmaz ve satışları içeri almaz. İki sonuç ayrı gösterilir. Başarılı ama boş liste yetki kapsamını veya tutar birimini doğrulamaz.
3. Bayileri güncelleyin. Pilot müşteri için bilinen satışın işlem numarasını, bayi kimliğini, taksitini, zamanını ve tutarını Payinall ile karşılaştırın. Link yetkisi ayrı sınanır. Sabit tutar ve bayi alanlarını sözleşmeden teyit edip test ortamında ödeme, dönüş ve eşitlemeyi tamamlayın.
4. Canlı ortamda ayrı veri dizini, canlı anahtarlar ve izinli sunucu IP adresi kullanın. Önce yalnızca listeleme ve raporu kontrol edin. Test anahtarları ve işlem kayıtlarını canlıya taşımayın.

## İptal, parçalı iade ve finans

[Payinall servis belgesi](https://posdeveloper.payinall.com/#void) uyarınca ana bayi kimliği ve anahtarı, alt bayi SubMerchantId ve özgün TransactionId değeri payorderId olarak kullanılır. Türkiye gün sınırı ve rapor DateUpdate alanı esas alınır. Bu alan işlem gününden farklı olabileceği için göndermeden önce sağlayıcıdaki tarihi, kalan tutarı ve işlem kimliğini doğrulayın.

- Varsayılan PAYINALL_REVERSALS=off. Test sisteminde PAYINALL_REVERSALS=enabled ile açıp sunucuyu yeniden başlatın. Canlıda bu ayar gerçek para hareketi başlatabilir. Süper admin /panel/finans içinden eşitlenmiş satışın ayrıntısını açar. Eski satışlar için ilgili dönemi tekrar eşitleyin.
- Aynı gün tam iptal /api/void/v1/create/void üzerinden yapılır. Önceki günler için /api/refund/v1/create/refund çağrısında status 4 ve açık TL tutarı gönderilir. İade yanıtı onay talebi olarak tutulur. Belirsiz sonuçlarda otomatik tekrar yapılmaz. Payinall sonucunu ve tutarını kontrol edip yerel kaydı güncelleyin. Kesin ret kaydı yeni talebe izin verir. İletim sırasında sunucu kapanırsa 10 dakika sonra elle kontrol mümkündür.
- Satış dönemi raporu başarılı satışları ve bunlara ait RentPos üzerinden kaydedilmiş düzeltmeleri içerir. Sağlayıcı panelinde ayrıca yapılan iadeler otomatik alınmaz. Net tahsilat ödeme gününe göre nakit akışı değildir.
- Bu sürümle yayınlanan taksit tarifeleri tarihçeye alınır. İşlem tarihinde geçerli son tarife ile tahmini komisyon ve maliyet ayrı ayrı kuruşa yuvarlanır. Geçmiş tarife veya taksit bilinmiyorsa tahmin yapılmaz. Hesap özeti üzerinden kesin komisyon, Payinall maliyeti ve diğer giderleri TL olarak girip doğrulayın. Net işlem kârı bu üç tutarın farkıdır. Girilmemiş vergi ve genel giderler hesaba dahil değildir. Müşteri hakedişi kalan satıştan müşteri komisyonunun düşülmesiyle hesaplanır. İptal veya iade tamamlanınca tutarları tekrar doğrulayın. CSV seçilen tüm satışları kapsar.
