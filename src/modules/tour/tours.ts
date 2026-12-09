// Guided tours, one per screen. A step points at elements marked data-tour="<name>"; when several
// names are given the first visible one is used. Steps whose target is not on the screen (a role
// that cannot see it, an empty list) are skipped, so one tour serves every role.

export type TourStep = { target?: string | string[]; title: string; body: string };
type Tour = { path: RegExp; steps: TourStep[] };

const tile = (href: string) => [`tile-${href}`];

export const TOURS = {
  home: {
    path: /^\/$/,
    steps: [
      {
        title: "Eko-Kazanım Merkezi'ne hoş geldiniz",
        body: "Kısa bir tanıtımla neyin nereden yapıldığını gösterelim. İstediğiniz an Atla diyebilirsiniz.",
      },
      { target: tile("/items/intake"), title: "Ürün Girişi", body: "Öğrencinin getirdiği ürünü kaydedip etiketini buradan basarsınız." },
      { target: tile("/items/delivery"), title: "Ürün Teslimi", body: "Merkezdeki bir ürünü öğrenciye buradan teslim edersiniz." },
      { target: tile("/items"), title: "Ürünler", body: "Merkezdeki ve teslim edilen ürünlerin listesi; etiket basma ve düzeltme de burada." },
      { target: tile("/students"), title: "Öğrenciler", body: "Öğrenci listesi ve QR kartları. Yeni öğrenciler Yönetim'den Excel ile eklenir." },
      { target: tile("/bonus"), title: "Bonus Puan", body: "Öğretmenler bonus önerir, okul ve OAB yönetimi onaylar." },
      { target: tile("/goals"), title: "Hedefler", body: "Okul hedefleri ve öğrenci/sınıf sıralamaları." },
      { target: tile("/reports"), title: "Raporlar", body: "Karne, sınıf, okul ve envanter raporları; PDF ve Excel olarak indirilebilir." },
      { target: tile("/admin"), title: "Yönetim", body: "Kullanıcı davetleri, eğitim yılı, öğrenci aktarımı, katalog ve diğer ayarlar." },
      { target: "bell", title: "Bildirimler", body: "Onay bekleyen işler ve sonuçları burada görünür." },
      { target: "help", title: "Yardım", body: "Her ekranın kendi tanıtımı var. Tekrar izlemek için bu düğmeye basın." },
    ],
  },
  intake: {
    path: /^\/items\/intake$/,
    steps: [
      {
        target: "intake-student",
        title: "1. Öğrenciyi seçin",
        body: "Ürünü getiren öğrencinin QR kartını Okut ile okutun ya da ad, soyad veya okul numarasıyla arayın.",
      },
      {
        title: "2. Ürünü girin",
        body: "Öğrenci seçilince ürün formu açılır: kategoriyi, etikette görünecek adı ve çevresel referansı seçin, puanları kontrol edin ve Kaydet'e basın.",
      },
      {
        target: "intake-today",
        title: "Bugün girilenler",
        body: "Kaydedilen her ürünün bir kodu ve etiketi olur. Etiket, basıldı diye işaretlenene kadar bekleyenler listesinde kalır.",
      },
    ],
  },
  delivery: {
    path: /^\/items\/delivery$/,
    steps: [
      {
        target: "delivery-step",
        title: "Önce ürün, sonra öğrenci",
        body: "Ürünün QR etiketini okutun veya kodunu yazın; ardından teslim alacak öğrencinin kartını okutun.",
      },
      {
        title: "Kontroller",
        body: "Sistem öğrencinin kaydını, ürünü kendisinin getirmediğini ve haftalık alma sınırını kontrol eder. Hepsi tamamsa Teslim et'e basın.",
      },
    ],
  },
  items: {
    path: /^\/items$/,
    steps: [
      {
        target: "items-views",
        title: "Görünümler",
        body: "Merkezdekiler, etiketi basılmayı bekleyenler, tüm ürünler ve düzeltme talepleri arasında geçiş yapın.",
      },
      { target: "items-search", title: "Arama", body: "Kategoriye göre süzün, kod veya adla arayın ya da etiketi okutun." },
      {
        target: "items-list",
        title: "Ürün ayrıntısı",
        body: "Ürün adına tıklayınca geçmişini görür ve yanlış girilen bilgiyi düzeltirsiniz.",
      },
    ],
  },
  item: {
    path: /^\/items\/[0-9a-f-]{36}$/,
    steps: [
      { target: "item-history", title: "Geçmiş", body: "Ürünün getirildiği, teslim edildiği ve düzeltildiği her an burada." },
      {
        target: "item-correction",
        title: "Düzeltme",
        body: "Ürünü kaydeden kişi, ürün merkezdeyken doğrudan düzeltir. Sonrasında düzeltme talebi yönetici onayına gider. Gerekçe zorunludur.",
      },
    ],
  },
  students: {
    path: /^\/students$/,
    steps: [
      { target: "students-filter", title: "Öğrenci bulma", body: "Sınıf seçin veya ad, soyad, okul numarasıyla arayın." },
      {
        target: "students-cards",
        title: "QR kartları",
        body: "Bir sınıf seçtiğinizde o sınıfın QR kartlarını buradan yazdırabilirsiniz.",
      },
      {
        target: ["students-import", "students-list"],
        title: "Öğrenci ekleme",
        body: "Öğrenciler tek tek eklenmez; yönetici yıllık listeyi Yönetim > Öğrenci içe aktarma'dan Excel ile yükler.",
      },
    ],
  },
  studentImport: {
    path: /^\/students\/import$/,
    steps: [
      { target: "import-template", title: "1. Şablonu indirin", body: "Excel şablonunu indirip öğrenci listesini bu sütunlarla doldurun." },
      {
        target: "import-upload",
        title: "2. Dosyayı yükleyin",
        body: "Doldurduğunuz dosyayı seçin. Sistem önce satırları kontrol eder; hataları düzeltip onayladığınızda öğrenciler eklenir.",
      },
    ],
  },
  bonus: {
    path: /^\/bonus$/,
    steps: [
      {
        target: "bonus-propose",
        title: "Bonus önerme",
        body: "Öğrenciyi bulun, puanı ve gerekçeyi yazın. Öğretmenler yalnız kendi sınıflarına öneri yapabilir.",
      },
      { target: "bonus-pending", title: "Onay bekleyenler", body: "Yönetim önerileri buradan onaylar veya gerekçeyle reddeder." },
      { target: "bonus-recent", title: "Son öneriler", body: "Önerilerin durumu: onay bekliyor, onaylandı veya reddedildi." },
    ],
  },
  goals: {
    path: /^\/goals$/,
    steps: [
      { target: "goals-views", title: "Görünümler", body: "Okul hedefleri ile bu yılın öğrenci ve sınıf sıralaması arasında geçiş yapın." },
      { target: "goals-new", title: "Yeni hedef", body: "Tarih aralığı ve puan hedefi girerek okul hedefi oluşturun." },
      { target: "goals-ranking", title: "Sıralama", body: "Öğrenci ve sınıf sıralamaları yıl içinde kazanılan puana göre hesaplanır." },
    ],
  },
  reports: {
    path: /^\/reports$/,
    steps: [
      { target: "reports-list", title: "Raporlar", body: "Bir rapor seçin, süzgeçleri ayarlayın; ekranda görün ya da PDF/Excel indirin." },
      {
        target: "reports-export",
        title: "Ham veri",
        body: "Bir yılın tüm kayıtları Excel olarak indirilir. Her indirme denetim kaydına yazılır.",
      },
    ],
  },
  admin: {
    path: /^\/admin$/,
    steps: [
      { target: "admin-/admin/users", title: "Kullanıcılar", body: "Öğretmen, veli ve yöneticileri e-postayla davet edin; hesapları buradan yönetin." },
      { target: "admin-/admin/years", title: "Eğitim yılı", body: "Her yıl başında yeni eğitim yılını buradan açın." },
      {
        target: "admin-/students/import",
        title: "Öğrenci ekleme",
        body: "Yıllık öğrenci listesini Excel şablonuyla buradan yükleyin.",
      },
      {
        target: "admin-/admin/catalog",
        title: "Katalog ve puanlar",
        body: "Çevresel referans tablosunu yükleyin; ardından Puan aralıkları'ndan her ürün tipinin puan sınırlarını ayarlayın.",
      },
      { target: "admin-/admin/classes", title: "Sınıflar", body: "Öğretmen hesabını sınıfına bağlayın; öğretmen yalnız kendi sınıfına bonus önerir." },
      { target: "admin-/admin/screens", title: "Ekranlar", body: "Okul TV'si ve akıllı tahtalar için gösterim bağlantıları oluşturun." },
    ],
  },
} satisfies Record<string, Tour>;

export type TourKey = keyof typeof TOURS;
export const TOUR_KEYS = Object.keys(TOURS) as TourKey[];

export function tourFor(pathname: string): TourKey | null {
  return TOUR_KEYS.find((k) => TOURS[k].path.test(pathname)) ?? null;
}
