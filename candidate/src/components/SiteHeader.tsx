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
      <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between gap-4 px-4 py-3 sm:px-6 sm:py-4 lg:px-10 xl:px-12">
        <Link to="/" className="flex shrink-0 items-center gap-2 whitespace-nowrap">
          <img
            src="/essprout-logo.jpg"
            alt="ESSPROUT"
            className="h-8 w-8 shrink-0 rounded-lg bg-white object-contain"
          />
          <span className="text-lg font-bold tracking-tight text-[#151515]">ESSPROUT</span>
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

        <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
          {user ? (
            <ProfileDropdown />
          ) : (
            <>
              <Link
                to="/login"
                className="whitespace-nowrap rounded-full bg-[#079B55] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#056B3C] sm:px-5 sm:text-sm"
              >
                Login
              </Link>
            </>
          )}
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#E2E6E3] text-[#151515] transition hover:bg-[#F7F8F6] md:hidden"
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
