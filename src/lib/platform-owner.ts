/** Single source of truth for platform owner identities (mirrors isPlatformOwner() in firestore.rules). */
export const PLATFORM_OWNER_EMAILS = ["skillmatrix24@gmail.com", "gw7infra@gmail.com"];
export const PLATFORM_OWNER_UIDS = ["sEM5J1HuMCW8RbBTbvnJ5EwaDYA2", "jA4htunMjSVcMBpRuzfSx8yooHC2"];

/** UI-only convenience check; real enforcement happens on the server and in firestore.rules. */
export function isPlatformOwnerEmail(email?: string | null): boolean {
  return PLATFORM_OWNER_EMAILS.includes(String(email || "").toLowerCase().trim());
}
