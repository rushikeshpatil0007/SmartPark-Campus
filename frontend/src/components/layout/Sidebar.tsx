import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard, Map, Car, ParkingSquare, Cpu,
  TrendingUp, LogOut, Video, HelpCircle, Star,
  AlertTriangle, HardDrive, FileBarChart, Users, Settings,
  Shield, X
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ isOpen, onClose }) => {
  const { user, logout, isAdmin, isSecurity, isFaculty } = useAuth();

  const navigation = [
    { name: 'Overview Dashboard', href: '/dashboard', icon: LayoutDashboard },
    { name: 'Live Map & Zones', href: '/map', icon: Map },
    { name: 'Entry & Exit Records', href: '/sessions', icon: Car },
    { name: 'Slot Management', href: '/slots', icon: ParkingSquare },
    { name: 'AI ANPR Detections', href: '/ai-detections', icon: Cpu },
    { name: 'Congestion Analytics', href: '/congestion', icon: TrendingUp },
    { name: 'Smart Exit Fast-Tag', href: '/smart-exit', icon: LogOut },
    { name: 'CCTV Camera Feeds', href: '/cctv', icon: Video },
    { name: 'Lost Vehicle & Key Help', href: '/assistance', icon: HelpCircle },
    { name: 'Priority & VIP Bays', href: '/priority', icon: Star },
    { name: 'Overcrowding Alerts', href: '/alerts', icon: AlertTriangle },
    { name: 'Device Health & IoT', href: '/devices', icon: HardDrive },
    { name: 'Analytics & Reports', href: '/reports', icon: FileBarChart },
    ...(isAdmin || isSecurity ? [{ name: 'User & Role Access', href: '/users', icon: Users }] : []),
    ...(isAdmin ? [{ name: 'Settings & Audit Logs', href: '/settings', icon: Settings }] : []),
  ];

  return (
    <>
      {/* Mobile backdrop */}
      {isOpen && (
        <div
          onClick={onClose}
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
        />
      )}

      {/* Sidebar container */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-40 w-64 bg-[#11192E] border-r border-[#243254] flex flex-col transition-transform duration-300 ease-in-out lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Logo block */}
        <div className="h-16 flex items-center justify-between px-6 border-b border-[#243254] bg-[#0E1526]">
          <div className="flex items-center space-x-3">
            <div className="p-2 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <span className="font-bold text-white text-base tracking-wide flex items-center">
                Campus<span className="text-cyan-400">Park</span>
                <span className="ml-1 text-[10px] px-1 bg-cyan-500 text-slate-950 font-black rounded">
                  AI
                </span>
              </span>
              <span className="block text-[10px] text-slate-400 uppercase tracking-widest font-mono">
                Smart Command
              </span>
            </div>
          </div>
          <button
            onClick={onClose}
            className="lg:hidden text-slate-400 hover:text-white p-1 rounded-md"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation list */}
        <div className="flex-1 overflow-y-auto py-4 px-3 space-y-1 custom-scrollbar">
          <div className="px-3 pb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Main Operations
          </div>
          {navigation.map((item) => (
            <NavLink
              key={item.name}
              to={item.href}
              onClick={() => onClose()}
              className={({ isActive }) =>
                `flex items-center space-x-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all duration-150 ${
                  isActive
                    ? 'bg-gradient-to-r from-cyan-500/20 to-transparent text-cyan-300 border-l-4 border-cyan-400 pl-2'
                    : 'text-slate-400 hover:bg-[#1C2541]/70 hover:text-slate-200'
                }`
              }
            >
              <item.icon className="w-4 h-4 flex-shrink-0" />
              <span className="truncate">{item.name}</span>
            </NavLink>
          ))}
        </div>

        {/* User Role Card & Logout */}
        <div className="p-4 border-t border-[#243254] bg-[#0E1526]">
          <div className="flex items-center justify-between mb-3">
            <div className="truncate mr-2">
              <div className="text-xs font-semibold text-white truncate">{user?.full_name || 'Guest User'}</div>
              <div className="text-[10px] text-cyan-400 font-mono capitalize">{user?.role || 'Visitor'} • {user?.department || 'Campus'}</div>
            </div>
            <span className="px-2 py-0.5 text-[9px] bg-slate-800 text-slate-300 rounded-full font-mono border border-slate-700">
              v1.0
            </span>
          </div>
          <button
            onClick={logout}
            className="w-full flex items-center justify-center space-x-2 px-3 py-2 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 rounded-xl text-xs font-semibold transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>
    </>
  );
};
