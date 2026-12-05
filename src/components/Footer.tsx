import { TranslationKeys } from '../i18n/translations';
import { ActivePage } from './Navbar';

interface FooterProps {
  t: TranslationKeys;
  onNavigate: (page: ActivePage, sectionId?: string) => void;
}

export function Footer({ t, onNavigate }: FooterProps) {
  return (
    <footer className="bg-[#071529] text-slate-300 border-t border-white/10 no-print">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-1.5">
          <p className="text-lg font-extrabold text-white tracking-tight">{t.brand}</p>
          <p className="text-xs text-slate-400">
            Esplanade Bus Terminus, Bay 4, Dharmatala, Kolkata 700069 · Helpline:{' '}
            <span className="font-mono tabular-nums text-[#E5B95C]">1800-345-8420</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-slate-400">
          <button
            type="button"
            onClick={() => onNavigate('book', 'search-bar')}
            className="hover:text-white transition-colors cursor-pointer"
          >
            {t.navBook}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('tickets')}
            className="hover:text-white transition-colors cursor-pointer"
          >
            {t.navMyTickets}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('food')}
            className="hover:text-white transition-colors cursor-pointer"
          >
            {t.navFood}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('login')}
            className="hover:text-white transition-colors cursor-pointer"
          >
            {t.navLogin}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('owner')}
            className="hover:text-white transition-colors cursor-pointer"
          >
            {t.navOwner}
          </button>
          <span className="text-slate-600" aria-hidden="true">|</span>
          <span className="text-slate-500">© 2026 {t.brand}</span>
        </div>
      </div>
    </footer>
  );
}
