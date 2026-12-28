import { staffRoles, permissions, db, type StaffRole } from "@/lib/db";
import { saveRole } from "../actions";
function MatrixRow({ role }: { role?: StaffRole }) {
  const count = role
    ? Number(
        db()
          .prepare("SELECT count(*) n FROM membership WHERE rid=?")
          .get(role.id)?.n,
      )
    : 0;
  return (
    <form action={saveRole} className="matrix">
      <input type="hidden" name="id" value={role?.id ?? ""} />
      <label>
        Rol adı
        <input
          name="name"
          placeholder="Örn. Operasyon"
          required
          minLength={2}
          maxLength={50}
          defaultValue={role?.name}
        />
        {role && <span>{count} kullanıcı</span>}
      </label>
      {Object.entries(permissions).map(([key, title]) => (
        <label key={key}>
          <input
            type="checkbox"
            name={key}
            defaultChecked={role?.rights.split(",").includes(key)}
            aria-label={title}
          />
          <span>{title}</span>
        </label>
      ))}
      <div>
        <button>{role ? "Kaydet" : "Rol ekle"}</button>
        {role && !count && (
          <button
            formNoValidate
            className="light"
            name="operation"
            value="delete"
          >
            Sil
          </button>
        )}
      </div>
    </form>
  );
}
export default function Roles({
  query,
}: {
  query: Record<string, string | undefined>;
}) {
  return (
    <article className="box">
      <h2>Personel yetki matrisi</h2>
      <p>
        Rolleri Kullanıcılar sayfasından atayın. Değişiklikler role bağlı tüm
        hesapların oturumunu kapatır. Düzenleme ve karar izinleri ilgili okuma
        iznini de içerir. Evrak erişimi tüm müşterileri kapsar.
      </p>
      {query.ok && <p role="status">Rol listesi güncellendi.</p>}
      {query.error && (
        <p role="alert">
          Benzersiz bir rol adı ve en az bir izin seçin. Kullanımda olan roller
          silinemez.
        </p>
      )}
      <div className="matrix heading">
        <b>Personel rolü</b>
        {Object.values(permissions).map((x) => (
          <b key={x}>{x}</b>
        ))}
        <b>İşlem</b>
      </div>
      {staffRoles().map((role) => (
        <MatrixRow key={role.id} role={role} />
      ))}
      <MatrixRow />
    </article>
  );
}
