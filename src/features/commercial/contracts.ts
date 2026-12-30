/**
 * Commercial contracts — planned Dodo Payments checkout and server-side
 * licence handling. Type-only: no checkout session, payment, webhook handler
 * or key validation exists in this build.
 *
 * Security boundary:
 *   - Dodo API keys, webhook secrets and license signing keys are server-only.
 *   - Checkout is created by our backend; the browser only receives a hosted
 *     checkout URL returned by Dodo.
 *   - Licence validation and device activation happen server-side. The desktop
 *     app must never decide on its own that a licence is valid.
 */

import type { PlanId } from "./plans";

export type PaymentProvider = "dodo";

export type BillingInterval = "one_time" | "monthly";

export type CheckoutStatus = "pending" | "paid" | "failed" | "expired" | "refunded";

export type LicenseStatus = "active" | "revoked" | "expired" | "pending_activation";

export interface CheckoutRequest {
  planId: PlanId;
  billing: BillingInterval;
  /** Optional prefill; the provider collects the final billing details. */
  email?: string;
  successUrl: string;
  cancelUrl: string;
}

export interface CheckoutSession {
  id: string;
  provider: PaymentProvider;
  planId: PlanId;
  status: CheckoutStatus;
  /** Hosted Dodo checkout URL. Never a locally simulated payment form. */
  checkoutUrl: string;
}

/** Verified server-side after checking the Dodo webhook signature. */
export interface PaymentWebhookEvent {
  id: string;
  provider: PaymentProvider;
  type: "checkout.completed" | "subscription.renewed" | "subscription.cancelled" | "payment.refunded";
  /** Provider event timestamp, ISO 8601. */
  occurredAt: string;
  payload: unknown;
}

export interface DeviceActivation {
  deviceId: string;
  deviceName?: string;
  activatedAt: string;
  lastSeenAt: string;
}

export interface LicenseRecord {
  licenseId: string;
  planId: PlanId;
  status: LicenseStatus;
  issuedAt: string;
  /** `null` for a one-time/lifetime licence. */
  expiresAt: string | null;
  maxDevices: number;
  activations: readonly DeviceActivation[];
}

export interface ActivationRequest {
  licenseKey: string;
  deviceId: string;
  deviceName?: string;
  appVersion: string;
}

export interface ActivationResult {
  license: LicenseRecord;
  /** Short-lived token issued by the server after activation; refreshed server-side. */
  sessionToken: string;
}

/**
 * Server-only boundary. The first implementation will live in the API layer
 * and talk to Dodo Payments; it must not be imported from client components.
 */
export interface LicenseService {
  createCheckout(request: CheckoutRequest): Promise<CheckoutSession>;
  handlePaymentWebhook(rawBody: string, signatureHeader: string): Promise<void>;
  activate(request: ActivationRequest): Promise<ActivationResult>;
  verify(sessionToken: string): Promise<LicenseRecord>;
  deactivate(licenseKey: string, deviceId: string): Promise<LicenseRecord>;
  issueLicenseForPaidCheckout(checkoutId: string): Promise<LicenseRecord>;
}
