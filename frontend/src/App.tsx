import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';

// Layout
import { Layout } from './components/layout/Layout';

// Pages
import { Login } from './pages/Login';
import { OverviewDashboard } from './pages/OverviewDashboard';
import { ParkingMapZones } from './pages/ParkingMapZones';
import { VehicleSessions } from './pages/VehicleSessions';
import { SlotManagement } from './pages/SlotManagement';
import { AIDetectionEvents } from './pages/AIDetectionEvents';
import { TrafficCongestion } from './pages/TrafficCongestion';
import { SmartExitManagement } from './pages/SmartExitManagement';
import { CCTVMonitoring } from './pages/CCTVMonitoring';
import { LostVehicleKeyAssistance } from './pages/LostVehicleKeyAssistance';
import { PriorityParking } from './pages/PriorityParking';
import { OvercrowdingAlerts } from './pages/OvercrowdingAlerts';
import { DeviceHealthPage } from './pages/DeviceHealth';
import { AnalyticsReports } from './pages/AnalyticsReports';
import { UserRoleManagement } from './pages/UserRoleManagement';
import { SettingsAuditLogs } from './pages/SettingsAuditLogs';

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AuthProvider>
        <NotificationProvider>
          <Routes>
            <Route path="/login" element={<Login />} />

            <Route path="/" element={<Layout />}>
              <Route index element={<Navigate to="/dashboard" replace />} />
              <Route path="dashboard" element={<OverviewDashboard />} />
              <Route path="map" element={<ParkingMapZones />} />
              <Route path="sessions" element={<VehicleSessions />} />
              <Route path="slots" element={<SlotManagement />} />
              <Route path="ai-detections" element={<AIDetectionEvents />} />
              <Route path="congestion" element={<TrafficCongestion />} />
              <Route path="smart-exit" element={<SmartExitManagement />} />
              <Route path="cctv" element={<CCTVMonitoring />} />
              <Route path="assistance" element={<LostVehicleKeyAssistance />} />
              <Route path="priority" element={<PriorityParking />} />
              <Route path="alerts" element={<OvercrowdingAlerts />} />
              <Route path="devices" element={<DeviceHealthPage />} />
              <Route path="reports" element={<AnalyticsReports />} />
              <Route path="users" element={<UserRoleManagement />} />
              <Route path="settings" element={<SettingsAuditLogs />} />
            </Route>

            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </NotificationProvider>
      </AuthProvider>
    </BrowserRouter>
  );
};

export default App;
