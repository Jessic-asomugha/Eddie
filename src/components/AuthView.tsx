import React, { useState } from 'react';
import { Loader2, LockKeyhole } from 'lucide-react';
import { createAccount, signIn } from '../services/backendApi';
import { EddieMark } from './EddieMark';

interface AuthViewProps {
  onAuthenticated: (token: string) => void;
}

export const AuthView: React.FC<AuthViewProps> = ({ onAuthenticated }) => {
  const [isRegistering, setIsRegistering] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setIsSubmitting(true);
    try {
      const session = isRegistering
        ? await createAccount(fullName, email, password)
        : await signIn(email, password);
      onAuthenticated(session.access_token);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Eddie couldn’t sign you in. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center bg-[#FAF9F5] dark:bg-[#101616] px-4 py-10 text-[#1C2424] dark:text-[#EDF2F2]">
      <section className="w-full max-w-md rounded-3xl border border-[#E4E0D5] dark:border-[#243030] bg-white dark:bg-[#151E1E] p-7 sm:p-9 shadow-sm">
        <div className="flex items-center gap-3 mb-8">
          <EddieMark className="w-10 h-10" />
          <span className="font-display text-2xl font-semibold">Eddie</span>
        </div>
        <div className="mb-6">
          <p className="text-xs font-semibold tracking-wide uppercase text-[#0F5C5B] dark:text-[#4AD2C5] mb-2">
            Your job search, grounded in your story
          </p>
          <h1 className="font-display text-2xl font-semibold">
            {isRegistering ? 'Create your account' : 'Welcome back'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#617070] dark:text-[#98A7A7]">
            {isRegistering
              ? 'Your profile and preferences are saved privately to your account.'
              : 'Sign in to open your Master Profile and Work Preferences.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {isRegistering && (
            <label className="block text-sm font-medium">
              Your name
              <input
                autoComplete="name"
                required
                maxLength={200}
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                className="mt-1.5 w-full rounded-xl bg-[#FAF9F5] dark:bg-[#101616] border border-[#DFDBD0] dark:border-[#2A3838] px-3.5 py-3 text-sm outline-none focus:border-[#0F5C5B] dark:focus:border-[#4AD2C5]"
              />
            </label>
          )}
          <label className="block text-sm font-medium">
            Email
            <input
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="mt-1.5 w-full rounded-xl bg-[#FAF9F5] dark:bg-[#101616] border border-[#DFDBD0] dark:border-[#2A3838] px-3.5 py-3 text-sm outline-none focus:border-[#0F5C5B] dark:focus:border-[#4AD2C5]"
            />
          </label>
          <label className="block text-sm font-medium">
            Password
            <input
              type="password"
              autoComplete={isRegistering ? 'new-password' : 'current-password'}
              minLength={isRegistering ? 8 : undefined}
              maxLength={128}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-1.5 w-full rounded-xl bg-[#FAF9F5] dark:bg-[#101616] border border-[#DFDBD0] dark:border-[#2A3838] px-3.5 py-3 text-sm outline-none focus:border-[#0F5C5B] dark:focus:border-[#4AD2C5]"
            />
            {isRegistering && (
              <span className="block mt-1 text-xs text-[#7D8A8A] dark:text-[#91A0A0]">
                Use at least 8 characters.
              </span>
            )}
          </label>

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3.5 py-3 text-sm text-red-700 dark:text-red-300"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F5C5B] hover:bg-[#0B4A49] dark:bg-[#1B7F7A] text-[#FAF9F5] px-4 py-3 text-sm font-semibold transition-colors disabled:opacity-70"
          >
            {isSubmitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <LockKeyhole className="w-4 h-4" />
            )}
            {isRegistering ? 'Create account' : 'Sign in'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-[#617070] dark:text-[#98A7A7]">
          {isRegistering ? 'Already have an account?' : 'New to Eddie?'}{' '}
          <button
            type="button"
            onClick={() => {
              setIsRegistering((current) => !current);
              setError('');
            }}
            className="font-semibold text-[#0F5C5B] dark:text-[#4AD2C5] hover:underline"
          >
            {isRegistering ? 'Sign in' : 'Create an account'}
          </button>
        </p>
      </section>
    </main>
  );
};
