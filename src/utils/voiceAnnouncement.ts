/**
 * Post-payment automatic voice announcement utility using the Web Speech API.
 * Speaks clearly right after a passenger completes booking/payment so they know
 * their ticket has been sent for owner verification.
 */

export function isVoiceAnnouncementSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  );
}

/**
 * Pure message builder (unit-tested) for the post-payment voice alert.
 */
export function buildPostBookingVoiceMessage(pnr?: string): string {
  const cleanPnr = typeof pnr === 'string' ? pnr.trim() : '';
  if (cleanPnr) {
    return `Payment received. Your ticket ${cleanPnr} is sent for owner verification. Thank you for booking with Sagarika Express. Happy journey!`;
  }
  return 'Payment received. Your ticket is sent for owner verification. Thank you for booking with Sagarika Express. Happy journey!';
}

export function stopVoiceAnnouncement(): void {
  if (!isVoiceAnnouncementSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore speech synthesis cancellation errors in restricted browsers
  }
}

export function speakOwnerVerificationNotice(
  pnr?: string,
  callbacks?: {
    onStart?: () => void;
    onEnd?: () => void;
    onError?: () => void;
  }
): boolean {
  if (!isVoiceAnnouncementSupported()) {
    callbacks?.onError?.();
    return false;
  }

  try {
    window.speechSynthesis.cancel();
    const utterance = new window.SpeechSynthesisUtterance(
      buildPostBookingVoiceMessage(pnr)
    );
    utterance.lang = 'en-IN';
    utterance.rate = 0.96;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;

    const voices = window.speechSynthesis.getVoices();
    const preferredVoice =
      voices.find((v) => /en[-_]IN/i.test(v.lang)) ??
      voices.find((v) => /^en/i.test(v.lang));
    if (preferredVoice) {
      utterance.voice = preferredVoice;
    }

    utterance.onstart = () => callbacks?.onStart?.();
    utterance.onend = () => callbacks?.onEnd?.();
    utterance.onerror = () => callbacks?.onError?.();

    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    callbacks?.onError?.();
    return false;
  }
}
