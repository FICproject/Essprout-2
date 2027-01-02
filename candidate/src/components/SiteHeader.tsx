import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import ProfileDropdown from './ProfileDropdown';
import { getStoredUser } from '../lib/api';

interface SiteHeaderProps {
  activePath?: '/' | '/jobs' | '/companies' | '/hot-jobs' | '/subscriptions' | '/about';
  sticky?: boolean;
}

const NAV_LINKS = [
  { to: '/jobs' as const, label: 'Find Jobs' },
  { to: '/companies' as const, label: 'Companies' },
  { to: '/hot-jobs' as const, label: 'Hot Jobs' },
  { to: '/subscriptions' as const, label: 'Premium' },
  { to: '/about' as const, label: 'About Us' },
];

export default function SiteHeader({ activePath, sticky = true }: SiteHeaderProps) {
  const user = getStoredUser();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <header
      className={`${sticky ? 'sticky top-0 z-40' : ''} border-b border-[#E2E6E3] bg-white/95 backdrop-blur`}
    >
      <div className="mx-auto flex w-full max-w-[1600px] items-center justify-between gap-2 px-3 py-2.5 sm:gap-4 sm:px-6 sm:py-3.5 lg:px-8 xl:px-10">
        <Link to="/" className="flex shrink-0 items-center gap-1.5 whitespace-nowrap sm:gap-2">
          <img
            src="/essprout-logo.jpg"
            alt="ESSPROUT"
            className="h-7 w-7 shrink-0 rounded-lg bg-white object-contain sm:h-8 sm:w-8"
          />
          <span className="text-base font-bold tracking-tight text-[#151515] sm:text-lg">ESSPROUT</span>
        </Link>

        <nav className="hidden items-center gap-6 text-sm font-medium text-[#151515] md:flex lg:gap-7">
          {!user && (
            <Link
              to="/"
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#079B55] ${
                activePath === '/' ? 'font-semibold text-[#079B55]' : ''
              }`}
            >
              Home
            </Link>
          )}
          {NAV_LINKS.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#079B55] ${
                activePath === link.to ? 'font-semibold text-[#079B55]' : ''
              }`}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
          {user ? (
            <ProfileDropdown />
          ) : (
            <>
              <Link
                to="/login"
                className="shrink-0 whitespace-nowrap rounded-full bg-[#079B55] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#056B3C] sm:px-5 sm:py-2 sm:text-sm"
              >
                Login
              </Link>
            </>
          )}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E2E6E3] text-[#151515] transition hover:bg-[#F7F8F6] sm:h-10 sm:w-10 md:hidden"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <nav
          className="border-t border-[#E2E6E3] bg-white px-4 py-3 text-sm font-medium text-[#151515] md:hidden"
          aria-label="Mobile navigation"
        >
          <div className="flex flex-col gap-1">
            {!user && (
              <Link
                to="/"
                onClick={() => setMobileMenuOpen(false)}
                className={`flex min-h-[44px] items-center rounded-lg px-3 transition hover:bg-[#F7F8F6] ${
                  activePath === '/' ? 'bg-[#E6F5ED] font-semibold text-[#056B3C]' : ''
                }`}
              >
                Home
              </Link>
            )}
            {NAV_LINKS.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                onClick={() => setMobileMenuOpen(false)}
                className={`flex min-h-[44px] items-center rounded-lg px-3 transition hover:bg-[#F7F8F6] ${
                  activePath === link.to ? 'bg-[#E6F5ED] font-semibold text-[#056B3C]' : ''
                }`}
              >
                {link.label}
              </Link>
            ))}
            <div className="my-1 border-t border-[#E2E6E3]" />
            <a
              href={
                (import.meta.env.VITE_EMPLOYER_URL || '').trim()
                  ? `${(import.meta.env.VITE_EMPLOYER_URL || '').trim().replace(/\/+$/, '')}/`
                  : '/employer-portal/'
              }
              className="flex min-h-[44px] items-center rounded-lg px-3 text-[#2C4364] transition hover:bg-[#EAEFF5]"
            >
              Employer Portal
            </a>
            {!user && (
              <Link
                to="/register"
                onClick={() => setMobileMenuOpen(false)}
                className="mt-1 flex min-h-[44px] items-center justify-center rounded-xl bg-[#079B55] px-4 font-semibold text-white transition hover:bg-[#056B3C]"
              >
                Create Free Account
              </Link>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
