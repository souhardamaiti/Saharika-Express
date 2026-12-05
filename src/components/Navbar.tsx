import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import { TranslationKeys } from '../i18n/translations';

export type ActivePage = 'book' | 'tickets' | 'food' | 'login' | 'owner';

interface NavbarProps {
  t: TranslationKeys;
  activePage: ActivePage;
  passengerPhone: string | null;
  myTicketCount: number;
  onNavigate: (page: ActivePage, sectionId?: string) => void;
}

export function Navbar({
  t,
  activePage,
  passengerPhone,
  myTicketCount,
  onNavigate,
}: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLinkClick = (page: ActivePage, sectionId?: string) => {
    setMobileOpen(false);
    onNavigate(page, sectionId);
  };

  const navLinkClass = (page: ActivePage) =>
    `whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
      activePage === page
        ? 'border-[#D4A039] text-white font-semibold'
        : 'border-transparent text-slate-300 hover:text-white hover:border-slate-500'
    }`;

  return (
    <header className="sticky top-0 z-40 bg-[#0B1F3A]/95 backdrop-blur-sm border-b border-white/10 shadow-xs no-print">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
        {/* Zone 1: Single text element wordmark */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            handleLinkClick('book', 'top');
          }}
          className="text-xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4A039] rounded"
        >
          {t.brand}
        </a>

        {/* Zone 2: Concise single-line text navigation links */}
        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-5 text-sm font-medium text-slate-300"
        >
          <a
            href="#search-bar"
            onClick={(e) => {
              e.preventDefault();
              handleLinkClick('book', 'search-bar');
            }}
            className={navLinkClass('book')}
          >
            {t.navBook}
          </a>
          <a
            href="#my-tickets"
            onClick={(e) => {
              e.preventDefault();
              handleLinkClick('tickets');
            }}
            className={navLinkClass('tickets')}
          >
            {t.navMyTickets}
            {passengerPhone && myTicketCount > 0 ? ` (${myTicketCount})` : ''}
          </a>
          <a
            href="#food-order"
            onClick={(e) => {
              e.preventDefault();
              handleLinkClick('food');
            }}
            className={navLinkClass('food')}
          >
            {t.navFood}
          </a>
          <a
            href="#login"
            onClick={(e) => {
              e.preventDefault();
              handleLinkClick('login');
            }}
            className={navLinkClass('login')}
          >
            {passengerPhone ? `${t.navLogin} · ${passengerPhone.slice(-4)}` : t.navLogin}
          </a>
          <a
            href="#owner"
            onClick={(e) => {
              e.preventDefault();
              handleLinkClick('owner');
            }}
            className={navLinkClass('owner')}
          >
            {t.navOwner}
          </a>
        </nav>

        {/* Zone 3: Primary CTA & mobile drawer toggle */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleLinkClick('book', 'search-bar')}
            className="hidden sm:inline-flex items-center justify-center px-5 py-2.5 text-sm font-semibold text-white bg-[#0E5A6D] hover:bg-[#137087] border border-white/15 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4A039] cursor-pointer"
          >
            {t.navCta}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg text-slate-200 hover:bg-white/10 transition-colors"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation drawer */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-white/10 bg-[#0B1F3A] px-4 py-4 space-y-1.5">
          <button
            type="button"
            onClick={() => handleLinkClick('book', 'search-bar')}
            className="block w-full text-left px-3 py-2.5 text-base font-medium text-slate-100 hover:bg-white/10 rounded-lg"
          >
            {t.navBook}
          </button>
          <button
            type="button"
            onClick={() => handleLinkClick('tickets')}
            className="block w-full text-left px-3 py-2.5 text-base font-medium text-slate-100 hover:bg-white/10 rounded-lg"
          >
            {t.navMyTickets}
            {passengerPhone && myTicketCount > 0 ? ` (${myTicketCount})` : ''}
          </button>
          <button
            type="button"
            onClick={() => handleLinkClick('food')}
            className="block w-full text-left px-3 py-2.5 text-base font-medium text-slate-100 hover:bg-white/10 rounded-lg"
          >
            {t.navFood}
          </button>
          <button
            type="button"
            onClick={() => handleLinkClick('login')}
            className="block w-full text-left px-3 py-2.5 text-base font-medium text-slate-100 hover:bg-white/10 rounded-lg"
          >
            {passengerPhone ? `${t.navLogin} (${passengerPhone})` : t.navLogin}
          </button>
          <button
            type="button"
            onClick={() => handleLinkClick('owner')}
            className="block w-full text-left px-3 py-2.5 text-base font-medium text-slate-100 hover:bg-white/10 rounded-lg"
          >
            {t.navOwner}
          </button>
        </div>
      )}
    </header>
  );
}
