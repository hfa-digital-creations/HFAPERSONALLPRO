import { Routes, Route, Navigate } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { ProtectedRoute } from '@/routes/ProtectedRoute';
import { FeatureRoute } from '@/routes/FeatureRoute';
import { AdminOnlyRoute, NotSuperAdminRoute } from '@/routes/RoleRoute';
import { LoginPage } from '@/pages/LoginPage';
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
import { OrganizationDetailPage } from '@/pages/OrganizationDetailPage';
import { SalesCallerPage } from '@/pages/SalesCallerPage';
import { AiCompanyPage } from '@/pages/AiCompanyPage';
import { CallPage } from '@/pages/CallPage';
import { CallRecordPage } from '@/pages/CallRecordPage';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/accept-invite" element={<AcceptInvitePage />} />
      <Route path="/data-deletion" element={<DataDeletionPage />} />
      <Route path="/call/:token" element={<CallPage />} />
      <Route path="/data-deletion-status/:confirmationCode" element={<DataDeletionStatusPage />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/crm" element={<FeatureRoute featureKey="crm"><CrmPage /></FeatureRoute>} />
          <Route path="/crm/:id" element={<FeatureRoute featureKey="crm"><ClientDetailPage /></FeatureRoute>} />
          <Route path="/sales-caller/records/:id" element={<AdminOnlyRoute><FeatureRoute featureKey="crm"><CallRecordPage /></FeatureRoute></AdminOnlyRoute>} />
          <Route path="/ai-company" element={<AdminOnlyRoute><AiCompanyPage /></AdminOnlyRoute>} />
          <Route path="/sales-caller" element={<AdminOnlyRoute><FeatureRoute featureKey="crm"><SalesCallerPage /></FeatureRoute></AdminOnlyRoute>} />
          <Route path="/support" element={<FeatureRoute featureKey="support"><SupportPage /></FeatureRoute>} />
          <Route path="/projects" element={<FeatureRoute featureKey="projects"><ProjectsPage /></FeatureRoute>} />
          <Route path="/projects/:id" element={<FeatureRoute featureKey="projects"><ProjectDetailPage /></FeatureRoute>} />
          <Route path="/finance" element={<NotSuperAdminRoute><FeatureRoute featureKey="finance"><FinancePage /></FeatureRoute></NotSuperAdminRoute>} />
          <Route path="/hr" element={<FeatureRoute featureKey="hr"><HrPage /></FeatureRoute>} />
          <Route path="/marketing" element={<FeatureRoute featureKey="marketing"><MarketingPage /></FeatureRoute>} />
          <Route path="/research" element={<FeatureRoute featureKey="research"><ResearchPage /></FeatureRoute>} />
          <Route path="/website" element={<FeatureRoute featureKey="website"><WebsitePage /></FeatureRoute>} />
          <Route path="/analytics" element={<NotSuperAdminRoute><FeatureRoute featureKey="analytics"><AnalyticsPage /></FeatureRoute></NotSuperAdminRoute>} />
          <Route path="/knowledge" element={<FeatureRoute featureKey="knowledge"><KnowledgePage /></FeatureRoute>} />
          <Route path="/documents" element={<FeatureRoute featureKey="documents"><DocumentsPage /></FeatureRoute>} />
          <Route path="/automation" element={<FeatureRoute featureKey="automation"><AutomationPage /></FeatureRoute>} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/trash" element={<AdminOnlyRoute><TrashPage /></AdminOnlyRoute>} />
          <Route path="/super-admin" element={<SuperAdminPage />} />
          <Route path="/organizations/:id" element={<OrganizationDetailPage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
