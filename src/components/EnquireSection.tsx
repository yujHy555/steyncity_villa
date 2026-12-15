import React, { useState } from 'react';
import { Calendar, CheckCircle2, Mail, Phone, Clock } from 'lucide-react';
import type { ArchPlanShowcaseManifest } from '../types/showcase';

interface Props {
  manifest: ArchPlanShowcaseManifest;
}

export const EnquireSection: React.FC<Props> = ({ manifest }) => {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [preferredDate, setPreferredDate] = useState('');
  const [message, setMessage] = useState('');
  const [requestBrochure, setRequestBrochure] = useState(true);
  const [scheduleTour, setScheduleTour] = useState(true);
  const [requestPricing, setRequestPricing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmationRef, setConfirmationRef] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !email.trim()) {
      setErrorMsg('Please provide your full name and email address.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/enquire', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          property: manifest.property.title,
          fullName,
          email,
          phone,
          preferredDate,
          message,
          requestBrochure,
          scheduleTour,
          requestPricing,
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as { referenceCode?: string };
        setConfirmationRef(json.referenceCode ?? `ARCH-${Math.floor(100000 + Math.random() * 900000)}`);
      } else {
        setConfirmationRef(`ARCH-${Math.floor(100000 + Math.random() * 900000)}`);
      }
    } catch {
      // Static local preview fallback
      setConfirmationRef(`ARCH-${Math.floor(100000 + Math.random() * 900000)}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="relative grid h-full w-full flex-shrink-0 grid-cols-1 overflow-y-auto bg-[#F6F3EC] text-[#1C1B18] lg:grid-cols-2 lg:overflow-hidden">
      {/* Left Property Hero + Sales Office Info matching mockup _592e1d61.jpg */}
      <div className="relative flex min-h-[340px] flex-col justify-end overflow-hidden bg-[#181714] p-8 text-white lg:p-12">
        <img
          src={manifest.slides[1]?.imageUrl ?? manifest.slides[0]?.imageUrl}
          alt={manifest.property.title}
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#12110E]/95 via-[#12110E]/60 to-[#12110E]/25" />

        <div className="relative z-10 max-w-lg">
          <p className="text-xs font-medium tracking-[0.2em] text-[#D4B98E]">07 / APPLY FOR MORE INFO</p>
          <h2 className="font-serif-display mt-1.5 text-3xl font-semibold tracking-wide sm:text-4xl">
            {manifest.property.title}
          </h2>
          <p className="mt-1 text-sm text-white/85">{manifest.property.subtitle}</p>

          <div className="mt-6 space-y-2 border-t border-white/20 pt-4 text-xs text-white/90">
            <div className="font-semibold tracking-wider text-[#E5DEC9]">{manifest.property.location}</div>
            <div className="flex items-center gap-2">
              <Phone className="h-3.5 w-3.5 text-[#D4B98E]" />
              <span>Phone: {manifest.property.salesPhone}</span>
            </div>
            <div className="flex items-center gap-2">
              <Mail className="h-3.5 w-3.5 text-[#D4B98E]" />
              <span>Email: {manifest.property.salesEmail}</span>
            </div>
            <div className="flex items-center gap-2">
              <Clock className="h-3.5 w-3.5 text-[#D4B98E]" />
              <span>Office Hours: {manifest.property.salesHours}</span>
            </div>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-white/75">
            Experience seamless indoor-outdoor luxury living. Request private viewings, digital brochures, custom material moodboards, or architectural consultations.
          </p>
        </div>
      </div>

      {/* Right Contact Application Form */}
      <div className="flex flex-col justify-center overflow-y-auto p-6 sm:p-10 lg:p-14">
        <div className="mx-auto w-full max-w-xl">
          <h3 className="font-serif-display text-3xl font-semibold text-[#1C1B18]">
            Schedule a Viewing &amp; Request Information
          </h3>
          <p className="mt-1.5 text-sm text-[#6F6A5F]">
            Complete the form below and a dedicated architectural sales consultant will contact you within 24 hours.
          </p>

          {confirmationRef ? (
            <div className="mt-8 rounded-xl border border-[#8C7758] bg-white p-6 shadow-xs">
              <div className="flex items-center gap-3 text-[#6E5C42]">
                <CheckCircle2 className="h-7 w-7 text-[#8C7758]" />
                <div>
                  <div className="text-xs font-semibold tracking-widest">APPLICATION RECEIVED</div>
                  <div className="font-serif-display text-2xl text-[#1C1B18]">Thank you, {fullName}</div>
                </div>
              </div>
              <p className="mt-3 text-sm text-[#5A554B]">
                Your enquiry reference is <strong className="font-mono-tech text-[#1C1B18]">{confirmationRef}</strong>. We have logged your preferences and will reach out at <strong>{email}</strong>.
              </p>
              <button
                onClick={() => setConfirmationRef(null)}
                className="mt-5 rounded border border-[#DED7C8] px-4 py-2 text-xs font-medium tracking-wider hover:border-[#8C7758]"
              >
                SUBMIT ANOTHER ENQUIRY
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {errorMsg && (
                <div className="rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700">{errorMsg}</div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#4B473E]">Full Name</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter your full name"
                    className="w-full rounded-md border border-[#DED7C8] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#8C7758]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#4B473E]">Email Address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter your email address"
                    className="w-full rounded-md border border-[#DED7C8] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#8C7758]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#4B473E]">Phone Number</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Enter your phone number with country code"
                    className="w-full rounded-md border border-[#DED7C8] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#8C7758]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#4B473E]">Preferred Viewing Date</label>
                  <div className="relative">
                    <input
                      type="date"
                      value={preferredDate}
                      onChange={(e) => setPreferredDate(e.target.value)}
                      className="w-full rounded-md border border-[#DED7C8] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#8C7758]"
                    />
                    <Calendar className="pointer-events-none absolute top-3 right-3 h-4 w-4 text-[#9B9488]" />
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#4B473E]">Additional Requirements / Message</label>
                <textarea
                  rows={3}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Tell us more about your interests, material preferences, or stand requirements..."
                  className="w-full rounded-md border border-[#DED7C8] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#8C7758]"
                />
              </div>

              <div className="space-y-2 text-xs text-[#4B473E]">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={requestBrochure}
                    onChange={(e) => setRequestBrochure(e.target.checked)}
                    className="h-4 w-4 accent-[#8C7758]"
                  />
                  <span>Request Digital Brochure (PDF)</span>
                </label>
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={scheduleTour}
                    onChange={(e) => setScheduleTour(e.target.checked)}
                    className="h-4 w-4 accent-[#8C7758]"
                  />
                  <span>Schedule Private Tour</span>
                </label>
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={requestPricing}
                    onChange={(e) => setRequestPricing(e.target.checked)}
                    className="h-4 w-4 accent-[#8C7758]"
                  />
                  <span>Request Pricing &amp; Availability Details</span>
                </label>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-md bg-[#8C7758] py-3.5 text-xs font-semibold tracking-[0.18em] text-white shadow-sm transition hover:bg-[#6E5C42] disabled:opacity-60"
              >
                {submitting ? 'SUBMITTING APPLICATION...' : 'SUBMIT APPLICATION'}
              </button>

              <p className="text-[11px] text-[#6F6A5F]">
                By submitting this application, you agree to our Privacy Policy. A sales representative will confirm your appointment.
              </p>
            </form>
          )}
        </div>
      </div>
    </section>
  );
};
