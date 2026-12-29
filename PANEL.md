# RentPos panel kurulumu

Node.js 24 ve kalıcı, yazılabilir diske sahip tek bir Next.js sunucusu kullanın. Geçici dosya sistemli dağıtımlarda SQLite kayıtları kaybolabilir.

1. Proje dizininde `npm ci` çalıştırın.
2. `.env.local` içinde `ADMIN_EMAIL` ve `ADMIN_PASSWORD` tanımlayın. İlk yönetici için benzersiz, en az 12 karakterlik güçlü bir parola kullanın. İsterseniz `RENTPOS_DIR` ile web kökü dışındaki özel veri dizinini belirtin. Varsayılan dizin `private-data`.
3. Yerelde `npm run dev` çalıştırıp `http://localhost:3000/giris` adresinden giriş yapın. İlk veritabanı erişiminde kullanıcı tablosu boşsa süper admin oluşturulur. Girişten sonra ilk yönetici değişkenlerini kaldırıp sunucuyu yeniden başlatın. Bu değişkenler mevcut parolayı değiştirmez.
4. Üretim derlemesi için `npm run build` ve `npm start` kullanın. Üretim çerezleri HTTPS gerektirir.

## İş akışı

- /basvuru üzerinden bireysel veya kurumsal başvuru alınır. Yönetici ve başvuru sorumlusu /panel/basvurular üzerinden durum değiştirir.
- Başvuru sahibinin kimliğini ve iletişim bilgilerini doğruladıktan sonra süper admin /panel/basvurular üzerinden “Müşteri oluştur” seçeneğiyle hesabı açar. Şifreyi güvenli bir kanaldan iletin. Otomatik e-posta gönderilmez.
- Kullanıcı güncellenince oturumları kapatılır. Yönetici dışındaki hesapların yetkisi, aktifliği ve parolası değiştirilebilir.
- /panel/sanal-pos müşteri hesaplarına kendi kayıtlarını, süper admine tüm kayıtları gösterir. Salt okunur müşteri tahsilat bağlantısını görmez. İşlemler kullanıcı kimliği ile eşleşir. Tutar kuruş, tarih UTC olarak saklanır.
- /panel/tahsilat sayfası sunucudan alt bayi adına sabit tutarlı link oluşturur. PAYINALL_URL kaldırıldı. Kurulum, doğrulama ve sınırlar için PAYINALL.md dosyasını okuyun.

## Canlıya geçmeden önce

KVKK aydınlatma metnini, veri saklama ve silme politikasını, yedeklemeyi, başvuru spam korumasını, yönetici MFA ve SMTP yapılandırmasını tamamlayın. Gerçek müşteri verilerini test ortamında kullanmayın.

## Müşteri ve başvuru yönetimi

- Başvuruyu önce incelemeye alın. Ret ve eksik evrak kararları için gerekçe girin. Karar geçmişinde kullanıcı adı, tarih ve not gösterilir. Hesaba dönüştürülmeyen başvurular incelemeye geri alınabilir.
- Başvuru eki isteğe bağlıdır. Ek varsa geçerli tüm belgeler onaylanmadan başvuru onaylanamaz. Eksik evrak durumunda yetkili personel yeni belge ekleyebilir veya reddedilen bir belgenin yerine güncel sürümü kaydedebilir. Eski sürüm saklanır. Eksik belgeyi müşteriden temin etme süreci panel dışında yürütülür.
- Hesap açarken aynı e-posta adresine ikinci hesap oluşturulmaz. Başvuru ve ekleri müşteri kaydına bağlanır. /panel/musteriler üzerinden ad, şirket ve telefon güncellenebilir. Hesap kapatma ve yetki güncelleme süper admine aittir.
- /panel/kullanicilar ekranında başvuru sorumlusu için başvuruları görme, karar verme, müşterileri görme, düzenleme, evrak indirme ve değerlendirme izinleri ayrı tanımlanır. Karar, düzenleme ve değerlendirme ilgili okuma iznini de verir. Evrak izni tüm başvuruların ve müşterilerin belgelerini kapsar. Eski başvuru sorumluları varsayılan olarak başvuru görüntüleme ve karar verme izinlerini korur.
- /panel/evraklar üzerinden müşteriler kendi dosyalarını ekleyebilir. Salt okunur hesaplar kendi dosyalarını indirebilir. En fazla 5 MB PDF, JPEG veya PNG kabul edilir. Dosya imzası kontrol edilir. Dosyalar SQLite içinde saklanır. Virüs taraması, disk şifreleme, kota ve halka açık yüklemelerde istek sınırlaması canlı ortamda ayrıca sağlanmalıdır.

## Müşteri numarası, detaylar ve komisyon

Müşteriler ekranında müşteri adına tıklayın. Eski ve yeni hesapların numarası RP- öneki ile 100000 ve kullanıcı kimliğinin toplamından oluşur. Bu numarayla arama yapılabilir. Numarayı erişim anahtarı olarak kullanmayın.

Komisyon oranı 0 ile 100 arasında, en fazla iki ondalık basamakla girilir. Örneğin 2,75 değeri yüzde 2,75 olarak kaydedilir. Oranı kaldırmak ile sıfır komisyon tanımlamak farklıdır. Komisyon şu an yalnızca müşteri ayarıdır. İşlem tutarlarına uygulanmaz.

## Personel rolleri

Süper admin /panel/roller altında rol oluşturur ve /panel/kullanicilar ekranında hesaplara atar. Her personelin tek rolü vardır. Özel rol seçildiğinde yetkiler rol matrisinden okunur. Başvuru sorumlusu seçeneğinde kişiye özel kutular geçerlidir. Mevcut bireysel izinler otomatik olarak yeni role dönüştürülmez. Role bağlı kullanıcılar varken rol silinemez. Rol değişikliği bağlı personelin tüm oturumlarını sonlandırır. Komisyon izni müşteri görüntüleme erişimini de verir. Yetkiler ilgili modüldeki tüm kayıtları kapsar.

## Şifre sıfırlama

Sunucunun gizli ortam değişkenlerine aşağıdaki ayarları ekleyin ve sunucuyu yeniden başlatın. Örnek alan adlarını değiştirin. APP_URL yalnızca güvenilir HTTPS adresi olmalıdır.

```dotenv
APP_URL=https://panel.example.org
SMTP_HOST=smtp.example.org
SMTP_PORT=587
SMTP_FROM=destek@example.org
SMTP_USER=destek@example.org
SMTP_PASS=
```

587 için STARTTLS, 465 için doğrudan TLS kullanılır. SMTP_PASS değerini gizli değişken olarak saklayın. Gönderen adresini sağlayıcıda doğrulayın. SMTP yapılandırması yoksa /sifre sayfasında gönderim yapılamaz. Başvuru onayı e-posta gönderimini tetiklemez.

Aktif hesaplar için tek kullanımlık bağlantı 30 dakika geçerlidir. Dakikada bir yeni bağlantı istenebilir. Yeni bağlantı eskisini geçersiz kılar. Başarılı sıfırlama tüm oturumları sonlandırır. E-posta teslim hatalarını sunucu günlüklerinden izleyin. Canlıda IP bazlı hız sınırı da uygulayın.

## Hesap güvenliği ve işlem günlüğü

- Tüm kullanıcılar /panel/hesap üzerinden diğer oturumlarını kapatabilir. Şifre değiştirmek için mevcut şifre gerekir. Yeni şifre 12–256 karakter olmalı ve eskisinden farklı olmalıdır. Değişiklik tüm oturumları ve bekleyen şifre sıfırlama bağlantılarını geçersiz kılar. Giriş ve mevcut şifre doğrulaması aynı 10 dakikalık hatalı deneme sayacını kullanır.
- Süper admin /panel/kayitlar üzerinden girişleri, hesap ve rol değişikliklerini, başvuru kararlarını, müşteri aktarımını, komisyon ve tarife değişikliklerini, tahsilat taleplerini ve satış eşitlemelerini işlem türüne göre filtreleyebilir. Saatler Türkiye saatidir. Otomatik satış eşitlemeleri “Sistem” olarak görünür.
- Günlük tablosu ilk bağlantıda otomatik oluşturulur. Geçmiş işlemler geriye dönük oluşturulmaz. Kayıtlar uygulamayla aynı SQLite dosyasındadır. Üretimde erişim, yedekleme ve saklama süresini ayrıca yönetin.
