import { Routes, Route, Navigate } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { ProtectedRoute } from '@/routes/ProtectedRoute';
import { FeatureRoute } from '@/routes/FeatureRoute';
import { LoginPage } from '@/pages/LoginPage';
import { RegisterPage } from '@/pages/RegisterPage';
import { AcceptInvitePage } from '@/pages/AcceptInvitePage';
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
import { SuperAdminPage } from '@/pages/SuperAdminPage';
import { OrganizationsPage } from '@/pages/OrganizationsPage';
import { OrganizationDetailPage } from '@/pages/OrganizationDetailPage';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/accept-invite" element={<AcceptInvitePage />} />
      <Route path="/data-deletion" element={<DataDeletionPage />} />
      <Route path="/data-deletion-status/:confirmationCode" element={<DataDeletionStatusPage />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/crm" element={<FeatureRoute featureKey="crm"><CrmPage /></FeatureRoute>} />
          <Route path="/crm/:id" element={<FeatureRoute featureKey="crm"><ClientDetailPage /></FeatureRoute>} />
          <Route path="/support" element={<FeatureRoute featureKey="support"><SupportPage /></FeatureRoute>} />
          <Route path="/projects" element={<FeatureRoute featureKey="projects"><ProjectsPage /></FeatureRoute>} />
          <Route path="/projects/:id" element={<FeatureRoute featureKey="projects"><ProjectDetailPage /></FeatureRoute>} />
          <Route path="/finance" element={<FeatureRoute featureKey="finance"><FinancePage /></FeatureRoute>} />
          <Route path="/hr" element={<FeatureRoute featureKey="hr"><HrPage /></FeatureRoute>} />
          <Route path="/marketing" element={<FeatureRoute featureKey="marketing"><MarketingPage /></FeatureRoute>} />
          <Route path="/research" element={<FeatureRoute featureKey="research"><ResearchPage /></FeatureRoute>} />
          <Route path="/website" element={<FeatureRoute featureKey="website"><WebsitePage /></FeatureRoute>} />
          <Route path="/analytics" element={<FeatureRoute featureKey="analytics"><AnalyticsPage /></FeatureRoute>} />
          <Route path="/knowledge" element={<FeatureRoute featureKey="knowledge"><KnowledgePage /></FeatureRoute>} />
          <Route path="/documents" element={<FeatureRoute featureKey="documents"><DocumentsPage /></FeatureRoute>} />
          <Route path="/automation" element={<FeatureRoute featureKey="automation"><AutomationPage /></FeatureRoute>} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/trash" element={<TrashPage />} />
          <Route path="/super-admin" element={<SuperAdminPage />} />
          <Route path="/organizations" element={<OrganizationsPage />} />
          <Route path="/organizations/:id" element={<OrganizationDetailPage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
