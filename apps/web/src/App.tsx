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
import { QualityDocumentsPage } from './pages/QualityDocumentsPage';
import { OmbudsmanPage } from './pages/OmbudsmanPage';
import { OmbudsmanDetailPage } from './pages/OmbudsmanDetailPage';
import { StrategicPlansPage } from './pages/StrategicPlansPage';
import { StrategicPlanDetailPage } from './pages/StrategicPlanDetailPage';
import { StrategicActionsPage } from './pages/StrategicActionsPage';
import { AccreditationPage } from './pages/AccreditationPage';
import { AccreditationDetailPage } from './pages/AccreditationDetailPage';
import { MeetingMinutesPage } from './pages/MeetingMinutesPage';
import { TasksPage } from './pages/TasksPage';
import { TaskDetailPage } from './pages/TaskDetailPage';
import { TasksExecutivePage } from './pages/TasksExecutivePage';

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

const ManagerOrAuditorRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  if (!user || user.role === 'FUNCIONARIO') {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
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

              {/* Módulo de Tarefas */}
              <Route path="/tasks" element={<TasksPage />} />
              <Route
                path="/tasks/executive"
                element={
                  <ManagerOrAuditorRoute>
                    <TasksExecutivePage />
                  </ManagerOrAuditorRoute>
                }
              />
              <Route path="/tasks/:id" element={<TaskDetailPage />} />

              {/* Módulo de Qualidade */}
              <Route path="/quality/processes" element={<ProcessMappingPage />} />
              <Route path="/quality/processes/:id" element={<ProcessDetailPage />} />
              <Route path="/quality/documents" element={<QualityDocumentsPage />} />
              <Route path="/quality/ombudsman" element={<ManagerOrAuditorRoute><OmbudsmanPage /></ManagerOrAuditorRoute>} />
              <Route path="/quality/ombudsman/:id" element={<ManagerOrAuditorRoute><OmbudsmanDetailPage /></ManagerOrAuditorRoute>} />
              <Route path="/quality" element={<QualityPage />} />
              <Route path="/quality/:id" element={<QualityDetailPage />} />

              {/* Planejamento Estratégico */}
              <Route path="/strategy/plans" element={<ManagerOrAuditorRoute><StrategicPlansPage /></ManagerOrAuditorRoute>} />
              <Route path="/strategy/plans/:id" element={<ManagerOrAuditorRoute><StrategicPlanDetailPage /></ManagerOrAuditorRoute>} />
              <Route path="/strategy/actions" element={<ManagerOrAuditorRoute><StrategicActionsPage /></ManagerOrAuditorRoute>} />

              {/* Acreditação (ONA & Manuais) */}
              <Route path="/accreditation" element={<ManagerOrAuditorRoute><AccreditationPage /></ManagerOrAuditorRoute>} />
              <Route path="/accreditation/minutes" element={<ManagerOrAuditorRoute><MeetingMinutesPage /></ManagerOrAuditorRoute>} />
              <Route path="/accreditation/:id" element={<ManagerOrAuditorRoute><AccreditationDetailPage /></ManagerOrAuditorRoute>} />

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
