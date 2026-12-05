import { LogOut, Phone, Ticket } from 'lucide-react';
import { useState } from 'react';
import { TranslationKeys } from '../i18n/translations';
import { isValidIndianPhone } from '../utils/bookingLogic';

interface PassengerLoginViewProps {
  t: TranslationKeys;
  passengerPhone: string | null;
  onLogin: (phone: string) => void;
  onLogout: () => void;
  onGoToMyTickets: () => void;
}

export function PassengerLoginView({
  t,
  passengerPhone,
  onLogin,
  onLogout,
  onGoToMyTickets,
}: PassengerLoginViewProps) {
  const [phoneInput, setPhoneInput] = useState(passengerPhone ?? '');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = phoneInput.replace(/\D/g, '');
    if (!isValidIndianPhone(cleaned)) {
      setError('Enter a valid 10-digit Indian mobile number (starting with 6–9).');
      return;
    }
    setError(null);
    onLogin(cleaned);
    onGoToMyTickets();
  };

  return (
    <section id="login" className="max-w-lg mx-auto px-4 sm:px-6 py-14">
      <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
        <div className="space-y-2">
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            {t.loginTitle}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">{t.loginSubtitle}</p>
        </div>

        {passengerPhone ? (
          <div className="space-y-5">
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-4">
              <div>
                <p className="text-xs text-slate-500">{t.loggedInAs}</p>
                <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  +91 {passengerPhone}
                </p>
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t.logoutButton}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onGoToMyTickets}
              className="w-full h-12 px-5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Ticket className="w-4 h-4" />
              <span>{t.viewMyTickets}</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div>
              <label
                htmlFor="passenger-login-phone"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {t.loginPhoneLabel}
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="passenger-login-phone"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="9830123456"
                  value={phoneInput}
                  onChange={(e) => {
                    setPhoneInput(e.target.value.replace(/\D/g, '').slice(0, 10));
                    if (error) setError(null);
                  }}
                  className="w-full h-12 pl-10 pr-4 bg-white border border-slate-300 rounded-lg text-sm font-mono tabular-nums text-slate-900 focus:border-blue-700 focus:ring-2 focus:ring-blue-100 outline-none"
                />
              </div>
              {error && (
                <p role="alert" className="text-xs text-red-700 mt-1.5">
                  {error}
                </p>
              )}
            </div>

            <button
              type="submit"
              className="w-full h-12 px-5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
            >
              {t.loginButton}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
