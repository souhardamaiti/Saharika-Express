import { Language } from '../types/booking';

export interface ChatbotResponse {
  reply: string;
  quickReplies: string[];
}

export const CHATBOT_DEFAULT_QUICK_REPLIES_EN: string[] = [
  'Which routes have buses?',
  'How do I download PDF receipt?',
  'How to track my bus live?',
  'How to order food onboard?',
  'How to track luggage tag?',
  'Cancellation & refund policy',
];

export const CHATBOT_DEFAULT_QUICK_REPLIES_BN: string[] = [
  'কোন কোন রুটে বাস আছে?',
  'PDF রসিদ কীভাবে ডাউনলোড করব?',
  'লাইভ বাস ট্র্যাক কীভাবে করব?',
  'বাসে খাবার অর্ডার কীভাবে করব?',
  'ব্যাগ / লাগেজ ট্যাগ ট্র্যাক করব কীভাবে?',
  'টিকিট ক্যান্সেল ও রিফান্ড নিয়ম',
];

function isBengaliInput(text: string): boolean {
  return /[\u0980-\u09FF]/.test(text);
}

/**
 * Pure bilingual (English + Bengali + Banglish) automatic-reply support chatbot engine.
 * Responds instantaneously with accurate Sagarika Express policy, tracking, food, luggage,
 * and helpline details without external API latency.
 */
export function generateChatbotReply(
  rawMessage: string,
  preferredLanguage: Language = 'en'
): ChatbotResponse {
  const cleaned = rawMessage.trim();
  const q = cleaned.toLowerCase();
  const useBn = isBengaliInput(cleaned) || preferredLanguage === 'bn';

  const fallbackQuickReplies = useBn
    ? CHATBOT_DEFAULT_QUICK_REPLIES_BN
    : CHATBOT_DEFAULT_QUICK_REPLIES_EN;

  if (!cleaned) {
    return {
      reply: useBn
        ? 'নমস্কার! আমি সাগরিকা এক্সপ্রেস অটো-সাপোর্ট অ্যাসিস্ট্যান্ট। বাস রুট, টিকিট, PDF রসিদ, লাইভ GPS ট্র্যাকিং, খাবার অর্ডার বা লাগেজ ট্র্যাকিং সম্পর্কে যেকোনো প্রশ্ন করুন।'
        : 'Namaskar! I am the Sagarika Express instant support assistant. Ask me about routes, fares, PDF receipts, live GPS bus tracking, onboard food orders, luggage tags, or refunds.',
      quickReplies: fallbackQuickReplies,
    };
  }

  // Greeting
  if (/^(hi|hello|hey|namaskar|namaste|good morning|good evening|হ্যালো|হাই|নমস্কার)\b/i.test(cleaned)) {
    return {
      reply: useBn
        ? 'নমস্কার! সাগরিকা এক্সপ্রেসে স্বাগতম। কলকাতা, দিঘা, পুরী, ভুবনেশ্বর, শিলিগুড়ি, দার্জিলিং, দুর্গাপুর, আসানসোল, হলদিয়া, খড়গপুর, মন্দারমণি, শান্তিনিকেতন, মালদা, বহরমপুর ও বকখালির সব রুটে আমাদের AC সিটার, স্লিপার ও ভলভো বাস চালু আছে। কীভাবে সাহায্য করতে পারি?'
        : 'Namaskar! Welcome to Sagarika Express. We operate AC Seater, AC Sleeper, and Volvo Multi-Axle coaches across all 15 cities (210 routes) including Kolkata, Digha, Puri, Bhubaneswar, Siliguri, Darjeeling, Durgapur, Asansol, Haldia, Kharagpur, Mandarmani, Santiniketan, Malda, Berhampore, and Bakkhali. How can I help you today?',
      quickReplies: fallbackQuickReplies,
    };
  }

  // PDF Receipt / QR Ticket Download
  if (/(pdf|receipt|download|qr|boarding pass|রসিদ|ডাউনলোড|টিকিট প্রিন্ট)/i.test(q)) {
    return {
      reply: useBn
        ? 'কনফার্ম হওয়া টিকিটের PDF রসিদ ও QR বোর্ডিং পাস ডাউনলোড করতে "আমার টিকিট" (My Tickets) পেজে আপনার ১০-সংখ্যার মোবাইল নম্বর দিয়ে লগইন করুন। ওনার কনফার্ম করলেই "Download PDF Receipt" এবং "Download QR Ticket" বাটন আনলক হয়ে যাবে।'
        : 'To download your PDF receipt or QR Boarding Pass, open "My Tickets" and sign in with your 10-digit booking mobile number. Once the bus owner confirms your booking, both "Download PDF Receipt" and "Download QR Ticket" unlock automatically.',
      quickReplies: useBn
        ? ['লাইভ বাস ট্র্যাক কীভাবে করব?', 'বোর্ডিং ও রাইড কমপ্লিট ইমেল', 'হেল্পলাইন নম্বর']
        : ['How to track my bus live?', 'Boarding & ride complete emails', 'Helpline number'],
    };
  }

  // Live Bus GPS Tracking
  if (/(track|gps|live|location|map|where is my bus|কোথায়|লাইভ|ট্র্যাক|ম্যাপ)/i.test(q) && !/(luggage|bag|লাগেজ|ব্যাগ)/i.test(q)) {
    return {
      reply: useBn
        ? 'আপনার বাসের লাইভ লোকেশন দেখতে "আমার টিকিট" (My Tickets) পেজে গিয়ে আপনার টিকিট কার্ডে থাকা "Track Live Bus" বাটনে ক্লিক করুন। Google Map-এ রিয়েল-টাইম GPS লোকেশন, গতি (km/h), পরবর্তী স্টপ ও আনুমানিক পৌঁছানোর সময় (ETA) দেখতে পাবেন।'
        : 'Open "My Tickets" and tap "Track Live Bus" on your ticket card to launch the real-time Google Map GPS tracker. You can monitor live highway coordinates, current speed (km/h), next stop, and ETA.',
      quickReplies: useBn
        ? ['ব্যাগ / লাগেজ ট্যাগ ট্র্যাক করব কীভাবে?', 'PDF রসিদ কীভাবে ডাউনলোড করব?', 'বাসে খাবার অর্ডার কীভাবে করব?']
        : ['How to track luggage tag?', 'How do I download PDF receipt?', 'How to order food onboard?'],
    };
  }

  // Luggage Tag / Bag Tracking
  if (/(luggage|bag|baggage|tag|suitcase|লাগেজ|ব্যাগ|সুইটকেস)/i.test(q)) {
    return {
      reply: useBn
        ? 'আপনার ব্যাগের স্ট্যাটাস ট্র্যাক করতে "আমার টিকিট" (My Tickets) পেজে আপনার টিকিটের নিচে "Luggage & Bag Tracker" অংশে গিয়ে আপনার লাগেজ ট্যাগ আইডি (যেমন BAG-1042) যোগ করুন। প্রতিটি ব্যাগের স্ট্যাটাস Checked In → Loaded → In Transit → At Destination হিসেবে লাইভ আপডেট করতে ও দেখতে পারবেন।'
        : 'You can register and track up to 6 bags per ticket inside "My Tickets" under the "Luggage & Bag Tracker" panel on your boarding pass. Enter your luggage tag ID (e.g., BAG-1042) and bag description to track status across Checked In → Loaded → In Transit → At Destination.',
      quickReplies: useBn
        ? ['লাইভ বাস ট্র্যাক কীভাবে করব?', 'PDF রসিদ কীভাবে ডাউনলোড করব?', 'টিকিট ক্যান্সেল ও রিফান্ড নিয়ম']
        : ['How to track my bus live?', 'How do I download PDF receipt?', 'Cancellation & refund policy'],
    };
  }

  // Onboard Food Ordering & Delivery Email
  if (/(food|meal|snack|tea|water|khaba|khabar|খাবার|চা|জল|অর্ডার)/i.test(q)) {
    return {
      reply: useBn
        ? 'যাত্রাপথে সিটে বসেই খাবার অর্ডার করতে উপরের মেনু থেকে "Order Food" পেজে যান। আপনার মোবাইল নম্বর, সিট নম্বর ও বাস নম্বর দিয়ে UPI বা Cash at Seat-এ অর্ডার করুন। অর্ডার করলেই ওনারের ইমেলে নোটিফিকেশন চলে যাবে এবং খাবার ডেলিভারি কনফার্ম হলেই আপনার ইমেলে কনফার্মেশন মেসেজ চলে আসবে।'
        : 'Visit the "Order Food" tab from the top navigation to order snacks, meal boxes, tea, or water straight to your seat using UPI or Cash at Seat. Placing an order automatically emails the bus owner, and as soon as the owner confirms seat delivery, you receive an automatic delivery email.',
      quickReplies: useBn
        ? ['কোন কোন রুটে বাস আছে?', 'লাইভ বাস ট্র্যাক কীভাবে করব?', 'হেল্পলাইন নম্বর']
        : ['Which routes have buses?', 'How to track my bus live?', 'Helpline number'],
    };
  }

  // Boarding & Ride Complete Emails
  if (/(board|boarding|complete|completed|ride|scan|email|mail|বোর্ডিং|রাইড|ইমেল|মেসেজ)/i.test(q)) {
    return {
      reply: useBn
        ? 'আপনার টিকিট কনফার্ম হলে, বাসে ওঠার সময় কন্ডাক্টর QR স্ক্যান করে Boarding কনফার্ম করলে এবং গন্তব্যে পৌঁছে Ride Complete করলে—প্রতিটি ধাপে আপনার রেজিস্টার্ড ইমেলে স্বয়ংক্রিয়ভাবে মেসেজ চলে যাবে! এছাড়া বাস ছাড়ার ২ ঘণ্টা আগেও অটোমেটিক রিমাইন্ডার ইমেল পাঠানো হয়।'
        : 'Automatic emails are sent to your registered email at every milestone: (1) Booking Receipt, (2) Owner Confirmation, (3) Boarding Verified when scanned onboard, (4) Ride Completed upon drop-off, plus a 2-hour pre-departure reminder!',
      quickReplies: useBn
        ? ['PDF রসিদ কীভাবে ডাউনলোড করব?', 'লাইভ বাস ট্র্যাক কীভাবে করব?', 'বাসে খাবার অর্ডার কীভাবে করব?']
        : ['How do I download PDF receipt?', 'How to track my bus live?', 'How to order food onboard?'],
    };
  }

  // Routes & Available Buses
  if (/(route|bus|buses|city|cities|digha|puri|bhubaneswar|siliguri|darjeeling|durgapur|asansol|haldia|kharagpur|mandarmani|santiniketan|malda|berhampore|bakkhali|kolkata|রুট|বাস|দিঘা|পুরী|ভুবনেশ্বর|শিলিগুড়ি|দার্জিলিং|আসানসোল|মালদা|বহরমপুর|বকখালি|কলকাতা)/i.test(q)) {
    return {
      reply: useBn
        ? 'আমাদের ১৫টি শহরের মধ্যে প্রতিটি রুটেই (২১০টি আসা-যাওয়া ও ইন্টারসিটি রুট) সরাসরি বাস উপলব্ধ আছে: কলকাতা, দিঘা, পুরী, ভুবনেশ্বর, শিলিগুড়ি, দার্জিলিং, দুর্গাপুর, আসানসোল, হলদিয়া, খড়গপুর, মন্দারমণি, শান্তিনিকেতন, মালদা, বহরমপুর ও বকখালি। হোম পেজে From ও To শহর বেছে নিয়ে "Search Buses" ক্লিক করুন।'
        : 'Sagarika Express operates direct buses across ALL 210 route combinations between our 15 cities: Kolkata (Esplanade), Digha, Puri, Bhubaneswar, Siliguri, Darjeeling, Durgapur, Asansol, Haldia, Kharagpur, Mandarmani, Santiniketan, Malda, Berhampore, and Bakkhali. Pick any From & To city on the Home page to browse live AC Seater, Volvo Multi-Axle, and AC Sleeper buses.',
      quickReplies: useBn
        ? ['ভাড়া ও পেমেন্ট পদ্ধতি', 'টিকিট ক্যান্সেল ও রিফান্ড নিয়ম', 'PDF রসিদ কীভাবে ডাউনলোড করব?']
        : ['Fare & payment methods', 'Cancellation & refund policy', 'How do I download PDF receipt?'],
    };
  }

  // Cancellation & Refund Policy
  if (/(cancel|refund|money back|policy|fee|charge|ক্যান্সেল|রিফান্ড|বাতিল|টাকা ফেরত)/i.test(q)) {
    return {
      reply: useBn
        ? 'রিফান্ড নীতিমালা: প্যাসেঞ্জার নিজে ক্যান্সেল রিকোয়েস্ট করলে ২% ক্যান্সেলেশন চার্জ কেটে ৯৮% টাকা রিফান্ড দেওয়া হয় (বোর্ডিং-এর আগে)। ওনার যদি সরাসরি ক্যান্সেল করেন, তবে ১০০% সম্পূর্ণ রিফান্ড দেওয়া হয়। ক্যাশ বুকিং ক্যান্সেল করলে কোনো অনলাইন চার্জ কাটা হয় না।'
        : 'Refund Policy: Passenger-requested cancellations (before boarding) receive a 98% refund (2% cancellation fee). If the bus owner cancels directly, you receive a 100% full refund. Cash-at-boarding cancellations incur ₹0 online deduction.',
      quickReplies: useBn
        ? ['হেল্পলাইন ও হোয়াটসঅ্যাপ', 'ভাড়া ও পেমেন্ট পদ্ধতি', 'কোন কোন রুটে বাস আছে?']
        : ['Helpline & WhatsApp', 'Fare & payment methods', 'Which routes have buses?'],
    };
  }

  // Fare / Payment / UPI / Cash
  if (/(fare|price|cost|upi|pay|payment|cash|card|gst|ভাড়া|দাম|পেমেন্ট|ক্যাশ)/i.test(q)) {
    return {
      reply: useBn
        ? 'ভাড়ার সাথে কেবল ৫% সরকারি GST যুক্ত হয়—কোনো অতিরিক্ত প্ল্যাটফর্ম বা কনভিনিয়েন্স ফি (₹0) নেই! আপনি UPI QR (9547048385-1@naviaxis), কার্ড, নেটব্যাংকিং অথবা Cash at Boarding-এ পেমেন্ট করতে পারবেন।'
        : 'Fares include 5% statutory GST with ₹0 convenience fee. You can pay via UPI QR (9547048385-1@naviaxis), Debit/Credit Card, NetBanking, or Cash at Boarding. Base fares start from ₹240 depending on corridor and coach class.',
      quickReplies: useBn
        ? ['টিকিট ক্যান্সেল ও রিফান্ড নিয়ম', 'PDF রসিদ কীভাবে ডাউনলোড করব?', 'কোন কোন রুটে বাস আছে?']
        : ['Cancellation & refund policy', 'How do I download PDF receipt?', 'Which routes have buses?'],
    };
  }

  // Helpline / Contact / WhatsApp / Owner
  if (/(help|contact|phone|call|whatsapp|owner|support|helpline|নম্বর|যোগাযোগ|হেল্পলাইন|হোয়াটসঅ্যাপ)/i.test(q)) {
    return {
      reply: useBn
        ? '২৪×৭ সাগরিকা এক্সপ্রেস হেল্পলাইন: 1800-345-8420 এবং ওনার হোয়াটসঅ্যাপ ডেস্ক: +91 9547048385। যেকোনো জরুরি প্রয়োজনে কল বা হোয়াটসঅ্যাপ করতে পারেন।'
        : 'Sagarika Express 24×7 Helpline: 1800-345-8420 | Owner WhatsApp Support Desk: +91 9547048385 | Boarding Hub: Kolkata Esplanade Terminus.',
      quickReplies: fallbackQuickReplies,
    };
  }

  // Default smart helpful fallback
  return {
    reply: useBn
      ? `আপনার প্রশ্নটি ("${cleaned.slice(0, 60)}") বুঝতে পেরেছি! দ্রুত সাহায্যের জন্য নিচের যেকোনো বিষয় বেছে নিন, অথবা সরাসরি আমাদের ২৪×৭ হেল্পলাইন 1800-345-8420 বা হোয়াটসঅ্যাপ +91 9547048385-এ যোগাযোগ করুন।`
      : `Thanks for reaching out about "${cleaned.slice(0, 60)}"! Choose a topic below for instant help with routes, PDF receipts, live bus GPS tracking, luggage tags, food orders, or refunds—or call our 24×7 helpline at 1800-345-8420 (WhatsApp: +91 9547048385).`,
    quickReplies: fallbackQuickReplies,
  };
}
