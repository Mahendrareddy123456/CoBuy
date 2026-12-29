import { useEffect, useRef } from 'react';
import { useAppDispatch } from '../../app/hooks.js';
import { loginWithGoogle } from '../../features/auth/authSlice.js';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';

/**
 * Google Identity Services (ID Token) button.
 * Sends the signed Google JWT to POST /api/v1/auth/google for server-side verification.
 * Renders nothing when VITE_GOOGLE_CLIENT_ID is not configured (never fakes OAuth).
 */
export function GoogleSignInButton({ text = 'continue_with' }) {
  const containerRef = useRef(null);
  const dispatch = useAppDispatch();

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID || !containerRef.current) return;

    let cancelled = false;

    const renderButton = () => {
      if (cancelled || !window.google?.accounts?.id || !containerRef.current) return;
      containerRef.current.innerHTML = '';
      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: (response) => {
          if (response?.credential) {
            dispatch(loginWithGoogle(response.credential));
          }
        },
      });
      window.google.accounts.id.renderButton(containerRef.current, {
        theme: 'outline',
        size: 'large',
        width: 340,
        text,
        shape: 'pill',
      });
    };

    if (window.google?.accounts?.id) {
      renderButton();
      return () => {
        cancelled = true;
      };
    }

    const existing = document.querySelector('script[data-google-gsi="true"]');
    if (existing) {
      existing.addEventListener('load', renderButton);
      return () => {
        cancelled = true;
        existing.removeEventListener('load', renderButton);
      };
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.dataset.googleGsi = 'true';
    script.onload = renderButton;
    document.head.appendChild(script);

    return () => {
      cancelled = true;
    };
  }, [dispatch, text]);

  if (!GOOGLE_CLIENT_ID) {
    return null;
  }

  return (
    <div className="my-4">
      <div className="relative mb-4 flex items-center">
        <div className="flex-grow border-t border-slate-200" />
        <span className="mx-3 shrink-0 text-xs font-medium uppercase text-slate-400">or</span>
        <div className="flex-grow border-t border-slate-200" />
      </div>
      <div ref={containerRef} className="flex justify-center" />
    </div>
  );
}
