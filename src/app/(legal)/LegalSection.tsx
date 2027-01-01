export function LegalTitle({ title, updated }: { title: string; updated: string }) {
  return (
    <header className="px-2 pb-6">
      <h1 className="t-h1">{title}</h1>
      <p className="mt-2.5">Last updated {updated}</p>
    </header>
  );
}

export function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="t-box !px-[18px] !pt-5 !pb-5 space-y-3 leading-relaxed [overflow-wrap:anywhere]">
      <h2 className="t-h3">{n}. {title}</h2>
      {children}
    </section>
  );
}

export function Bullets({ items }: { items: [string, string][] }) {
  return (
    <ul className="list-disc pl-5 space-y-2">
      {items.map(([label, body]) => (
        <li key={label}>
          <b>{label}:</b> {body}
        </li>
      ))}
    </ul>
  );
}
