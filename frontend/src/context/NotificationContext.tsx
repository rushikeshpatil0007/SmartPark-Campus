import React, { createContext, useContext, useState, useEffect } from 'react';
import { wsService } from '../services/websocket';

export interface ToastMessage {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  title: string;
  message: string;
  timestamp: string;
  isSimulated?: boolean;
}

interface NotificationContextType {
  toasts: ToastMessage[];
  addToast: (toast: Omit<ToastMessage, 'id' | 'timestamp'>) => void;
  removeToast: (id: string) => void;
  wsConnected: boolean;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [wsConnected, setWsConnected] = useState<boolean>(false);

  const addToast = (toast: Omit<ToastMessage, 'id' | 'timestamp'>) => {
    const id = Math.random().toString(36).substring(2, 9);
    const newToast: ToastMessage = {
      ...toast,
      id,
      timestamp: new Date().toLocaleTimeString(),
    };
    setToasts((prev) => [newToast, ...prev].slice(0, 6)); // keep last 6

    setTimeout(() => {
      removeToast(id);
    }, 6000);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  useEffect(() => {
    wsService.connect();

    const unregStatus = wsService.on('connection_status', (data) => {
      setWsConnected(data.connected);
    });

    const unregEntry = wsService.on('VEHICLE_ENTRY', (data) => {
      addToast({
        type: 'info',
        title: 'Vehicle Gate Entry',
        message: `${data.plate_number} (${data.vehicle_type}) assigned to ${data.slot} in ${data.zone}`,
        isSimulated: data.is_simulated,
      });
    });

    const unregExit = wsService.on('VEHICLE_EXIT', (data) => {
      addToast({
        type: 'success',
        title: 'Vehicle Gate Exit',
        message: `${data.plate_number} departed from ${data.exit_gate}. Settled fee: ₹${data.fee_amount}`,
        isSimulated: data.is_simulated,
      });
    });

    return () => {
      unregStatus();
      unregEntry();
      unregExit();
    };
  }, []);

  return (
    <NotificationContext.Provider value={{ toasts, addToast, removeToast, wsConnected }}>
      {children}
      {/* Toast container */}
      <div className="fixed bottom-5 right-5 z-50 flex flex-col space-y-2 max-w-sm w-full pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto p-4 rounded-xl shadow-2xl border backdrop-blur-md transition-all transform duration-300 translate-y-0 ${
              t.type === 'error'
                ? 'bg-rose-950/90 border-rose-600 text-rose-100'
                : t.type === 'warning'
                ? 'bg-amber-950/90 border-amber-600 text-amber-100'
                : t.type === 'success'
                ? 'bg-emerald-950/90 border-emerald-500 text-emerald-100'
                : 'bg-slate-900/90 border-cyan-500/50 text-slate-100'
            }`}
          >
            <div className="flex items-start justify-between">
              <div className="flex-1">
                <div className="flex items-center space-x-2">
                  <span className="font-semibold text-sm">{t.title}</span>
                  {t.isSimulated && (
                    <span className="px-1.5 py-0.5 text-[10px] bg-amber-500/20 text-amber-400 border border-amber-500/40 rounded font-mono font-bold">
                      SIMULATED
                    </span>
                  )}
                </div>
                <p className="text-xs mt-1 text-slate-300 leading-relaxed">{t.message}</p>
                <span className="text-[10px] text-slate-400 block mt-1">{t.timestamp}</span>
              </div>
              <button
                onClick={() => removeToast(t.id)}
                className="text-slate-400 hover:text-white text-sm ml-2 focus:outline-none"
              >
                ✕
              </button>
            </div>
          </div>
        ))}
      </div>
    </NotificationContext.Provider>
  );
};

export const useNotification = () => {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotification must be used within a NotificationProvider');
  }
  return context;
};
