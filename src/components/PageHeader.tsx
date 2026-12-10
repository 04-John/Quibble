/**
 * Page header on app pages: a small muted line, the 26px title, then round icon buttons on the
 * trailing side. At phone width it is the mobile header (muted line over a 21px title).
 */
export function PageHeader({ label, title, children }: { label?: React.ReactNode; title: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="row g3 pagehead">
      <div className="stack grow">
        {label && <span className="label">{label}</span>}
        <h1 className="title">{title}</h1>
      </div>
      {children}
    </div>
  );
}
