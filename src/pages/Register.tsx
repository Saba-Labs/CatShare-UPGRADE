import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import SellerEntry, {PasswordField} from './SellerEntry';
import {FiMail, FiUser} from 'react-icons/fi';
import { authService } from '../services/authService';
import { useToast } from '../context/ToastContext';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../supabaseClient';
import { logSignUp, logSignUpFailed, logSignUpCancelled } from '../config/analyticsEvents';
import { resolveStoreSlugFromHostname } from '../utils/storefrontDomain';

export default function Register() {

  const navigate = useNavigate();
  const subdomainStoreSlug = resolveStoreSlugFromHostname();
  const { showToast } = useToast();
  const { supabaseDataLoading } = useAuth();

  const [formData, setFormData] = useState({
    displayName: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [authLoading, setAuthLoading] = useState<string | null>(null);
  const [hasJustSignedUp, setHasJustSignedUp] = useState(false);
  /** Set after email sign-up when Supabase did not create a session (confirmation email flow). */
  const [emailConfirmationSentTo, setEmailConfirmationSentTo] = useState<string | null>(null);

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

  useEffect(() => {
    if (!subdomainStoreSlug) return;
    navigate('/', { replace: true });
  }, [subdomainStoreSlug, navigate]);

  useEffect(() => {
    if (hasJustSignedUp && !supabaseDataLoading) {
      navigate('/welcome');
      setHasJustSignedUp(false);
    }
  }, [hasJustSignedUp, supabaseDataLoading, navigate]);

  const validatePassword = (password: string) => {
    const errors = [];
    if (password.length < 6) errors.push('At least 6 characters');
    if (!/[A-Z]/.test(password)) errors.push('One uppercase letter');
    if (!/[0-9]/.test(password)) errors.push('One number');
    return errors;
  };

  const passwordRequirements = validatePassword(formData.password);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!formData.displayName.trim()) {
      setError('Please enter your name');
      return;
    }
    if (formData.password !== formData.confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    if (passwordRequirements.length > 0) {
      setError('Password does not meet requirements');
      return;
    }

    setIsLoading(true);

    try {
      await authService.registerWithEmail(formData.email, formData.password, formData.displayName);
      logSignUp('email');
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        setHasJustSignedUp(true);
      } else {
        setEmailConfirmationSentTo(formData.email.trim());
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Registration failed';
      setError(errorMessage);
      logSignUpFailed('email', errorMessage);
      showToast(errorMessage, 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleSignUp = async () => {
    setError('');
    setAuthLoading('google');

    try {
      await authService.loginWithGoogle();
      logSignUp('google');
      setHasJustSignedUp(true);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Google signup failed';
      if (isAuthCancelError(errorMessage)) {
        logSignUpCancelled('google');
        showToast('Signup cancelled', 'info');
      } else {
        setError(errorMessage);
        logSignUpFailed('google', errorMessage);
        showToast(errorMessage, 'error');
      }
    } finally {
      setAuthLoading(null);
    }
  };

  return (
    <SellerEntry signup busy={isLoading || hasJustSignedUp || !!authLoading}
      error={error} google={handleGoogleSignUp} confirmation={emailConfirmationSentTo}>
      <form onSubmit={handleRegister}>
        <div>
          <label htmlFor="register-name">Full name</label>
          <div className="cs-field"><FiUser aria-hidden/>
            <input id="register-name" name="displayName" autoComplete="name" placeholder="Your name"
              value={formData.displayName} onChange={handleInputChange} required/>
          </div>
        </div>
        <div>
          <label htmlFor="register-email">Email</label>
          <div className="cs-field"><FiMail aria-hidden/>
            <input id="register-email" type="email" name="email" inputMode="email" autoComplete="email"
              autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="you@example.com"
              value={formData.email} onChange={handleInputChange} required/>
          </div>
        </div>
        <div>
          <PasswordField id="register-password" label="Password" name="password" placeholder="Create a password"
            autoComplete="new-password" aria-describedby="cs-rules" value={formData.password} onChange={handleInputChange}/>
          <div id="cs-rules">{passwordRequirements.length
            ? 'Required · '+passwordRequirements.join(', ').toLowerCase()
            : '✓ Password requirements met'}</div>
        </div>
        <PasswordField id="register-confirm" label="Confirm password" name="confirmPassword" placeholder="Repeat password"
          autoComplete="new-password" value={formData.confirmPassword} onChange={handleInputChange}/>
        <button className="cs-primary" type="submit" disabled={passwordRequirements.length>0}>Create free account</button>
      </form>
    </SellerEntry>
  );
}
