import { useEffect, useMemo, useState } from 'react';
import { BookingModal } from './components/BookingModal';
import { BusList } from './components/BusList';
import { FleetStandardsSection } from './components/FleetStandardsSection';
import { Footer } from './components/Footer';
import { LiveNoticeTicker } from './components/LiveNoticeTicker';
import { MyTicketsView } from './components/MyTicketsView';
import { ActivePage, Navbar } from './components/Navbar';
import { OnboardFoodOrderView } from './components/OnboardFoodOrderView';
import { OwnerDashboardView } from './components/OwnerDashboardView';
import { PassengerLoginView } from './components/PassengerLoginView';
import { RouteMapExplorer } from './components/RouteMapExplorer';
import { SearchHero } from './components/SearchHero';
import { SharedTripPublicView } from './components/SharedTripPublicView';
import { SupportChatbotWidget } from './components/SupportChatbotWidget';
import { BUS_FLEET, getDefaultJourneyDate } from './data/fleetData';
import { TRANSLATIONS } from './i18n/translations';
import {
  passengerRequestCancelBooking,
  subscribeBookingsByPhone,
  subscribeFoodOrdersByPhone,
  subscribeTripSeats,
} from './lib/firebase';
import {
  BookingRecord,
  BusService,
  CoachCategory,
  FoodOrderRecord,
  Language,
  SortOption,
} from './types/booking';
import { filterAndSortBuses, isValidIndianPhone } from './utils/bookingLogic';
import { decodeSharedTripPayload, SharedTripPayload } from './utils/tripShare';

const PASSENGER_PHONE_SESSION_KEY = 'sagarika_passenger_phone_v2';

function loadSavedPassengerPhone(): string | null {
  try {
    const saved = window.sessionStorage.getItem(PASSENGER_PHONE_SESSION_KEY);
    if (saved && isValidIndianPhone(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

function loadInitialSharedTrip(): SharedTripPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('trip');
    if (!token) return null;
    return decodeSharedTripPayload(token);
  } catch {
    return null;
  }
}

export default function App() {
  const [language, setLanguage] = useState<Language>('en');
  const [activePage, setActivePage] = useState<ActivePage>('book');
  const [sharedTrip, setSharedTrip] = useState<SharedTripPayload | null>(
    loadInitialSharedTrip
  );

  // Passenger phone login state & Owner in-memory auth state
  const [passengerPhone, setPassengerPhone] = useState<string | null>(
    loadSavedPassengerPhone
  );
  const [isOwnerAuthenticated, setIsOwnerAuthenticated] = useState<boolean>(false);

  // Search & filter state
  const [fromCity, setFromCity] = useState<string>('Kolkata (Esplanade)');
  const [toCity, setToCity] = useState<string>('Digha');
  const [journeyDate, setJourneyDate] = useState<string>(getDefaultJourneyDate);
  const [showAllRoutes, setShowAllRoutes] = useState<boolean>(false);
  const [category, setCategory] = useState<CoachCategory>('all');
  const [sortBy, setSortBy] = useState<SortOption>('earliest');

  // Live Firestore real-time state
  const [selectedBus, setSelectedBus] = useState<BusService | null>(null);
  const [foodPrefillBooking, setFoodPrefillBooking] = useState<BookingRecord | null>(null);
  const [liveSeatMap, setLiveSeatMap] = useState<Record<string, string[]>>({});
  const [myBookings, setMyBookings] = useState<BookingRecord[]>([]);
  const [myFoodOrders, setMyFoodOrders] = useState<FoodOrderRecord[]>([]);
  const [loadingMyBookings, setLoadingMyBookings] = useState<boolean>(false);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState<boolean>(false);

  // Listen for Tier 1 & Tier 2 Google Maps Demo Key quota errors
  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  const t = TRANSLATIONS[language];

  // 1. Real-time public seat occupancy across ALL phones & computers
  useEffect(() => {
    const unsub = subscribeTripSeats(
      (seatMap) => setLiveSeatMap(seatMap),
      (err) => console.error('Seat sync warning:', err.message)
    );
    return () => unsub();
  }, []);

  // 2. Real-time personal bookings & food orders for the logged-in passenger phone number ONLY
  useEffect(() => {
    if (!passengerPhone) {
      setMyBookings([]);
      setMyFoodOrders([]);
      setLoadingMyBookings(false);
      return;
    }
    setLoadingMyBookings(true);
    const unsubBookings = subscribeBookingsByPhone(
      passengerPhone,
      (list) => {
        setMyBookings(list);
        setLoadingMyBookings(false);
      },
      (err) => {
        console.error('Bookings sync warning:', err.message);
        setLoadingMyBookings(false);
      }
    );
    const unsubFood = subscribeFoodOrdersByPhone(
      passengerPhone,
      (orders) => setMyFoodOrders(orders),
      (err) => console.error('Food orders sync warning:', err.message)
    );
    return () => {
      unsubBookings();
      unsubFood();
    };
  }, [passengerPhone]);

  const handlePassengerLogin = (phone: string) => {
    const cleaned = phone.replace(/\D/g, '');
    if (!isValidIndianPhone(cleaned)) return;
    setPassengerPhone(cleaned);
    try {
      window.sessionStorage.setItem(PASSENGER_PHONE_SESSION_KEY, cleaned);
    } catch {
      // Ignore storage errors
    }
  };

  const handlePassengerLogout = () => {
    setPassengerPhone(null);
    setMyBookings([]);
    setMyFoodOrders([]);
    setFoodPrefillBooking(null);
    try {
      window.sessionStorage.removeItem(PASSENGER_PHONE_SESSION_KEY);
    } catch {
      // Ignore storage errors
    }
  };

  const visibleBuses = useMemo(
    () =>
      filterAndSortBuses(BUS_FLEET, {
        from: fromCity,
        to: toCity,
        showAllRoutes,
        category,
        sortBy,
        journeyDate,
        extraBookedMap: liveSeatMap,
      }),
    [fromCity, toCity, showAllRoutes, category, sortBy, journeyDate, liveSeatMap]
  );

  const clearSharedTripUrl = () => {
    setSharedTrip(null);
    if (typeof window !== 'undefined' && window.location.search.includes('trip=')) {
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete('trip');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      } catch {
        // Ignore history errors
      }
    }
  };

  const handleNavigate = (page: ActivePage, sectionId?: string) => {
    clearSharedTripUrl();
    setActivePage(page);
    if (page === 'book' && sectionId) {
      window.setTimeout(() => {
        const el = document.getElementById(sectionId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth' });
        }
      }, 40);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSwapCities = () => {
    setFromCity(toCity);
    setToCity(fromCity);
    setShowAllRoutes(false);
  };

  const handleSearchSubmit = () => {
    setShowAllRoutes(false);
    setActivePage('book');
    const el = document.getElementById('schedules');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleBookingCreated = (record: BookingRecord) => {
    // Automatically log passenger into their booking phone so their new ticket appears in My Tickets
    if (!passengerPhone || passengerPhone !== record.contactPhone) {
      handlePassengerLogin(record.contactPhone);
    }
  };

  const handlePassengerRequestCancel = async (pnr: string) => {
    try {
      await passengerRequestCancelBooking(pnr);
    } catch {
      // Handled gracefully if ticket status already transitioned (e.g. boarded or cancelled)
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F3F6FA] text-slate-900">
      {mapsQuotaExceeded && (
        <div
          role="alert"
          className="sticky top-0 z-50 bg-amber-50 border-b border-amber-300 px-4 py-2.5 text-xs sm:text-sm text-amber-950 flex flex-wrap items-center justify-center gap-2 text-center"
        >
          <span>
            Google Maps demo key quota has been reached. To continue using live Google Maps features without limits, set up your own API key on the{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold underline text-amber-900 hover:text-amber-700"
            >
              maps developer site
            </a>
            .
          </span>
        </div>
      )}

      <Navbar
        t={t}
        activePage={activePage}
        passengerPhone={passengerPhone}
        myTicketCount={myBookings.length}
        onNavigate={handleNavigate}
      />

      <main className="flex-1">
        {sharedTrip ? (
          <SharedTripPublicView
            trip={sharedTrip}
            onBackToBooking={() => handleNavigate('book')}
          />
        ) : (
          <>
        {activePage === 'book' && (
          <>
            <LiveNoticeTicker language={language} />
            <SearchHero
              t={t}
              language={language}
              onLanguageChange={setLanguage}
              fromCity={fromCity}
              toCity={toCity}
              journeyDate={journeyDate}
              onFromChange={(city) => {
                setFromCity(city);
                setShowAllRoutes(false);
              }}
              onToChange={(city) => {
                setToCity(city);
                setShowAllRoutes(false);
              }}
              onDateChange={setJourneyDate}
              onSwapCities={handleSwapCities}
              onQuickRoute={(from, to) => {
                setFromCity(from);
                setToCity(to);
                setShowAllRoutes(false);
                setCategory('all');
              }}
              onSearchSubmit={handleSearchSubmit}
            />

            <BusList
              t={t}
              buses={visibleBuses}
              fromCity={fromCity}
              toCity={toCity}
              journeyDate={journeyDate}
              showAllRoutes={showAllRoutes}
              category={category}
              sortBy={sortBy}
              extraBookedMap={liveSeatMap}
              onCategoryChange={setCategory}
              onSortChange={setSortBy}
              onShowAllRoutes={() => {
                setShowAllRoutes(true);
                setCategory('all');
              }}
              onSelectBus={(bus) => setSelectedBus(bus)}
            />

            <RouteMapExplorer
              t={t}
              language={language}
              fromCity={fromCity}
              toCity={toCity}
              journeyDate={journeyDate}
              extraBookedMap={liveSeatMap}
              onSelectBus={(bus) => setSelectedBus(bus)}
              onApplyRoute={(from, to) => {
                setFromCity(from);
                setToCity(to);
                setShowAllRoutes(false);
                setCategory('all');
              }}
            />

            <FleetStandardsSection t={t} />
          </>
        )}

        {activePage === 'tickets' && (
          <MyTicketsView
            t={t}
            passengerPhone={passengerPhone}
            bookings={myBookings}
            foodOrders={myFoodOrders}
            isLoading={loadingMyBookings}
            onLogin={handlePassengerLogin}
            onLogout={handlePassengerLogout}
            onRequestCancel={handlePassengerRequestCancel}
            onOrderFood={(booking) => {
              setFoodPrefillBooking(booking);
              handleNavigate('food');
            }}
            onBookNew={() => handleNavigate('book', 'search-bar')}
          />
        )}

        {activePage === 'food' && (
          <OnboardFoodOrderView
            t={t}
            language={language}
            passengerPhone={passengerPhone}
            myBookings={myBookings}
            prefillBooking={foodPrefillBooking}
            onPassengerLogin={handlePassengerLogin}
          />
        )}

        {activePage === 'login' && (
          <PassengerLoginView
            t={t}
            passengerPhone={passengerPhone}
            onLogin={handlePassengerLogin}
            onLogout={handlePassengerLogout}
            onGoToMyTickets={() => handleNavigate('tickets')}
          />
        )}

        {activePage === 'owner' && (
          <OwnerDashboardView
            t={t}
            isOwnerAuthenticated={isOwnerAuthenticated}
            onOwnerAuthChange={setIsOwnerAuthenticated}
          />
        )}
          </>
        )}
      </main>

      <Footer t={t} onNavigate={handleNavigate} />

      <SupportChatbotWidget language={language} />

      {selectedBus && (
        <BookingModal
          t={t}
          bus={selectedBus}
          journeyDate={journeyDate}
          extraBookedMap={liveSeatMap}
          loggedInPhone={passengerPhone}
          liveBookings={myBookings}
          onClose={() => setSelectedBus(null)}
          onBookingCreated={handleBookingCreated}
          onGoToMyTickets={() => handleNavigate('tickets')}
        />
      )}
    </div>
  );
}
