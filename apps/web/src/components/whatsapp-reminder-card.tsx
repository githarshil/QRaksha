"use client";

import { FormEvent } from "react";
import {
  WhatsappLogo,
  PaperPlaneRight,
  CheckCircle,
  WarningCircle,
  SpinnerGap,
} from "@phosphor-icons/react";
import { GuardianAlertResponse } from "@qraksha/shared";

export interface WhatsAppReminderCardProps {
  enabled: boolean;
  onToggle: () => void;
  phone: string;
  onPhoneChange: (value: string) => void;
  isSending: boolean;
  result: GuardianAlertResponse | null;
  error: string | null;
  hasScannedVerdict: boolean;
  onSendNow: () => void;
}

export function WhatsAppReminderCard({
  enabled,
  onToggle,
  phone,
  onPhoneChange,
  isSending,
  result,
  error,
  hasScannedVerdict,
  onSendNow,
}: WhatsAppReminderCardProps) {
  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSendNow();
  };

  return (
    <section
      aria-label="Guardian WhatsApp Alert"
      className="card-glass px-4 py-3 rounded-[16px] border border-[var(--surface-border)] mb-4 transition-colors"
    >
      {/* Header Row with Toggle Switch */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-[4px] border border-[var(--line-dark)] bg-[var(--brand)]/10 text-[var(--brand)] flex items-center justify-center shrink-0">
            <WhatsappLogo className="w-4 h-4" weight="regular" />
          </div>
          <div className="min-w-0">
            <span className="block text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--brand)] font-medium">
              Guardian WhatsApp Alert
            </span>
            <span className="block text-xs text-[var(--text-secondary)] truncate">
              {enabled
                ? "Auto-notifies shop & QR status on scan"
                : "Off — toggle to alert guardian on scan"}
            </span>
          </div>
        </div>

        {/* Toggle Switch Button — DESIGN.md radius/brand/focus-ring */}
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Toggle Guardian WhatsApp alert on QR scan"
          onClick={onToggle}
          className={`relative inline-flex items-center w-12 h-7 rounded-[4px] border transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2 ${
            enabled
              ? "bg-[var(--brand)] border-[var(--brand)]"
              : "bg-[var(--bg-app-subtle)] border-[var(--surface-border)]"
          }`}
        >
          <span className="sr-only">Enable Guardian WhatsApp Alert on QR Scan</span>
          <span
            aria-hidden="true"
            className={`inline-block w-5 h-5 rounded-[2px] transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              enabled
                ? "translate-x-[22px] bg-[var(--bg-ink)]"
                : "translate-x-[3px] bg-[var(--text-secondary)]"
            }`}
          />
        </button>
      </div>

      {/* Collapsible Config & Manual Trigger when Toggle is ON */}
      {enabled && (
        <form
          onSubmit={handleSubmit}
          className="mt-3.5 pt-3.5 border-t border-[var(--surface-border)] flex flex-col gap-3"
        >
          <div className="flex flex-col gap-1">
            <label
              htmlFor="guardian-whatsapp-to"
              className="text-[11px] font-mono uppercase tracking-[0.12em] text-[var(--text-secondary)]"
            >
              Guardian WhatsApp (E.164)
            </label>
            <input
              id="guardian-whatsapp-to"
              type="tel"
              required
              value={phone}
              onChange={(e) => onPhoneChange(e.target.value)}
              placeholder="+919876543210"
              className="w-full h-10 px-3 rounded-[4px] bg-[var(--bg-app-subtle)] border border-[var(--surface-border)] focus:border-[var(--brand)] focus:outline-none text-sm font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors"
            />
          </div>

          <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
            On each QR scan, sends the merchant&apos;s shop name and whether the sticker is{" "}
            <span className="font-mono text-[var(--ok)]">VERIFIED</span>,{" "}
            <span className="font-mono text-[var(--warn)]">TRUST BUILDING</span>,{" "}
            <span className="font-mono text-[var(--text-primary)]">UNVERIFIED</span>, or{" "}
            <span className="font-mono text-[var(--danger)]">WARNING</span>.
          </p>

          {/* Primary CTA Button — DESIGN.md Section 5 */}
          <button
            type="submit"
            disabled={isSending}
            className="w-full min-h-[44px] px-4 rounded-[4px] bg-[var(--brand)] hover:bg-[var(--brand-soft)] active:bg-[var(--brand-deep)] disabled:opacity-60 text-[var(--bg-ink)] font-mono text-xs font-semibold uppercase tracking-[0.12em] flex items-center justify-center gap-2 transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:shadow-[0_0_24px_rgba(255,75,31,0.35)] cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--brand)] focus-visible:outline-offset-2"
          >
            {isSending ? (
              <>
                <SpinnerGap className="w-4 h-4 animate-spin" weight="bold" />
                Sending Guardian Alert…
              </>
            ) : (
              <>
                <PaperPlaneRight className="w-4 h-4" weight="bold" />
                {hasScannedVerdict ? "Resend Guardian Alert" : "Send Test Guardian Alert"}
              </>
            )}
          </button>

          {/* Success Feedback (semantic --ok) */}
          {result && (
            <div
              role="status"
              className="p-3 rounded-[4px] border border-[var(--ok)]/40 bg-[var(--ok)]/10 flex items-start gap-2.5 text-xs"
            >
              <CheckCircle className="w-4 h-4 text-[var(--ok)] shrink-0 mt-0.5" weight="bold" />
              <div className="min-w-0">
                <p className="font-mono uppercase tracking-wider text-[11px] text-[var(--ok)] font-semibold">
                  Guardian Alert {result.status}
                </p>
                <p className="text-[11px] text-[var(--text-primary)] mt-1 leading-relaxed">
                  {result.body}
                </p>
                <p className="font-mono text-[10px] text-[var(--text-secondary)] truncate mt-1">
                  SID: {result.messageSid}
                </p>
              </div>
            </div>
          )}

          {/* Error Feedback (semantic --danger) */}
          {error && (
            <div
              role="alert"
              className="p-3 rounded-[4px] border border-[var(--danger)]/40 bg-[var(--danger)]/10 flex items-start gap-2.5 text-xs"
            >
              <WarningCircle
                className="w-4 h-4 text-[var(--danger)] shrink-0 mt-0.5"
                weight="bold"
              />
              <p className="text-[var(--text-primary)] leading-relaxed">{error}</p>
            </div>
          )}
        </form>
      )}
    </section>
  );
}
