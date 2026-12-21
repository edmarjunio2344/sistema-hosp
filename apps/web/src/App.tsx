import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { AppLayout } from './components/AppLayout';
import { LoginPage } from './pages/LoginPage';
import { HomePage } from './pages/HomePage';
import { DemandsPage } from './pages/DemandsPage';
import { DemandDetailPage } from './pages/DemandDetailPage';
import { SearchPage } from './pages/SearchPage';
import { TrainingsPage } from './pages/TrainingsPage';
import { TrainingDetailPage } from './pages/TrainingDetailPage';
import { ReportsPage } from './pages/ReportsPage';
import { AuditPage } from './pages/AuditPage';
import { AdminCatalogPage } from './pages/AdminCatalogPage';
import { SecurityPage } from './pages/SecurityPage';
import { InviteAcceptPage } from './pages/InviteAcceptPage';
import { QualityPage } from './pages/QualityPage';
import { QualityDetailPage } from './pages/QualityDetailPage';
import { ProcessMappingPage } from './pages/ProcessMappingPage';
import { ProcessDetailPage } from './pages/ProcessDetailPage';

const ProtectedRoutes: React.FC = () => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
        Verificando sessão segura...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <AppLayout />;
};

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/convite/:token" element={<InviteAcceptPage />} />
            <Route element={<ProtectedRoutes />}>
              {/* Tela Inicial (Hub dos Módulos) */}
              <Route path="/" element={<HomePage />} />

              {/* Módulo de Qualidade */}
              <Route path="/quality/processes" element={<ProcessMappingPage />} />
              <Route path="/quality/processes/:id" element={<ProcessDetailPage />} />
              <Route path="/quality" element={<QualityPage />} />
              <Route path="/quality/:id" element={<QualityDetailPage />} />

              {/* Gestão de Informações */}
              <Route path="/demands" element={<DemandsPage />} />
              <Route path="/demands/:id" element={<DemandDetailPage />} />
              <Route path="/search" element={<SearchPage />} />
              <Route path="/trainings" element={<TrainingsPage />} />
              <Route path="/trainings/:id" element={<TrainingDetailPage />} />
              <Route path="/reports" element={<ReportsPage />} />

              {/* Configurações */}
              <Route path="/admin" element={<AdminCatalogPage />} />
              <Route path="/audit" element={<AuditPage />} />
              <Route path="/security" element={<SecurityPage />} />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
};
