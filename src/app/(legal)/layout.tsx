import LegalFooter from '../../components/LegalFooter';
import PublicHeader from '../../components/PublicHeader';

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <PublicHeader action="Back to app" />
      <main className="t-page pt-4 sm:pt-10">
        {children}
        <LegalFooter className="mt-4" />
      </main>
    </div>
  );
}
