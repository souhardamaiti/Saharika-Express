import { Megaphone } from 'lucide-react';
import { Language } from '../types/booking';

interface LiveNoticeTickerProps {
  language: Language;
}

const NOTICES_EN: string[] = [
  'Now serving 15 cities & 210 direct/return routes: Kolkata, Digha, Puri, Bhubaneswar, Siliguri, Darjeeling, Durgapur, Asansol, Haldia, Kharagpur, Mandarmani, Santiniketan, Malda, Berhampore & Bakkhali',
  'Download official PDF Receipts & track live bus GPS location directly inside My Tickets',
  'Register your Luggage Tag IDs on your ticket to track bag status (Loaded → In Transit → At Destination)',
  'Order hot snacks, tea & meals to your seat — instant owner alert & automatic email when food is delivered',
  'Automatic email alerts sent on Booking, Owner Confirmation, Boarding Scan, and Ride Completion',
  '24×7 Sagarika Express Helpline: 1800-345-8420 · Owner WhatsApp Desk: +91 9547048385 · Happy Journey · শুভ যাত্রা',
];

const NOTICES_BN: string[] = [
  'এখন ১৫টি শহর ও ২১০টি রুটে প্রতিদিন বাস: কলকাতা, দিঘা, পুরী, ভুবনেশ্বর, শিলিগুড়ি, দার্জিলিং, দুর্গাপুর, আসানসোল, হলদিয়া, খড়গপুর, মন্দারমণি, শান্তিনিকেতন, মালদা, বহরমপুর ও বকখালি',
  'আমার টিকিট পেজ থেকে কনফার্ম টিকিটের PDF রসিদ ডাউনলোড করুন এবং Google Map-এ বাসের লাইভ GPS লোকেশন দেখুন',
  'আপনার ব্যাগের লাগেজ ট্যাগ আইডি যোগ করে ব্যাগের স্ট্যাটাস (Loaded → In Transit → At Destination) লাইভ ট্র্যাক করুন',
  'বাসে বসেই সিটে খাবার অর্ডার করুন — অর্ডার করলেই ওনারের ইমেলে নোটিফিকেশন এবং ডেলিভারি হলেই আপনার ইমেলে মেসেজ যাবে',
  'বোর্ডিং সম্পন্ন হলে এবং যাত্রা (Ride Complete) শেষ হলে স্বয়ংক্রিয়ভাবে আপনার ইমেলে কনফার্মেশন মেসেজ পৌঁছে যাবে',
  '২৪×৭ সাগরিকা এক্সপ্রেস হেল্পলাইন: 1800-345-8420 · ওনার হোয়াটসঅ্যাপ: +91 9547048385 · শুভ যাত্রা!',
];

export function LiveNoticeTicker({ language }: LiveNoticeTickerProps) {
  const notices = language === 'bn' ? NOTICES_BN : NOTICES_EN;

  return (
    <section
      aria-label={language === 'bn' ? 'লাইভ নোটিশ বোর্ড' : 'Live service announcements'}
      data-testid="live-notice-ticker"
      className="bg-[#071529] text-slate-100 border-b border-white/10 no-print"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-10 flex items-center gap-3 overflow-hidden">
        <div className="inline-flex items-center gap-1.5 bg-[#D4A039] text-[#071529] px-2.5 py-1 rounded text-[11px] font-extrabold uppercase tracking-wider shrink-0">
          <Megaphone className="w-3.5 h-3.5 shrink-0" />
          <span>{language === 'bn' ? 'লাইভ নোটিশ' : 'Live Notice'}</span>
        </div>

        <div className="sagarika-notice-viewport relative flex-1 overflow-hidden">
          <div className="sagarika-notice-track items-center gap-8 text-xs sm:text-[13px] font-medium text-slate-100">
            {[0, 1].map((dupIndex) => (
              <div
                key={dupIndex}
                aria-hidden={dupIndex === 1}
                className="flex items-center gap-8 shrink-0 pr-8"
              >
                {notices.map((item, idx) => (
                  <span key={`${dupIndex}-${idx}`} className="inline-flex items-center gap-3 whitespace-nowrap">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#D4A039] shrink-0" aria-hidden="true" />
                    <span>{item}</span>
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
