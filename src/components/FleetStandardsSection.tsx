import { Bus } from 'lucide-react';
import { useState } from 'react';
import { TranslationKeys } from '../i18n/translations';

interface FleetStandardsSectionProps {
  t: TranslationKeys;
}

export function FleetStandardsSection({ t }: FleetStandardsSectionProps) {
  const [cabinImgFailed, setCabinImgFailed] = useState(false);

  return (
    <section id="fleet" className="bg-white border-t border-slate-200 py-14 no-print">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-6">
            <div className="w-full aspect-[4/3] lg:aspect-auto lg:h-full min-h-[260px] rounded-xl overflow-hidden bg-slate-100 border border-slate-200">
              {!cabinImgFailed ? (
                <img
                  src="/src/assets/images/cabin_interior_sleeper_1795248037814.jpg"
                  alt="Spotless Sagarika Express AC coach cabin interior with ergonomic navy recliner seating and panoramic windows"
                  referrerPolicy="no-referrer"
                  onError={() => setCabinImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center bg-slate-900 text-white p-6">
                  <Bus className="w-10 h-10 text-blue-300 mb-2" />
                  <p className="text-sm font-semibold">Sagarika Express AC Coach Cabin</p>
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <div>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 [text-wrap:balance]">
                {t.fleetSectionTitle}
              </h2>
              <p className="text-sm sm:text-base text-slate-600 mt-3 leading-relaxed">
                {t.fleetSectionSubtitle}
              </p>
            </div>

            <div className="divide-y divide-slate-200 border-t border-b border-slate-200">
              <div className="py-4">
                <h3 className="text-sm font-bold text-slate-900">
                  {t.fleetPoint1Title}
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  {t.fleetPoint1Desc}
                </p>
              </div>
              <div className="py-4">
                <h3 className="text-sm font-bold text-slate-900">
                  {t.fleetPoint2Title}
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  {t.fleetPoint2Desc}
                </p>
              </div>
              <div className="py-4">
                <h3 className="text-sm font-bold text-slate-900">
                  {t.fleetPoint3Title}
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  {t.fleetPoint3Desc}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
