"use server";

import { headers } from "next/headers";
import {
  verifyOtpDispatchAllowed,
  evaluateRateLimit,
  RATE_LIMIT_POLICIES,
  extractClientIp,
  hashRateLimitKey,
} from "@/lib/server/rate-limit";

/**
 * ============================================================================
 * BIZTRIX STEP 3C.2 — AUTHENTICATION & OTP PRE-DISPATCH RATE LIMIT ACTIONS
 * ============================================================================
 * Server actions providing distributed, multi-instance rate limiting and abuse
 * deterrence before triggering costly third-party or client-side auth operations
 * (e.g. Firebase Phone SMS dispatch, email brute-force protection).
 * ============================================================================
 */

export interface PreDispatchCheckResult {
  allowed: boolean;
  retryAfterSeconds?: number;
  error?: string;
  reason?: "LIMIT_EXCEEDED" | "COOLDOWN_ACTIVE" | "STORAGE_UNAVAILABLE";
}

/**
 * Server-enforced verification before Firebase Phone Auth initiates SMS dispatch.
 * Enforces:
 * - 3 attempts per phone per 15 minutes.
 * - Minimum 60-second cooldown between consecutive SMS requests.
 * - IP burst protection.
 */
export async function checkPhoneOtpDispatchAllowedAction(params: {
  phoneNumber: string;
  purpose?: string;
}): Promise<PreDispatchCheckResult> {
  const { phoneNumber, purpose = "phone_auth" } = params;

  if (!phoneNumber || typeof phoneNumber !== "string") {
    return {
      allowed: false,
      error: "Phone number is required.",
    };
  }

  let clientIp = "unknown_ip";
  try {
    const h = await headers();
    clientIp = extractClientIp(() => Object.fromEntries(h.entries()));
  } catch {
    // In environments or test mocks where headers() is unavailable
  }

  const result = await verifyOtpDispatchAllowed({
    phone: phoneNumber,
    clientIp,
    purpose,
  });

  return {
    allowed: result.allowed,
    retryAfterSeconds: result.retryAfterSeconds,
    error: result.error,
    reason: result.reason,
  };
}

/**
 * Pre-flight check for email login attempts to deter distributed credential stuffing.
 * Checks IP burst limits and progressive threshold for repeated failures from the client connection.
 * Eliminates Account Lockout DoS by evaluating rate limits per (email + trusted client IP) composite.
 */
export async function checkEmailLoginRateLimitAction(params: {
  email: string;
}): Promise<{ allowed: boolean; retryAfterSeconds?: number; error?: string }> {
  const { email } = params;
  if (!email || typeof email !== "string") {
    return { allowed: true };
  }

  let clientIp = "unknown_ip";
  try {
    const h = await headers();
    clientIp = extractClientIp(() => Object.fromEntries(h.entries()));
  } catch {
    // Ignore header extraction failure
  }

  // 1. Check IP burst limit across all requests from this connection
  if (clientIp !== "unknown_ip") {
    const ipCheck = await evaluateRateLimit({
      dimension: "ip_burst",
      identifier: clientIp,
      policy: RATE_LIMIT_POLICIES.IP_BURST,
      failClosed: false,
    });
    if (!ipCheck.allowed) {
      return {
        allowed: false,
        retryAfterSeconds: ipCheck.retryAfterSeconds,
        error: `Too many login requests from your connection. Please retry in ${ipCheck.retryAfterSeconds} seconds.`,
      };
    }
  }

  // 2. Check failed attempts scoped to (email + trusted client IP)
  // This ensures an attacker cannot trigger an account-wide lockout against another user's email.
  const normalizedEmail = email.toLowerCase().trim();
  const emailIpComposite = `${normalizedEmail}#${clientIp}`;
  const emailIpKey = hashRateLimitKey("email_ip_login", emailIpComposite);

  const attemptCheck = await evaluateRateLimit({
    dimension: "email_ip_login_attempts",
    identifier: emailIpKey,
    policy: RATE_LIMIT_POLICIES.EMAIL_LOGIN_ATTEMPTS,
    failClosed: false,
  });

  if (!attemptCheck.allowed) {
    return {
      allowed: false,
      retryAfterSeconds: attemptCheck.retryAfterSeconds,
      error: `Too many sign-in attempts for this account from your connection. Please wait ${Math.ceil(
        (attemptCheck.retryAfterSeconds || 60) / 60
      )} minutes before trying again or use password reset.`,
    };
  }

  return { allowed: true };
}

/**
 * Records a failed credential attempt against a combined email + trusted client IP.
 * 
 * SECURITY INVARIANTS:
 * - NEVER accepts or stores password data.
 * - Eliminates Account Lockout DoS: increments are scoped to (email + trustedClientIp),
 *   preventing malicious actors from locking legitimate users out of their accounts.
 * - Progressive Throttling: blocks subsequent attempts from the offending IP for 15 minutes,
 *   while legitimate users on different IPs remain free to log in.
 */
export async function recordFailedLoginAttemptAction(params: {
  email: string;
}): Promise<{ recorded: boolean }> {
  const { email } = params;
  if (!email || typeof email !== "string") {
    return { recorded: false };
  }

  let clientIp = "unknown_ip";
  try {
    const h = await headers();
    clientIp = extractClientIp(() => Object.fromEntries(h.entries()));
  } catch {
    // Ignore header extraction failure
  }

  try {
    const normalizedEmail = email.toLowerCase().trim();
    const emailIpComposite = `${normalizedEmail}#${clientIp}`;
    const emailIpKey = hashRateLimitKey("email_ip_login", emailIpComposite);

    await evaluateRateLimit({
      dimension: "email_ip_login_attempts",
      identifier: emailIpKey,
      policy: RATE_LIMIT_POLICIES.EMAIL_LOGIN_ATTEMPTS,
      failClosed: false,
    });
    return { recorded: true };
  } catch {
    return { recorded: false };
  }
}

