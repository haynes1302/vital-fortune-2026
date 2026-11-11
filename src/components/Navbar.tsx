import React, { useState, useRef, useEffect } from 'react';
import { 
  Sparkles, 
  Sliders, 
  MonitorPlay, 
  Volume2, 
  VolumeX, 
  Gift, 
  LogOut, 
  ShieldCheck, 
  UserCheck, 
  ChevronDown,
  Check
} from 'lucide-react';
import { soundManager } from '../utils/audio';
import { UserRole } from '../types/auth';

interface NavbarProps {
  currentTab: 'employee' | 'admin' | 'stage';
  onSelectTab: (tab: 'employee' | 'admin' | 'stage') => void;
  remainingPrizes: number;
  totalDraws: number;
  isMuted: boolean;
  onToggleMute: () => void;
  eventName: string;
  role: UserRole | null;
  userEmail: string | null;
  onLogout: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentTab,
  onSelectTab,
  remainingPrizes,
  totalDraws,
  isMuted,
  onToggleMute,
  eventName,
  role,
  userEmail,
  onLogout,
}) => {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const getTabLabel = () => {
    switch (currentTab) {
      case 'employee':
        return 'Draw Page';
      case 'admin':
        return 'Admin Page';
      case 'stage':
        return 'Stage View';
      default:
        return 'Menu';
    }
  };

  const getTabIcon = () => {
    switch (currentTab) {
      case 'employee':
        return <Sparkles className="w-4 h-4 text-amber-400" />;
      case 'admin':
        return <Sliders className="w-4 h-4 text-amber-400" />;
      case 'stage':
        return <MonitorPlay className="w-4 h-4 text-amber-400" />;
    }
  };

  return (
    <header className="sticky top-0 z-50 w-full bg-slate-950/95 backdrop-blur-md border-b border-amber-500/20 shadow-xl">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 sm:h-20 flex items-center justify-between gap-3">
        {/* Brand / Logo */}
        <div 
          onClick={() => onSelectTab('employee')}
          className="flex items-center gap-2.5 cursor-pointer group shrink-0"
        >
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-tr from-amber-600 via-amber-500 to-yellow-300 p-0.5 shadow-lg group-hover:scale-105 transition-transform shrink-0">
            <div className="w-full h-full bg-slate-950 rounded-[10px] flex items-center justify-center">
              <Gift className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400 group-hover:rotate-12 transition-transform" />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h1 className="font-serif-gala text-sm sm:text-lg font-bold text-white tracking-wide whitespace-nowrap">
                LUCKY DRAW
              </h1>
              <span className="hidden sm:inline-block px-1.5 py-0.5 rounded text-[10px] uppercase font-bold tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/30">
                LIVE
              </span>
            </div>
            <p className="text-[10px] sm:text-[11px] text-slate-400 truncate max-w-[130px] sm:max-w-xs">
              2026
            </p>
          </div>
        </div>

        {/* Right Navigation & Actions Group */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Audio Mute/Unmute Quick Toggle */}
          <button
            onClick={() => {
              onToggleMute();
              soundManager.playTick(1.2);
            }}
            aria-label={isMuted ? 'Unmute sounds' : 'Mute sounds'}
            className="p-2 sm:p-2.5 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 text-slate-300 hover:text-amber-400 transition-colors shrink-0 cursor-pointer"
            title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
          >
            {isMuted ? <VolumeX className="w-4 h-4 text-slate-500" /> : <Volume2 className="w-4 h-4 text-amber-400" />}
          </button>

          {/* MAIN DROPDOWN LIST */}
          <div className="relative shrink-0" ref={dropdownRef}>
            <button
              onClick={() => setDropdownOpen(prev => !prev)}
              className="flex items-center gap-2 px-3 sm:px-4 py-2 rounded-xl bg-gradient-to-r from-slate-900 to-slate-950 border border-amber-500/40 hover:border-amber-400 text-white text-xs sm:text-sm font-bold shadow-md transition-all active:scale-95 cursor-pointer"
              aria-haspopup="true"
              aria-expanded={dropdownOpen}
            >
              <div className="flex items-center gap-1.5">
                {getTabIcon()}
                <span className="font-semibold text-slate-100">{getTabLabel()}</span>
              </div>
              <ChevronDown className={`w-3.5 h-3.5 text-amber-400 transition-transform duration-200 ${dropdownOpen ? 'rotate-180' : ''}`} />
            </button>

            {/* Dropdown Menu Popup */}
            {dropdownOpen && (
              <div className="absolute right-0 mt-2 w-64 rounded-2xl bg-slate-900 border-2 border-amber-500/40 shadow-2xl p-2 z-50 animate-in fade-in zoom-in-95 duration-150">
                {/* User info header inside dropdown */}
                {userEmail && (
                  <div className="px-3 py-2.5 mb-2 rounded-xl bg-slate-950 border border-slate-800/80">
                    <div className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">
                      Signed in as
                    </div>
                    <div className="text-xs font-mono font-bold text-white truncate mt-0.5">
                      {userEmail}
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      {role === 'admin' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                          <ShieldCheck className="w-3 h-3 text-amber-400" />
                          <span>Administrator</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-300 border border-slate-700">
                          <UserCheck className="w-3 h-3 text-slate-400" />
                          <span>Participant</span>
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Section title */}
                <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Navigation
                </div>

                {/* Navigation Options */}
                <div className="space-y-1">
                  {/* 1. Draw Page (Available to all users) */}
                  <button
                    onClick={() => {
                      onSelectTab('employee');
                      setDropdownOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                      currentTab === 'employee'
                        ? 'bg-gradient-to-r from-amber-500 to-yellow-500 text-slate-950 font-bold'
                        : 'text-slate-200 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <Sparkles className={`w-4 h-4 ${currentTab === 'employee' ? 'text-slate-950' : 'text-amber-400'}`} />
                      <span>Draw Page</span>
                    </div>
                    {currentTab === 'employee' && <Check className="w-4 h-4" />}
                  </button>

                  {/* 2. Admin Page (Only if Admin, hidden for Employee) */}
                  {role === 'admin' && (
                    <button
                      onClick={() => {
                        onSelectTab('admin');
                        setDropdownOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                        currentTab === 'admin'
                          ? 'bg-gradient-to-r from-amber-500 to-yellow-500 text-slate-950 font-bold'
                          : 'text-slate-200 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <Sliders className={`w-4 h-4 ${currentTab === 'admin' ? 'text-slate-950' : 'text-amber-400'}`} />
                        <span>Admin Page</span>
                      </div>
                      {currentTab === 'admin' && <Check className="w-4 h-4" />}
                    </button>
                  )}

                  {/* 3. Stage View (Only if Admin, hidden for Employee) */}
                  {role === 'admin' && (
                    <button
                      onClick={() => {
                        onSelectTab('stage');
                        setDropdownOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                        currentTab === 'stage'
                          ? 'bg-gradient-to-r from-amber-500 to-yellow-500 text-slate-950 font-bold'
                          : 'text-slate-200 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <MonitorPlay className={`w-4 h-4 ${currentTab === 'stage' ? 'text-slate-950' : 'text-amber-400'}`} />
                        <span>Stage View</span>
                      </div>
                      {currentTab === 'stage' && <Check className="w-4 h-4" />}
                    </button>
                  )}
                </div>

                {/* Divider */}
                <div className="my-2 border-t border-slate-800" />

                {/* Logout Option */}
                <button
                  onClick={() => {
                    setDropdownOpen(false);
                    onLogout();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-bold text-rose-300 hover:text-white bg-rose-950/40 hover:bg-rose-900/60 border border-rose-500/40 transition-colors cursor-pointer"
                >
                  <LogOut className="w-4 h-4 text-rose-400" />
                  <span>Logout</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
