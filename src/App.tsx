import { useState } from 'react';
import { ErpProvider, useErp } from './context/ErpContext';
import { LanguageProvider } from './i18n/LanguageContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { DayEndDashboard } from './components/DayEndDashboard';
import { SubscriptionAdminView } from './components/SubscriptionAdminView';

function RootShell() {
  const erp = useErp();
  const [showAdmin, setShowAdmin] = useState(false);

  if (erp.isAuthenticated) {
    return <DayEndDashboard />;
  }
  if (showAdmin) {
    return <SubscriptionAdminView onBack={() => setShowAdmin(false)} />;
  }
  return <LoginView onOpenAdmin={() => setShowAdmin(true)} />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <LanguageProvider>
        <ErpProvider>
          <RootShell />
        </ErpProvider>
      </LanguageProvider>
    </ErrorBoundary>
  );
}
