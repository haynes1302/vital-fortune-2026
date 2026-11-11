import React, { useState } from 'react';
import { 
  FileText, 
  Check, 
  AlertCircle, 
  ArrowRight, 
  LogOut, 
  Sparkles, 
  ShieldCheck 
} from 'lucide-react';
import { supabase } from '../supabase';

interface TermsGateProps {
  userEmail: string;
  onAccepted: () => Promise<void>;
  onLogout: () => Promise<void>;
}

export const TermsGate: React.FC<TermsGateProps> = ({
  userEmail,
  onAccepted,
  onLogout,
}) => {
  const [hasAgreedTerms, setHasAgreedTerms] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleAcknowledgeAndProceed = async () => {
    if (!hasAgreedTerms) {
      setErrorMessage('Please check the acknowledgement box to accept the Terms & Conditions.');
      return;
    }

    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      // 1. Retrieve authenticated session Bearer token from Supabase
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;

      if (!token) {
        throw new Error('Authentication session token is missing. Please sign in again.');
      }

      // 2. Call the protected POST /api/auth/acknowledge-tnc endpoint with participant's Bearer token
      const res = await fetch('/api/auth/acknowledge-tnc', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
      });

      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.success) {
        const errorDetail = data?.message || data?.error || 'Failed to record Terms & Conditions acceptance in database.';
        throw new Error(errorDetail);
      }

      // 3. Only unlock the application after the API returns success: true AND the authorization state has refreshed
      await onAccepted();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to record acceptance. Please try again.';
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#050811] text-slate-100 flex flex-col justify-center items-center px-4 py-8 sm:py-12 relative overflow-hidden selection:bg-amber-500 selection:text-slate-950">
      {/* Background ambient gala lights */}
      <div className="fixed top-1/4 left-1/4 w-96 h-96 bg-amber-500/10 rounded-full blur-[130px] pointer-events-none" />
      <div className="fixed bottom-1/4 right-1/4 w-96 h-96 bg-rose-600/10 rounded-full blur-[130px] pointer-events-none" />

      <div className="relative w-full max-w-2xl bg-gradient-to-b from-slate-900/95 via-slate-900/95 to-slate-950/95 border border-amber-500/40 rounded-3xl p-5 sm:p-7 shadow-2xl backdrop-blur-xl gold-border-glow flex flex-col max-h-[92vh]">
        
        {/* Header */}
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0 shadow-inner">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[10px] font-semibold tracking-wider uppercase mb-1">
                <Sparkles className="w-3 h-3 text-amber-400" />
                <span>Mandatory Acknowledgement</span>
              </div>
              <h1 className="font-serif-gala text-lg sm:text-xl font-black text-white tracking-wide gold-gradient-text uppercase">
                Terms and Conditions
              </h1>
              <p className="text-xs text-slate-400">
                Logged in as: <strong className="text-amber-300">{userEmail}</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            disabled={isSubmitting}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white text-xs font-semibold tracking-wider transition-colors cursor-pointer disabled:opacity-50"
            title="Sign Out"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>

        {/* Error message banner */}
        {errorMessage && (
          <div className="mt-3 p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2.5 shrink-0 animate-in fade-in">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div className="leading-relaxed flex-1">
              <strong>Action Required:</strong> {errorMessage}
            </div>
          </div>
        )}

        {/* Scrollable Terms Content */}
        <div className="mt-4 flex-1 overflow-y-auto pr-2 sm:pr-3 text-xs sm:text-[13px] text-slate-300 leading-relaxed space-y-4 bg-slate-950/60 p-4 rounded-2xl border border-slate-800/80 scrollbar-thin scrollbar-thumb-slate-700">
          <p className="italic text-slate-300 font-medium">
            The 2026 Vital Dinner Lucky Draw (hereinafter referred to as “the Lucky Draw”) is organized by the HLT. (“the Organizer”). By participating in the Lucky Draw, the participant(s) shall be deemed to have read, understood and agreed to bound by these terms and conditions.
          </p>

          <div>
            <h3 className="font-bold text-amber-300 uppercase tracking-wider text-xs mb-1.5 flex items-center gap-1.5">
              <span>1. Eligibility</span>
            </h3>
            <div className="space-y-1.5 pl-2 text-slate-300">
              <p><strong>1.1.</strong> The Lucky Draw is open to individuals who fulfil the following requirements:</p>
              <p className="pl-3"><strong>a.</strong> He/she is a confirmed employee of HLT.</p>
              <p className="pl-3"><strong>b.</strong> He/she is invited to 2026 Vital Annual Dinner as a participant, not guest.</p>
              <p><strong>1.2.</strong> Guest are defined as the specially invited guests by Management and employees’ immediate family members who are <strong>NOT eligible</strong> to participate in Lucky Draw.</p>
            </div>
          </div>

          <div>
            <h3 className="font-bold text-amber-300 uppercase tracking-wider text-xs mb-1.5 flex items-center gap-1.5">
              <span>2. Prizes*</span>
            </h3>
            <div className="space-y-1.5 pl-2 text-slate-300">
              <p><strong>2.1.</strong> Eligible participants will draw lucky draw item at the registration on 9 January 2026, 6:30pm – 7.30pm with the lucky draw method set up by Event Planner.</p>
              <p><strong>2.2.</strong> A total of fifty four (54) prizes (each, a ”Prize”) will be given out to eligible participants and each participant will be able to win only one (1) Prize.</p>
              <p><strong>2.3.</strong> Color and technical specifications of prizes may vary at Organizer’s discretion. The Organizer shall not be required to entertain any requests pertaining to the color, model, or technical specifications of the prizes.</p>
              <p><strong>2.4.</strong> Prizes are non-transferable, non-replaceable and non-exchangeable for cash, credit, or any other items, partially or wholly.</p>
              <p><strong>2.5.</strong> Organizer may, at its sole discretion, exchange or substitute the Prize for another prize of equivalent or similar value at any time without prior notice. Organizer makes no representation or warranty whatsoever in respect of the Prizes, whether as to the quality, merchantability or fitness for purpose or performance or otherwise whatsoever. Organizer is not an agent of the supplier of the products comprising the Prizes or vice versa. Any dispute arising out of or in connection with the quality, merchantability or fitness of the Prize should be resolved directly with the supplier. Any product warranty and/or use of the Prize are subject to the separate terms and conditions of the supplier.</p>
              <p className="pl-3 text-slate-400"><strong>2.5.1.</strong> To avoid stock shortage, some prizes were purchased one month ago. Any warranty for said prizes is subject to availability.</p>
              <p><strong>2.6.</strong> Prizes may be subject to additional terms and conditions, and participants agree to comply with all terms and conditions applicable to the prizes.</p>
            </div>
          </div>

          <div>
            <h3 className="font-bold text-amber-300 uppercase tracking-wider text-xs mb-1.5 flex items-center gap-1.5">
              <span>3. Prize Redemption</span>
            </h3>
            <div className="space-y-1.5 pl-2 text-slate-300">
              <p><strong>3.1.</strong> Eligible participants of Annual Dinner are required to redeem the Prize in person according to the instructions provided to him/her by the Organizer within the day and time of Annual Dinner (“the Redemption Period”).</p>
              <p><strong>3.2.</strong> Employees who are absent from Annual Dinner are required to redeem the Prize in person according to the instructions provided to him/her by the Organizer within thirty (30) days from the date of announcement (“the Redemption Period”) and may be required to bear the costs of delivery, if any.</p>
              <p className="pl-3 text-slate-400"><strong>3.2.1.</strong> Absent employees who wish to have their colleagues to collect the Prize on behalf are allowed to do so upon the presentation of a written consent from the said employee. The representative shall also sign an acknowledgement of receipt with the Organizer.</p>
              <p><strong>3.3.</strong> Winners who fail, refuse and/or neglect to redeem the prizes within the Redemption Period shall have their prizes forfeited. The Organizer reserves the right to deal with all forfeited prizes in any manner deemed fit.</p>
            </div>
          </div>

          <div>
            <h3 className="font-bold text-amber-300 uppercase tracking-wider text-xs mb-1.5 flex items-center gap-1.5">
              <span>4. Personal Data*</span>
            </h3>
            <div className="space-y-1.5 pl-2 text-slate-300">
              <p><strong>4.1.</strong> The Winners consent to Organizer disclosing and/or publishing their names, particulars and pictures/photographs in any manner which Organizer may deem fit for publicity purposes. The Winners shall cooperate with and participate in such publicity activity organized by Organizer without any compensation whatsoever and in such manner as Organizer deems fit. In addition, by participating in this Lucky Draw, each participant consents to Organizer disclosing his/her name, NRIC/passport number or any of his/her personal information to any third-party where necessary. The Organizer may reasonably consider appropriate or necessary in connection with administering the Lucky Draw, verification of participant eligibility, and processing prize distribution.</p>
              <p><strong>4.2.</strong> All personal data collected will be processed strictly in accordance with applicable personal data protection laws and company event guidelines.</p>
            </div>
          </div>

          <div>
            <h3 className="font-bold text-amber-300 uppercase tracking-wider text-xs mb-1.5 flex items-center gap-1.5">
              <span>5. General Conditions</span>
            </h3>
            <div className="space-y-1.5 pl-2 text-slate-300">
              <p><strong>5.1.</strong> The Organizer reserves the right to amend, alter, or terminate these terms and conditions, or to cancel, terminate, modify or suspend the Lucky Draw at any time without prior notice.</p>
              <p><strong>5.2.</strong> In the event of any dispute arising out of or in connection with the Lucky Draw, the decision of the Organizer shall be final, binding and conclusive on all participants. No correspondence or appeal will be entertained.</p>
              <p><strong>5.3.</strong> By participating in the Lucky Draw, each participant agrees to release and hold harmless the Organizer, its directors, officers, employees, and agents from and against any claims, losses, damages, or liabilities arising out of or in connection with participation in the Lucky Draw or the acceptance, use, or misuse of any prize.</p>
            </div>
          </div>
        </div>

        {/* Checkbox acknowledgement section */}
        <div className="mt-4 pt-3.5 border-t border-slate-800 shrink-0">
          <label className="flex items-start gap-3 cursor-pointer group select-none">
            <div className="relative flex items-center justify-center shrink-0 mt-0.5">
              <input
                type="checkbox"
                checked={hasAgreedTerms}
                onChange={(e) => {
                  setHasAgreedTerms(e.target.checked);
                  if (e.target.checked) setErrorMessage(null);
                }}
                disabled={isSubmitting}
                className="sr-only"
              />
              <div className={`w-5 h-5 rounded-md border transition-all flex items-center justify-center ${
                hasAgreedTerms 
                  ? 'bg-amber-400 border-amber-300 text-slate-950 shadow-sm shadow-amber-500/40' 
                  : 'bg-slate-950 border-slate-600 group-hover:border-amber-400/70'
              }`}>
                {hasAgreedTerms && <Check className="w-3.5 h-3.5 stroke-[3]" />}
              </div>
            </div>
            <div className="text-xs sm:text-sm text-slate-200 leading-snug">
              I have read, understood and agreed to be bound by the <strong className="text-amber-300">Terms and Conditions</strong> of the 2026 Vital Dinner Lucky Draw.
            </div>
          </label>

          {!hasAgreedTerms && (
            <div className="text-[11px] text-amber-400/80 mt-1.5 pl-8">
              * You must acknowledge and check the box above to enter the Lucky Draw application.
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <ShieldCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>Cryptographically verified participant session</span>
          </div>

          <button
            type="button"
            onClick={handleAcknowledgeAndProceed}
            disabled={!hasAgreedTerms || isSubmitting}
            className="py-2.5 px-5 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-500 hover:from-amber-300 hover:to-yellow-400 text-slate-950 font-bold text-xs tracking-wider uppercase shadow-lg gold-border-glow transition-all active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <div className="w-3.5 h-3.5 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                <span>Recording Acceptance...</span>
              </>
            ) : (
              <>
                <span>Agree & Enter Application</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>

      </div>
    </div>
  );
};
