import { Routes, Route, Navigate } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { ProtectedRoute } from '@/routes/ProtectedRoute';
import { LoginPage } from '@/pages/LoginPage';
import { RegisterPage } from '@/pages/RegisterPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { AiAssistantPage } from '@/pages/AiAssistantPage';
import { ClientsPage } from '@/pages/ClientsPage';
import { ProjectsPage } from '@/pages/ProjectsPage';
import { DocumentsPage } from '@/pages/DocumentsPage';
import { KnowledgePage } from '@/pages/KnowledgePage';
import { MarketingPage } from '@/pages/MarketingPage';
import { ResearchPage } from '@/pages/ResearchPage';
import { AutomationPage } from '@/pages/AutomationPage';
import { PlaceholderPage } from '@/pages/PlaceholderPage';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/ai-assistant" element={<AiAssistantPage />} />
          <Route path="/crm" element={<ClientsPage />} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/finance" element={<PlaceholderPage title="Finance" phase="Phase 4" />} />
          <Route path="/marketing" element={<MarketingPage />} />
          <Route path="/research" element={<ResearchPage />} />
          <Route path="/website" element={<PlaceholderPage title="Website Manager" phase="Phase 4" />} />
          <Route path="/analytics" element={<PlaceholderPage title="Analytics" phase="Phase 4" />} />
          <Route path="/knowledge" element={<KnowledgePage />} />
          <Route path="/documents" element={<DocumentsPage />} />
          <Route path="/automation" element={<AutomationPage />} />
          <Route path="/settings" element={<PlaceholderPage title="Settings" phase="Phase 1" />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
