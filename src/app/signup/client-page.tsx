"use client";

import { useState, useEffect } from "react";
import {
  Bot,
  Mail,
  Lock,
  ArrowRight,
  Loader2,
  User,
  Building2,
  CheckCircle2,
  Zap,
  ShieldCheck,
  Eye,
  EyeOff,
  LayoutDashboard,
  Home,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Checkbox } from "@/components/ui/checkbox";
import { recordTermsAcceptanceAction } from "@/app/actions/consent-actions";
import { COMPLIANCE_CONSTANTS } from "@/lib/compliance-constants";
import {
  useAuth,
  useFirestore,
  initiateEmailSignUp,
  initiateGoogleSignIn,
  checkRedirectAuthResult,
  useUser,
} from "@/firebase";
import {
  doc,
  setDoc,
  getDoc,
  getDocs,
  deleteDoc,
  collection,
  collectionGroup,
  query,
  where,
  serverTimestamp,
} from "firebase/firestore";
import { toast } from "@/hooks/use-toast";
import { addDays } from "date-fns";

const GoogleIcon = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M17.64 9.20455C17.64 8.56636 17.5827 7.95273 17.4764 7.36364H9V10.845H13.8436C13.635 11.97 13.0009 12.9232 12.0477 13.5614V15.8195H14.9564C16.6582 14.1409 17.64 11.8459 17.64 9.20455Z" fill="#4285F4"/>
    <path d="M9 18C11.43 18 13.4673 17.1941 14.9564 15.8195L12.0477 13.5614C11.2418 14.1014 10.2109 14.4205 9 14.4205C6.65591 14.4205 4.67182 12.8373 3.96409 10.71H0.957275V13.0418C2.43818 15.9832 5.48182 18 9 18Z" fill="#34A853"/>
    <path d="M5.03591 10.71C4.85591 10.17 4.75364 9.59318 4.75364 9C4.75364 8.40682 4.85591 7.83 5.03591 7.29V4.95818H0.957275C0.347727 6.17318 0 7.54773 0 9C0 10.4523 0.347727 11.8268 0.957275 13.0418L5.03591 10.71Z" fill="#FBBC05"/>
    <path d="M9 3.57955C10.3214 3.57955 11.5077 4.03364 12.4405 4.92545L15.0218 2.34409C13.4632 0.891818 11.4259 0 9 0C5.48182 0 2.43818 2.01682 0.957275 4.95818L5.03591 7.29C5.74364 5.16273 7.72773 3.57955 9 3.57955Z" fill="#EA4335"/>
  </svg>
);

export default function SignupPage() {
  const auth = useAuth();
  const { user } = useUser();
  const firestore = useFirestore();
  const router = useRouter();

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    businessName: "",
  });
  const [showPassword, setShowPassword] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [isInviteFlow, setIsInviteFlow] = useState(false);
  const [inviteContext, setInviteContext] = useState<{
    isInvite: boolean;
    bid: string;
    role: string;
    businessName: string;
  }>({
    isInvite: false,
    bid: "",
    role: "",
    businessName: "",
  });

  useEffect(() => {
    setMounted(true);
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      let inviteFlag = params.get("invite") === "1";
      let bidParam = (params.get("bid") || params.get("businessId") || "").trim();
      let roleParam = (params.get("role") || "").trim();
      let emailParam = (params.get("email") || "").trim().toLowerCase();
      let nameParam = (params.get("name") || "").trim();
      let bizParam = (params.get("business") || "").trim();

      // Check storage fallback if URL params were omitted
      if (!bidParam) {
        try {
          const raw = localStorage.getItem("biztrix_pending_invite") || sessionStorage.getItem("biztrix_pending_invite");
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed?.bid) {
              bidParam = parsed.bid;
              roleParam = parsed.role || roleParam;
              emailParam = parsed.email || emailParam;
              nameParam = parsed.name || nameParam;
              bizParam = parsed.businessName || bizParam;
              inviteFlag = true;
            }
          }
        } catch (_) {}
      }

      const isInvited = inviteFlag || Boolean(bidParam) || Boolean(emailParam);
      if (isInvited) {
        setIsInviteFlow(true);
        setInviteContext({
          isInvite: true,
          bid: bidParam,
          role: roleParam || "Staff",
          businessName: bizParam || "Workspace",
        });
        setFormData((prev) => ({
          ...prev,
          email: emailParam || prev.email,
          name: nameParam || prev.name,
          businessName: bizParam || prev.businessName,
        }));

        if (bidParam) {
          try {
            const payload = {
              bid: bidParam,
              role: roleParam || "Staff",
              email: emailParam,
              name: nameParam,
              businessName: bizParam,
            };
            localStorage.setItem("biztrix_pending_invite", JSON.stringify(payload));
            sessionStorage.setItem("biztrix_pending_invite", JSON.stringify(payload));
          } catch (_) {}
        }
      }
    }

    if (auth) {
      checkRedirectAuthResult(auth).then(async (result) => {
        if (result && result.user) {
          setLoading(true);
          const googleUser = result.user;
          try {
            const idToken = await googleUser.getIdToken();
            const wasAccepted =
              typeof window !== "undefined" &&
              sessionStorage.getItem("biztrix_signup_terms_accepted") === "true";
            if (wasAccepted) {
              await recordTermsAcceptanceAction({
                idToken,
                termsAccepted: true,
                termsVersion: COMPLIANCE_CONSTANTS.TERMS_VERSION,
                privacyPolicyVersion: COMPLIANCE_CONSTANTS.PRIVACY_POLICY_VERSION,
                source: "google_signup",
              });
              sessionStorage.removeItem("biztrix_signup_terms_accepted");
            }
          } catch (tErr) {
            console.warn("Google redirect terms acceptance logging notice:", tErr);
          }
          await provisionUser(
            googleUser.uid,
            googleUser.email || "",
            googleUser.displayName || "User",
            formData.businessName || `${googleUser.displayName || "My"} Business`
          );
          if (typeof window !== "undefined") {
            window.location.assign("/dashboard");
          } else {
            router.push("/dashboard");
          }
        }
      }).catch((redirectErr) => {
        console.warn("Redirect sign-up notice:", redirectErr);
      });
    }
  }, [auth]);

  const provisionUser = async (
    uid: string,
    email: string,
    name: string,
    businessName: string
  ) => {
    const cleanEmail = email.toLowerCase().trim();
    const userDocRef = doc(firestore, "users", uid);
    const userSnap = await getDoc(userDocRef);
    const existingProfile = userSnap.exists() ? userSnap.data() : null;

    let businessExists = false;
    if (existingProfile?.businessId) {
      const bizSnap = await getDoc(
        doc(firestore, "businesses", existingProfile.businessId)
      );
      businessExists = bizSnap.exists();
    }

    let invitedProfile: any = null;
    let bid: string | null = null;
    let invitedDocId: string | null = null;

    // 1. Direct workspace invite check if bid was provided in URL or storage (Fastest & 100% deterministic)
    let targetBid = inviteContext.bid || "";
    let targetRole = inviteContext.role || "Staff";
    let targetBizName = inviteContext.businessName || "Workspace";
    let targetName = "";

    if (typeof window !== "undefined") {
      const p = new URLSearchParams(window.location.search);
      const urlBid = (p.get("bid") || p.get("businessId") || "").trim();
      const urlRole = (p.get("role") || "").trim();
      const urlBiz = (p.get("business") || "").trim();
      const urlName = (p.get("name") || "").trim();

      if (urlBid) targetBid = urlBid;
      if (urlRole) targetRole = urlRole;
      if (urlBiz) targetBizName = urlBiz;
      if (urlName) targetName = urlName;

      if (!targetBid) {
        try {
          const rawStored = localStorage.getItem("biztrix_pending_invite") || sessionStorage.getItem("biztrix_pending_invite");
          if (rawStored) {
            const parsed = JSON.parse(rawStored);
            if (parsed?.bid) {
              targetBid = parsed.bid;
              if (parsed.role && !urlRole) targetRole = parsed.role;
              if (parsed.businessName && !urlBiz) targetBizName = parsed.businessName;
              if (parsed.name && !urlName) targetName = parsed.name;
            }
          }
        } catch (_) {}
      }
    }

    if (targetBid) {
      try {
        const invRef = doc(firestore, "businesses", targetBid, "invites", cleanEmail);
        const invSnap = await getDoc(invRef);
        if (invSnap.exists()) {
          const invData = invSnap.data();
          bid = targetBid;
          invitedProfile = {
            businessId: targetBid,
            businessName: invData.businessName || targetBizName || "Workspace",
            name: invData.name || targetName || name || "Team Member",
            role: invData.role || targetRole || "Staff",
            email: cleanEmail,
          };
        } else {
          // If invite marker was removed or not saved, verify business exists
          const targetBizSnap = await getDoc(doc(firestore, "businesses", targetBid));
          if (targetBizSnap.exists()) {
            bid = targetBid;
            invitedProfile = {
              businessId: targetBid,
              businessName: targetBizSnap.data()?.name || targetBizName || "Workspace",
              name: targetName || name || "Team Member",
              role: targetRole || "Staff",
              email: cleanEmail,
            };
          }
        }
      } catch (directErr) {
        console.warn("Direct workspace invite check notice:", directErr);
      }
    }

    // 2. Direct root invite registry lookup: /invites/{cleanEmail}
    if (!invitedProfile) {
      try {
        const rootInvSnap = await getDoc(doc(firestore, "invites", cleanEmail));
        if (rootInvSnap.exists()) {
          const invData = rootInvSnap.data();
          bid = invData.businessId;
          invitedProfile = {
            businessId: bid,
            businessName: invData.businessName || inviteContext.businessName || "Workspace",
            name: invData.name || name || "Team Member",
            role: invData.role || inviteContext.role || "Staff",
            email: cleanEmail,
          };
        }
      } catch (rErr) {
        console.warn("Signup root invite check notice:", rErr);
      }
    }

    // 3. ALWAYS search users collection for pending placeholder docs for this email to merge wage/shift info and clean up duplicates
    const orphanDocIdsToDelete: string[] = [];
    let pendingUserData: any = null;

    try {
      const invitedUsersQuery = query(
        collection(firestore, "users"),
        where("email", "==", cleanEmail)
      );
      const invitedSnap = await getDocs(invitedUsersQuery);
      for (const d of invitedSnap.docs) {
        if (d.id !== uid) {
          orphanDocIdsToDelete.push(d.id);
          const pData = d.data();
          if (!pendingUserData || pData.status === "pending") {
            pendingUserData = pData;
          }
        }
      }
      if (!invitedProfile && pendingUserData) {
        bid = pendingUserData.businessId || bid;
        invitedProfile = {
          ...pendingUserData,
          role: pendingUserData.role || targetRole || inviteContext.role || "Staff",
          email: cleanEmail,
        };
      }
    } catch (uErr) {
      console.warn("Signup users pending lookup notice:", uErr);
    }

    // 4. Scan businesses for matching invite marker if still not found
    if (!invitedProfile) {
      try {
        const bizSnap = await getDocs(collection(firestore, "businesses"));
        for (const b of bizSnap.docs) {
          try {
            const invSnap = await getDoc(doc(firestore, "businesses", b.id, "invites", cleanEmail));
            if (invSnap.exists()) {
              const invData = invSnap.data();
              bid = b.id;
              invitedProfile = {
                businessId: b.id,
                businessName: invData.businessName || b.data()?.name || "Workspace",
                name: invData.name || name || "Team Member",
                role: invData.role || inviteContext.role || "Staff",
                email: cleanEmail,
              };
              break;
            }
          } catch (_) {}
        }
      } catch (bErr) {
        console.warn("Businesses invite scan notice:", bErr);
      }
    }

    // 5. Fallback to Collection Group invites
    if (!invitedProfile) {
      try {
        const groupQuery = query(
          collectionGroup(firestore, "invites"),
          where("email", "==", cleanEmail)
        );
        const groupSnap = await getDocs(groupQuery);
        if (!groupSnap.empty) {
          const invDoc = groupSnap.docs[0];
          const invData = invDoc.data();
          bid = invData.businessId;
          invitedProfile = {
            businessId: bid,
            businessName: invData.businessName || "Workspace",
            name: invData.name || name || "Team Member",
            role: invData.role || inviteContext.role || "Staff",
            email: cleanEmail,
          };
        }
      } catch (gErr) {
        console.warn("Signup collectionGroup invite lookup notice:", gErr);
      }
    }

    // If user already has an existing valid business AND no invite re-association is requested:
    if (existingProfile && businessExists && !invitedProfile && !targetBid && !pendingUserData) {
      return;
    }

    if ((invitedProfile || pendingUserData) && (bid || targetBid)) {
      const finalBid = bid || targetBid || pendingUserData?.businessId;
      const assignedRole = invitedProfile?.role || pendingUserData?.role || targetRole || inviteContext.role || "Staff";
      const profileData = {
        ...(pendingUserData || {}),
        ...(invitedProfile || {}),
        id: uid,
        name: name || invitedProfile?.name || pendingUserData?.name || targetName || "Team Member",
        email: cleanEmail,
        phone: pendingUserData?.phone || invitedProfile?.phone || null,
        address: pendingUserData?.address || invitedProfile?.address || "",
        dailyRate: pendingUserData?.dailyRate !== undefined ? pendingUserData.dailyRate : (invitedProfile?.dailyRate ?? 500),
        shiftHours: pendingUserData?.shiftHours !== undefined ? pendingUserData.shiftHours : (invitedProfile?.shiftHours ?? 8),
        shiftTimings: pendingUserData?.shiftTimings || invitedProfile?.shiftTimings || "09:00 AM - 06:00 PM",
        businessId: finalBid,
        businessName: invitedProfile?.businessName || pendingUserData?.businessName || targetBizName || inviteContext.businessName || "Workspace",
        role: assignedRole,
        status: "active",
        claimedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await setDoc(userDocRef, profileData, { merge: true });
      await setDoc(
        doc(firestore, "businesses", finalBid, "users", uid),
        profileData,
        { merge: true }
      );

      // Clean up all orphan placeholder docs from both collections
      for (const orphanId of orphanDocIdsToDelete) {
        await deleteDoc(doc(firestore, "users", orphanId)).catch(() => {});
        if (finalBid) {
          await deleteDoc(doc(firestore, "businesses", finalBid, "users", orphanId)).catch(() => {});
        }
      }

      // Update invite marker as claimed
      await setDoc(
        doc(firestore, "businesses", finalBid, "invites", cleanEmail),
        {
          status: "claimed",
          claimedBy: uid,
          claimedAt: serverTimestamp(),
          role: assignedRole,
        },
        { merge: true }
      ).catch(() => {});
      await setDoc(
        doc(firestore, "invites", cleanEmail),
        {
          status: "claimed",
          claimedBy: uid,
          claimedAt: serverTimestamp(),
          role: assignedRole,
        },
        { merge: true }
      ).catch(() => {});

      try {
        localStorage.removeItem("biztrix_pending_invite");
        sessionStorage.removeItem("biztrix_pending_invite");
      } catch (_) {}

      // Confirm write
      await getDoc(userDocRef).catch(() => {});

      return;
    } else if (isInviteFlow || targetBid) {
      // User arrived through invite link, but workspace was not found
      if (targetBid) {
        const assignedRole = targetRole || "Staff";
        const profileData = {
          id: uid,
          name: name || targetName || "Team Member",
          email: cleanEmail,
          businessId: targetBid,
          businessName: targetBizName || "Workspace",
          role: assignedRole,
          status: "active",
          termsAccepted: true,
          termsVersion: COMPLIANCE_CONSTANTS.TERMS_VERSION,
          privacyPolicyVersion: COMPLIANCE_CONSTANTS.PRIVACY_POLICY_VERSION,
          termsAcceptedAt: new Date().toISOString(),
          termsAcceptedSource: isInviteFlow ? "invite_acceptance" : "email_signup",
          claimedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(userDocRef, profileData, { merge: true });
        await setDoc(
          doc(firestore, "businesses", targetBid, "users", uid),
          profileData,
          { merge: true }
        );
      } else {
        throw new Error(
          "We could not find an active workspace invitation for this email address. Please ask your workspace administrator to resend your invite link."
        );
      }
    } else {
      // Standard new business owner signup
      const tenantId = existingProfile?.businessId || `biz_${Date.now()}`;
      const trialEndDate = addDays(new Date(), 14);

      const profileData = {
        id: uid,
        businessId: tenantId,
        email: cleanEmail,
        name: name,
        role: "admin",
        createdAt: new Date().toISOString(),
        status: "active",
        termsAccepted: true,
        termsVersion: COMPLIANCE_CONSTANTS.TERMS_VERSION,
        privacyPolicyVersion: COMPLIANCE_CONSTANTS.PRIVACY_POLICY_VERSION,
        termsAcceptedAt: new Date().toISOString(),
        termsAcceptedSource: "email_signup",
        dashboardLayout: [
          { id: "hero", label: "AI Slate", enabled: true, order: 0 },
          { id: "pulse", label: "Daily Pulse", enabled: true, order: 1 },
          { id: "stats", label: "Main Stats", enabled: true, order: 2 },
          { id: "assistant", label: "AI Assistant", enabled: true, order: 3 },
        ],
      };

      await setDoc(
        doc(firestore, "businesses", tenantId),
        {
          id: tenantId,
          name: businessName || `${name}'s Business`,
          ownerId: uid,
          status: "trial",
          trialStartDate: serverTimestamp(),
          trialEndDate: trialEndDate,
          createdAt: serverTimestamp(),
          activeAddonIds: [],
        },
        { merge: true }
      );

      await setDoc(userDocRef, profileData, { merge: true });
      await setDoc(
        doc(firestore, "businesses", tenantId, "users", uid),
        profileData,
        { merge: true }
      );
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!termsAccepted) {
      setError("You must accept the Terms & Conditions and acknowledge the Privacy Policy to create a workspace.");
      toast({
        variant: "destructive",
        title: "Terms Acceptance Required",
        description: "Please check the box confirming your agreement to the Terms & Conditions and Privacy Policy.",
      });
      return;
    }

    setLoading(true);

    try {
      const userCredential = await initiateEmailSignUp(
        auth,
        formData.email,
        formData.password
      );

      // Record statutory Terms acceptance in append-only audit trail
      try {
        const idToken = await userCredential.user.getIdToken();
        await recordTermsAcceptanceAction({
          idToken,
          termsAccepted: true,
          termsVersion: COMPLIANCE_CONSTANTS.TERMS_VERSION,
          privacyPolicyVersion: COMPLIANCE_CONSTANTS.PRIVACY_POLICY_VERSION,
          source: isInviteFlow ? "invite_acceptance" : "email_signup",
        });
      } catch (tErr) {
        console.warn("Terms recording audit notice:", tErr);
      }

      await provisionUser(
        userCredential.user.uid,
        formData.email,
        formData.name,
        formData.businessName
      );
      if (typeof window !== "undefined") {
        window.location.assign("/dashboard");
      } else {
        router.push("/dashboard");
      }
    } catch (err: any) {
      console.warn("Sign-up attempt notice:", err?.code || err?.message);
      if (err?.code === 'auth/email-already-in-use') {
        setError("An account already exists with this email address. Please sign in or reset your password.");
      } else if (err?.code === 'auth/weak-password') {
        setError("Password should be at least 6 characters.");
      } else {
        setError(err?.message || "Failed to create account.");
      }
      setLoading(false);
    }
  };

  const handleGoogleSignup = async () => {
    setError(null);

    if (!termsAccepted) {
      setError("Please accept the Terms & Conditions and acknowledge the Privacy Policy before continuing with Google.");
      toast({
        variant: "destructive",
        title: "Terms Acceptance Required",
        description: "You must check the agreement box before registering with Google.",
      });
      return;
    }

    setLoading(true);
    if (typeof window !== "undefined") {
      sessionStorage.setItem("biztrix_signup_terms_accepted", "true");
    }

    try {
      const result = await initiateGoogleSignIn(auth);
      if (!result) {
        // Redirect flow in progress
        return;
      }
      const googleUser = result.user;

      // Record statutory Terms acceptance in append-only audit trail
      try {
        const idToken = await googleUser.getIdToken();
        await recordTermsAcceptanceAction({
          idToken,
          termsAccepted: true,
          termsVersion: COMPLIANCE_CONSTANTS.TERMS_VERSION,
          privacyPolicyVersion: COMPLIANCE_CONSTANTS.PRIVACY_POLICY_VERSION,
          source: "google_signup",
        });
        if (typeof window !== "undefined") {
          sessionStorage.removeItem("biztrix_signup_terms_accepted");
        }
      } catch (tErr) {
        console.warn("Google terms recording audit notice:", tErr);
      }

      await provisionUser(
        googleUser.uid,
        googleUser.email || "",
        googleUser.displayName || "User",
        formData.businessName || `${googleUser.displayName || "My"} Business`
      );
      if (typeof window !== "undefined") {
        window.location.assign("/dashboard");
      } else {
        router.push("/dashboard");
      }
    } catch (err: any) {
      console.warn("Google signup notification:", err?.code || err?.message);
      setLoading(false);
      if (
        err.code === "auth/cancelled-popup-request" ||
        err.code === "auth/popup-closed-by-user"
      ) {
        return;
      }
      if (err.code === "auth/popup-blocked" || err?.message?.includes("popup-blocked") || err?.message?.includes("_open")) {
        setError("Browser popup block hai. Kripya browser me popups allow karein ya email/password se create karein.");
        toast({
          variant: "destructive",
          title: "Popup Blocked",
          description: "Google popup was blocked. Please allow popups or use email & password.",
        });
        return;
      }
      setError(err?.message || "Google signup failed. Please try email & password.");
      toast({
        variant: "destructive",
        title: "Auth Error",
        description: err?.message || "Google signup failed.",
      });
    }
  };

  return (
    <div className="min-h-screen bg-slate-50/70 flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Left Editorial Brand Column */}
        <div className="hidden md:flex md:col-span-5 flex-col space-y-6 text-left">
          <div className="space-y-4">
            <Link href="/" className="inline-flex items-center gap-2.5 group">
              <div className="h-10 w-10 bg-slate-900 rounded-xl flex items-center justify-center text-white transition-transform group-hover:scale-105">
                <Bot className="h-5 w-5" />
              </div>
              <span className="text-2xl font-bold text-slate-900 tracking-tight">
                Biztrix AI
              </span>
            </Link>
            <h1 className="text-3xl font-bold text-slate-900 tracking-tight leading-tight text-balance">
              Run your entire business from one clear workspace.
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Billing, GST reporting, inventory control, leads, and customer support ready out of the box.
            </p>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-200">
            {[
              { icon: Zap, text: "Fast POS billing & GST invoices" },
              { icon: CheckCircle2, text: "14-day free trial on all modules" },
              { icon: ShieldCheck, text: "Isolated multi-tenant cloud workspace" },
            ].map((f, i) => (
              <div key={i} className="flex items-center gap-3 text-sm text-slate-700 font-medium">
                <div className="h-7 w-7 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0">
                  <f.icon className="h-4 w-4 text-slate-900" />
                </div>
                <span>{f.text}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Right Form Card */}
        <div className="md:col-span-7 w-full">
          <div className="md:hidden text-center space-y-2 mb-6">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <div className="h-10 w-10 bg-slate-900 rounded-xl flex items-center justify-center text-white">
                <Bot className="h-5 w-5" />
              </div>
              <span className="text-2xl font-bold text-slate-900 tracking-tight">
                Biztrix AI
              </span>
            </Link>
            <h1 className="text-xl font-semibold text-slate-900 mt-3 tracking-tight">
              Create Business Account
            </h1>
            <p className="text-sm text-slate-500">
              Launch your workspace in under a minute.
            </p>
          </div>

          <Card className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-none">
            <CardHeader className="bg-slate-900 text-white p-6 text-left">
              <h2 className="text-lg font-bold tracking-tight">
                {isInviteFlow ? "Accept Workspace Invitation" : "Start Your Business"}
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                {isInviteFlow
                  ? `Set your password or sign in with Google to join ${formData.businessName || "your team workspace"}`
                  : "Core Business OS is free forever · Pro modules include a 14-day trial"}
              </p>
            </CardHeader>

            <CardContent className="p-6 sm:p-8 pb-4">
              <form onSubmit={handleSignup} className="space-y-4">
                {error && (
                  <Alert
                    variant="destructive"
                    className="rounded-xl border-rose-200 bg-rose-50 text-rose-900"
                  >
                    <AlertDescription className="text-xs font-medium">{error}</AlertDescription>
                  </Alert>
                )}

                {isInviteFlow ? (
                  <div className="space-y-4">
                    <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-xl flex items-center justify-between text-xs text-blue-900 font-medium">
                      <div className="flex items-center gap-2.5">
                        <Building2 className="h-4 w-4 text-blue-600 shrink-0" />
                        <div>
                          <p className="text-[11px] text-blue-600 uppercase font-bold tracking-wider">Joining Team Workspace</p>
                          <p className="text-sm font-bold text-slate-900">{formData.businessName || "Workspace"}</p>
                        </div>
                      </div>
                      <span className="px-2.5 py-1 rounded-lg bg-blue-600 text-white text-xs font-semibold">
                        Role: {inviteContext.role || "Staff"}
                      </span>
                    </div>

                    <div className="space-y-1.5 text-left">
                      <Label htmlFor="signup-name" className="text-xs font-semibold text-slate-700">
                        Your Full Name
                      </Label>
                      <div className="relative">
                        <User className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                        <Input
                          id="signup-name"
                          placeholder="John Doe"
                          required
                          className="h-11 pl-10 rounded-xl bg-white border-slate-200 text-sm"
                          value={formData.name}
                          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5 text-left">
                      <Label htmlFor="signup-name" className="text-xs font-semibold text-slate-700">
                        Full Name
                      </Label>
                      <div className="relative">
                        <User className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                        <Input
                          id="signup-name"
                          placeholder="John Doe"
                          required
                          className="h-11 pl-10 rounded-xl bg-white border-slate-200 text-sm"
                          value={formData.name}
                          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        />
                      </div>
                    </div>
                    <div className="space-y-1.5 text-left">
                      <Label htmlFor="signup-biz" className="text-xs font-semibold text-slate-700">
                        Business Name
                      </Label>
                      <div className="relative">
                        <Building2 className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                        <Input
                          id="signup-biz"
                          placeholder="Acme Solutions"
                          className="h-11 pl-10 rounded-xl bg-white border-slate-200 text-sm"
                          value={formData.businessName}
                          onChange={(e) =>
                            setFormData({ ...formData, businessName: e.target.value })
                          }
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div className="space-y-1.5 text-left">
                  <Label htmlFor="signup-email" className="text-xs font-semibold text-slate-700">
                    Email Address
                  </Label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <Input
                      id="signup-email"
                      type="email"
                      placeholder="john@company.com"
                      required
                      className="h-11 pl-10 rounded-xl bg-white border-slate-200 text-sm"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    />
                  </div>
                </div>

                <div className="space-y-1.5 text-left">
                  <Label htmlFor="signup-password" className="text-xs font-semibold text-slate-700">
                    Password
                  </Label>
                  <div className="relative">
                    <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <Input
                      id="signup-password"
                      type={showPassword ? "text" : "password"}
                      placeholder="Minimum 8 characters"
                      required
                      minLength={8}
                      className="h-11 pl-10 pr-11 rounded-xl bg-white border-slate-200 text-sm"
                      value={formData.password}
                      onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 h-8 w-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 transition-colors"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {/* Explicit Terms & Conditions Acceptance and Privacy Policy Notice */}
                <div className="pt-1 pb-1">
                  <div className="flex items-start space-x-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 text-left">
                    <Checkbox
                      id="signup-terms"
                      checked={termsAccepted}
                      onCheckedChange={(checked) => setTermsAccepted(checked === true)}
                      className="mt-0.5 rounded-md border-slate-300"
                    />
                    <div className="space-y-1">
                      <Label
                        htmlFor="signup-terms"
                        className="text-xs text-slate-700 leading-relaxed font-normal cursor-pointer select-none block"
                      >
                        I agree to the{" "}
                        <Link
                          href="/terms"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-slate-900 underline hover:text-primary"
                          onClick={(e) => e.stopPropagation()}
                        >
                          Terms &amp; Conditions
                        </Link>{" "}
                        and acknowledge the{" "}
                        <Link
                          href="/privacy"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-slate-900 underline hover:text-primary"
                          onClick={(e) => e.stopPropagation()}
                        >
                          Privacy Policy
                        </Link>
                        .
                      </Label>
                      <p className="text-[11px] text-slate-500 leading-tight">
                        Account creation requires Terms agreement (v{COMPLIANCE_CONSTANTS.TERMS_VERSION}). Promotional marketing consent is not required and is managed separately.
                      </p>
                    </div>
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={loading}
                  className="w-full h-11 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-semibold text-sm transition-colors mt-2"
                >
                  {loading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <span className="flex items-center gap-2">
                      {isInviteFlow ? "Accept Invite & Join" : "Create Workspace"}{" "}
                      <ArrowRight className="h-4 w-4" />
                    </span>
                  )}
                </Button>
              </form>

              <div className="relative my-6">
                <div className="absolute inset-0 flex items-center">
                  <Separator />
                </div>
                <div className="relative flex justify-center text-xs font-medium">
                  <span className="bg-white px-3 text-slate-400">or continue with</span>
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                onClick={handleGoogleSignup}
                disabled={loading}
                className="w-full h-11 rounded-xl border-slate-200 hover:bg-slate-50 font-semibold text-xs gap-2.5 text-slate-800"
              >
                <GoogleIcon />
                Sign up with Google
              </Button>
            </CardContent>

            <CardFooter className="p-6 sm:p-8 pt-2 flex flex-col gap-3">
              <p className="text-xs text-slate-500 text-center">
                Already have an account?{" "}
                <Link
                  href={
                    typeof window !== "undefined" && window.location.search
                      ? `/login${window.location.search}`
                      : formData.email
                        ? `/login?email=${encodeURIComponent(formData.email)}`
                        : "/login"
                  }
                  className="font-semibold text-primary hover:underline"
                >
                  Sign in
                </Link>
              </p>

              <div
                className={
                  mounted && user
                    ? "grid grid-cols-2 gap-3 w-full"
                    : "flex justify-center w-full"
                }
              >
                <Button
                  asChild
                  variant="ghost"
                  className="h-9 rounded-xl text-slate-600 font-medium text-xs hover:bg-slate-100 hover:text-slate-900"
                >
                  <Link href="/">
                    <Home className="mr-2 h-3.5 w-3.5" /> Back to Home
                  </Link>
                </Button>
                {mounted && user && (
                  <Button
                    asChild
                    variant="ghost"
                    className="h-9 rounded-xl text-primary font-medium text-xs hover:bg-primary/5"
                  >
                    <Link href="/dashboard">
                      <LayoutDashboard className="mr-2 h-3.5 w-3.5" /> Dashboard
                    </Link>
                  </Button>
                )}
              </div>
            </CardFooter>
          </Card>
        </div>
      </div>
    </div>
  );
}
