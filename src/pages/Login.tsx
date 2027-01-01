import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import SellerEntry, {PasswordField} from './SellerEntry';
import {FiMail} from 'react-icons/fi';
import { authService } from '../services/authService';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { safeGetFromStorage } from '../utils/safeStorage';
import { supabase } from '../supabaseClient';
import { logLogin, logLoginFailed, logLoginCancelled } from '../config/analyticsEvents';
import { resolveStoreSlugFromHostname } from '../utils/storefrontDomain';

export default function Login() {

  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useToast();
  const { user, supabaseData, loading: authBootstrapLoading } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [authLoading, setAuthLoading] = useState<string | null>(null);
  const [hasJustLoggedIn, setHasJustLoggedIn] = useState(false);

  const [isRedirecting, setIsRedirecting] = useState(false);
  const subdomainStoreSlug = resolveStoreSlugFromHostname();
  const isAuthCancelError = (msg: string): boolean => {
    const m = msg.toLowerCase();
    return (
      m.includes('cancel') ||
      m.includes('cancelled') ||
      m.includes('canceled') ||
      m.includes('popup closed') ||
      m.includes('popup_closed_by_user') ||
      m.includes('sign in cancelled') ||
      m.includes('sign-in cancelled') ||
      m.includes('sign_in_cancelled')
    );
  };

  /** Avoid double redirect / double toast (e.g. React Strict Mode, re-renders). */
  const postAuthRedirectDoneRef = useRef(false);
  const fieldsSyncAttemptedRef = useRef(false);

  useEffect(() => {
    if (!subdomainStoreSlug) return;
    navigate('/', { replace: true });
  }, [subdomainStoreSlug, navigate]);

  useEffect(() => {
    postAuthRedirectDoneRef.current = false;
    fieldsSyncAttemptedRef.current = false;
  }, [user?.uid]);

  /** Password recovery links may land on /login first; send user to set-password page. */
  useLayoutEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        navigate('/reset-password', { replace: true });
      }
    });
    return () => subscription.unsubscribe();
  }, [navigate]);

  /** One-shot sync of legacy local fields when cloud snapshot exists (any visit with session on /login). */
  useEffect(() => {
    if (authService.isOfflineGuest()) return;
    if (authBootstrapLoading) return;
    if (!user?.uid || user.isAnonymous) return;

    const data = supabaseData ?? { fieldsDefinition: null };

    const hasSupabaseFields =
      data.fieldsDefinition &&
      data.fieldsDefinition.fields &&
      Array.isArray(data.fieldsDefinition.fields) &&
      data.fieldsDefinition.fields.length > 0;

    const localStorageFields = safeGetFromStorage('fieldsDefinition', null);
    const hasLocalFields =
      localStorageFields &&
      localStorageFields.fields &&
      Array.isArray(localStorageFields.fields) &&
      localStorageFields.fields.length > 0;

    if (
      supabaseData != null &&
      hasLocalFields &&
      !hasSupabaseFields &&
      user?.uid &&
      !fieldsSyncAttemptedRef.current
    ) {
      fieldsSyncAttemptedRef.current = true;
      import('../services/supabaseSync').then(({ syncFieldsDefinition }) => {
        syncFieldsDefinition(user.uid, localStorageFields).then((result) => {
          if (result.success) {
            console.log('✅ Successfully synced local fields to Supabase');
          } else {
            console.warn('⚠️ Failed to sync local fields:', result.error);
          }
        });
      });
    }
  }, [authBootstrapLoading, user, supabaseData]);

  /**
   * After explicit sign-in from this page: redirect home as soon as session is ready.
   * Do not redirect recovery sessions or "already logged in" visits here (see below).
   */
  useEffect(() => {
    if (authService.isOfflineGuest()) return;
    if (authBootstrapLoading) return;
    if (!user?.uid || user.isAnonymous) return;
    if (!hasJustLoggedIn) return;

    if (postAuthRedirectDoneRef.current) return;
    postAuthRedirectDoneRef.current = true;

    showToast('Login successful!', 'success');
    setHasJustLoggedIn(false);

    navigate('/', { replace: true });
  }, [authBootstrapLoading, user, hasJustLoggedIn, navigate, showToast]);

  /** Already logged in and opened /login: brief delay so PASSWORD_RECOVERY can navigate first. */
  useEffect(() => {
    if (authService.isOfflineGuest()) return;
    if (authBootstrapLoading) return;
    if (!user?.uid || user.isAnonymous) return;
    if (hasJustLoggedIn) return;
    if (location.pathname !== '/login') return;

    const t = window.setTimeout(() => {
      if (window.location.pathname !== '/login') return;
      navigate('/', { replace: true });
    }, 400);
    return () => clearTimeout(t);
  }, [authBootstrapLoading, user, hasJustLoggedIn, location.pathname, navigate]);

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      await authService.loginWithEmail(email, password);
      logLogin('email');
      setIsRedirecting(true);
      setHasJustLoggedIn(true);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Login failed';
      setError(errorMessage);
      logLoginFailed('email', errorMessage);
      showToast(errorMessage, 'error');
      setIsLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError('');
    setAuthLoading('google');
    try {
      const user = await authService.loginWithGoogle();
      if (user) {
        logLogin('google');
        setIsRedirecting(true);
        setHasJustLoggedIn(true);
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Google login failed';
      if (isAuthCancelError(errorMessage)) {
        logLoginCancelled('google');
        showToast('Login cancelled', 'info');
      } else {
        setError(errorMessage);
        logLoginFailed('google', errorMessage);
        showToast(errorMessage, 'error');
      }
      setAuthLoading(null);
    }
  };

  return (
    <SellerEntry busy={isLoading || !!authLoading || isRedirecting} error={error} google={handleGoogleLogin}>
      <form onSubmit={handleEmailLogin}>
        <div>
          <label htmlFor="login-email">Email</label>
          <div className="cs-field"><FiMail aria-hidden/>
            <input id="login-email" type="email" name="email" autoComplete="email" inputMode="email"
              autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="you@example.com"
              value={email} onChange={e=>setEmail(e.target.value)} required/>
          </div>
        </div>
        <PasswordField id="login-password" label="Password" name="password" autoComplete="current-password"
          placeholder="Enter your password" value={password} onChange={e=>setPassword(e.target.value)}/>
        <Link className="cs-forgot" to="/forgot-password">Forgot password?</Link>
        <button className="cs-primary" type="submit">Log in</button>
      </form>
    </SellerEntry>
  );
}
