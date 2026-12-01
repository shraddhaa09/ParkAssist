import React from 'react';

/**
 * The smart-parking photo behind every sign-in and registration page, with a tint so titles and cards stay
 * readable. Fixed to the window, so it stays in place while a long form scrolls. The parent needs `relative isolate`.
 */
export const AuthBackground: React.FC = () => (
  <>
    <div aria-hidden className="fixed inset-0 -z-20 bg-slate-950 bg-cover bg-center" style={{ backgroundImage: "url('/login-background.webp')" }} />
    <div aria-hidden className="fixed inset-0 -z-10 bg-gradient-to-br from-slate-950/80 via-indigo-950/55 to-brand-900/35" />
  </>
);
