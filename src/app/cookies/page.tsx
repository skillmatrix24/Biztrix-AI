import React from 'react';
import { LegalPageLayout } from '@/components/legal/LegalPageLayout';
import Link from 'next/link';

export const metadata = {
  title: 'Cookie & Storage Policy | Biztrix by Skill Matrix',
  description: 'Technical audit and disclosure of Cookies, LocalStorage, and IndexedDB usage on the Biztrix SaaS platform by Skill Matrix.',
};

const cookieSections = [
  { id: 'introduction', title: '1. Introduction & Purpose' },
  { id: 'technologies', title: '2. Client-Side Storage Technologies' },
  { id: 'storage-inventory', title: '3. Storage Key Categorization & Inventory' },
  { id: 'tracker-disclosure', title: '4. First-Party Architecture & Third-Party Context' },
  { id: 'browser-controls', title: '5. Managing Browser Storage & Controls' },
  { id: 'policy-updates', title: '6. Policy Updates & Contact' },
];

export default function CookiesPage() {
  return (
    <LegalPageLayout
      title="Cookie & Local Storage Policy"
      subtitle="Technical audit and functional disclosure of client-side storage technologies, browser cookies, and local session caches utilized across the Biztrix application."
      lastUpdated="December 10, 2026"
      badge="Technical Disclosure · Skill Matrix"
      tableOfContents={cookieSections}
    >
      {/* 1. INTRODUCTION */}
      <section id="introduction">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          1. Introduction &amp; Purpose
        </h2>
        <p className="text-sm text-slate-700 leading-relaxed mb-3">
          This Cookie and Local Storage Policy explains how <strong>Skill Matrix</strong> (&ldquo;we&rdquo;, &ldquo;us&rdquo;, &ldquo;our&rdquo;) utilizes browser cookies, client-side web storage (HTML5 LocalStorage and SessionStorage), and structured browser databases (IndexedDB) within the <strong>Biztrix</strong> SaaS platform.
        </p>
        <p className="text-sm text-slate-700 leading-relaxed mb-3">
          Biztrix is a business management and Point-of-Sale (POS) application designed for business operators. Client-side storage is utilized strictly to preserve active business workspace routing, maintain secure authentication sessions, remember UI appearance settings, and prevent cashier shopping cart loss during temporary network disconnects.
        </p>
      </section>

      {/* 2. TECHNOLOGIES */}
      <section id="technologies">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          2. Client-Side Storage Technologies
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-slate-700 mb-4">
          <div className="border border-slate-200 rounded-lg p-3 bg-slate-50">
            <h3 className="font-semibold text-slate-900 mb-1">HTML5 LocalStorage</h3>
            <p className="text-slate-600">
              Persistent key-value storage stored inside your local web browser. It does not transmit data with every network HTTP header, keeping network traffic lightweight and secure.
            </p>
          </div>
          <div className="border border-slate-200 rounded-lg p-3 bg-slate-50">
            <h3 className="font-semibold text-slate-900 mb-1">HTML5 SessionStorage</h3>
            <p className="text-slate-600">
              Ephemeral in-memory cache preserved only while your current browser tab remains open. It is automatically cleared as soon as you close the browser tab.
            </p>
          </div>
          <div className="border border-slate-200 rounded-lg p-3 bg-slate-50">
            <h3 className="font-semibold text-slate-900 mb-1">IndexedDB</h3>
            <p className="text-slate-600">
              High-performance local structured browser database utilized by the Firebase Authentication SDK to persist encrypted user session security tokens across navigation.
            </p>
          </div>
        </div>
      </section>

      {/* 3. STORAGE INVENTORY */}
      <section id="storage-inventory">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          3. Storage Key Categorization &amp; Inventory
        </h2>
        <p className="text-sm text-slate-700 leading-relaxed mb-3">
          Below is a detailed breakdown of all client-side storage keys utilized within the Biztrix web application codebase, categorized by functional purpose:
        </p>

        <div className="overflow-x-auto border border-slate-200 rounded-lg mb-4">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-100 text-slate-700 font-semibold border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3">Storage Key / Container</th>
                <th className="py-2.5 px-3">Technology</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3">Functional Purpose</th>
                <th className="py-2.5 px-3">Lifespan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-slate-600">
              <tr>
                <td className="py-2 px-3 font-mono font-medium text-slate-900">firebase:authUser:[apiKey]:[app]</td>
                <td className="py-2 px-3">IndexedDB / LocalStorage</td>
                <td className="py-2 px-3"><span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-semibold">Authentication &amp; Session</span></td>
                <td className="py-2 px-3">Stores encrypted Firebase Authentication user ID and session token to maintain login across page navigation.</td>
                <td className="py-2 px-3">Session validity until sign-out or token expiry</td>
              </tr>
              <tr>
                <td className="py-2 px-3 font-mono font-medium text-slate-900">biztrix_selected_business</td>
                <td className="py-2 px-3">LocalStorage</td>
                <td className="py-2 px-3"><span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-semibold">Workspace Routing</span></td>
                <td className="py-2 px-3">Remembers the active business profile ID so the dashboard displays the correct workspace upon reload.</td>
                <td className="py-2 px-3">Persistent until user switches workspace or clears data</td>
              </tr>
              <tr>
                <td className="py-2 px-3 font-mono font-medium text-slate-900">biztrix_pos_cart</td>
                <td className="py-2 px-3">LocalStorage</td>
                <td className="py-2 px-3"><span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">Cart &amp; Temporary Operations</span></td>
                <td className="py-2 px-3">Caches live Point-of-Sale cashier items to prevent cart loss during accidental page refresh or network blips.</td>
                <td className="py-2 px-3">Cleared upon bill checkout or cart reset</td>
              </tr>
              <tr>
                <td className="py-2 px-3 font-mono font-medium text-slate-900">biztrix_theme</td>
                <td className="py-2 px-3">LocalStorage</td>
                <td className="py-2 px-3"><span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 text-[10px] font-semibold">Application Preference</span></td>
                <td className="py-2 px-3">Remembers user preference for Light or Dark visual theme across interface pages.</td>
                <td className="py-2 px-3">Persistent until user toggles setting</td>
              </tr>
              <tr>
                <td className="py-2 px-3 font-mono font-medium text-slate-900">biztrix_pending_invite</td>
                <td className="py-2 px-3">LocalStorage</td>
                <td className="py-2 px-3"><span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-semibold">Onboarding Temporary Data</span></td>
                <td className="py-2 px-3">Temporarily retains workspace invitation tokens while a newly invited user completes the signup authentication flow.</td>
                <td className="py-2 px-3">Cleared immediately upon team join</td>
              </tr>
              <tr>
                <td className="py-2 px-3 font-mono font-medium text-slate-900">biztrix_ui_filters</td>
                <td className="py-2 px-3">SessionStorage</td>
                <td className="py-2 px-3"><span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 text-[10px] font-semibold">Temporary UI Cache</span></td>
                <td className="py-2 px-3">Maintains temporary search queries and date-range filters across CRM and invoice list views.</td>
                <td className="py-2 px-3">Session only (cleared on browser tab close)</td>
              </tr>
              <tr>
                <td className="py-2 px-3 font-mono font-medium text-slate-900">sidebar_state</td>
                <td className="py-2 px-3">First-Party Cookie</td>
                <td className="py-2 px-3"><span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 text-[10px] font-semibold">Functional UI Preference</span></td>
                <td className="py-2 px-3">Remembers whether the workspace navigation sidebar is expanded or collapsed across page views.</td>
                <td className="py-2 px-3">7 days</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* 4. TRACKER DISCLOSURE */}
      <section id="tracker-disclosure">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          4. First-Party Architecture &amp; Third-Party Context
        </h2>
        <div className="space-y-3 text-xs text-slate-700 leading-relaxed mb-4">
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
            <h3 className="font-semibold text-slate-900 text-sm">First-Party Application Codebase</h3>
            <p>
              Based on an audit of the Biztrix first-party codebase, the application does not deploy third-party advertising tracking cookies, behavioral ad-targeting beacons, or data broker pixels (such as Google AdSense or Meta Pixel) for commercial tracking on application pages.
            </p>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
            <h3 className="font-semibold text-slate-900 text-sm">Integrated Third-Party Services Context</h3>
            <p>
              When you interact with integrated external services through Biztrix, those services may deploy their own necessary technical cookies:
            </p>
            <ul className="list-disc pl-4 space-y-1 text-slate-600">
              <li>
                <strong>Razorpay Payment Gateway:</strong> When opening the Razorpay checkout modal to subscribe or pay for add-on suites, Razorpay sets essential session, anti-fraud, and security cookies strictly necessary to process banking transactions in compliance with RBI norms.
              </li>
              <li>
                <strong>Google Authentication:</strong> When opting to sign in via Google OAuth, Google processes authentication tokens and session cookies under Google&rsquo;s standard identity policies.
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* 5. BROWSER CONTROLS */}
      <section id="browser-controls">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          5. Managing Browser Storage &amp; Controls
        </h2>
        <p className="text-sm text-slate-700 leading-relaxed mb-3">
          You retain complete control over browser cookies and local storage. You can inspect, modify, or delete stored keys at any time through your browser settings:
        </p>
        <div className="space-y-2 text-xs text-slate-700 mb-4">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded">
            <strong>Google Chrome / Brave / Edge:</strong> Settings &gt; Privacy and security &gt; Site settings &gt; Cookies and site data &gt; See all site data and permissions &gt; Search for <code>biztrix.in</code> &gt; Clear data.
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded">
            <strong>Mozilla Firefox:</strong> Settings &gt; Privacy &amp; Security &gt; Cookies and Site Data &gt; Manage Data &gt; Search for <code>biztrix.in</code> &gt; Remove Selected.
          </div>
          <div className="p-3 bg-slate-50 border border-slate-200 rounded">
            <strong>Apple Safari:</strong> Preferences &gt; Privacy &gt; Manage Website Data &gt; Search for <code>biztrix.in</code> &gt; Remove.
          </div>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded p-3 text-xs text-amber-900">
          <strong>Impact of Disabling Storage:</strong> Because HTML5 LocalStorage and IndexedDB are strictly required for authentication persistence and workspace routing, disabling these technologies will cause you to be signed out on reload and will disrupt POS offline cart caching.
        </div>
      </section>

      {/* 6. POLICY UPDATES */}
      <section id="policy-updates">
        <h2 className="text-xl font-bold text-slate-900 border-b border-slate-200 pb-3 mb-4">
          6. Policy Updates &amp; Contact Information
        </h2>
        <p className="text-sm text-slate-700 leading-relaxed mb-3">
          This storage inventory is maintained by our engineering team and will be updated as new platform modules or caching mechanisms are introduced.
        </p>
        <p className="text-xs text-slate-600">
          For technical inquiries regarding our client storage architecture, please reach out to <a href="mailto:support@biztrix.in" className="text-blue-600 underline">support@biztrix.in</a>.
        </p>
      </section>
    </LegalPageLayout>
  );
}
