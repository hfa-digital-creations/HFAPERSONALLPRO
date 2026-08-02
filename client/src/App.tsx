import { Routes, Route, Navigate } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { ProtectedRoute } from '@/routes/ProtectedRoute';
import { LoginPage } from '@/pages/LoginPage';
import { RegisterPage } from '@/pages/RegisterPage';
import { DataDeletionPage } from '@/pages/DataDeletionPage';
import { DataDeletionStatusPage } from '@/pages/DataDeletionStatusPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { CrmPage } from '@/pages/CrmPage';
import { SupportPage } from '@/pages/SupportPage';
import { ClientDetailPage } from '@/pages/ClientDetailPage';
import { ProjectsPage } from '@/pages/ProjectsPage';
import { ProjectDetailPage } from '@/pages/ProjectDetailPage';
import { DocumentsPage } from '@/pages/DocumentsPage';
import { KnowledgePage } from '@/pages/KnowledgePage';
import { MarketingPage } from '@/pages/MarketingPage';
import { ResearchPage } from '@/pages/ResearchPage';
import { AutomationPage } from '@/pages/AutomationPage';
import { FinancePage } from '@/pages/FinancePage';
import { HrPage } from '@/pages/HrPage';
import { AnalyticsPage } from '@/pages/AnalyticsPage';
import { WebsitePage } from '@/pages/WebsitePage';
import { PlaceholderPage } from '@/pages/PlaceholderPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { TrashPage } from '@/pages/TrashPage';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/data-deletion" element={<DataDeletionPage />} />
      <Route path="/data-deletion-status/:confirmationCode" element={<DataDeletionStatusPage />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/crm" element={<CrmPage />} />
          <Route path="/crm/:id" element={<ClientDetailPage />} />
          <Route path="/support" element={<SupportPage />} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/projects/:id" element={<ProjectDetailPage />} />
          <Route path="/finance" element={<FinancePage />} />
          <Route path="/hr" element={<HrPage />} />
          <Route path="/marketing" element={<MarketingPage />} />
          <Route path="/research" element={<ResearchPage />} />
          <Route path="/website" element={<WebsitePage />} />
          <Route path="/analytics" element={<AnalyticsPage />} />
          <Route path="/knowledge" element={<KnowledgePage />} />
          <Route path="/documents" element={<DocumentsPage />} />
          <Route path="/automation" element={<AutomationPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/trash" element={<TrashPage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
