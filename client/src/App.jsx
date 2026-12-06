import { Route, Routes } from 'react-router-dom';
import { PublicLayout } from './layouts/PublicLayout/PublicLayout.jsx';
import { StudentLayout } from './layouts/StudentLayout/StudentLayout.jsx';
import { AdminLayout } from './layouts/AdminLayout/AdminLayout.jsx';
import { AdminRoute, GuestOnlyRoute, ProtectedRoute } from './routes/RouteGuards.jsx';
import { LandingPage } from './pages/public/LandingPage.jsx';
import { LoginPage } from './pages/auth/LoginPage.jsx';
import { SignupPage } from './pages/auth/SignupPage.jsx';
import { CategoriesPage } from './pages/student/CategoriesPage.jsx';
import { CategoryCareersPage } from './pages/student/CategoryCareersPage.jsx';
import { CareerOverviewPage } from './pages/student/CareerOverviewPage.jsx';
import { DashboardPage } from './pages/student/DashboardPage.jsx';
import { RoadmapPage } from './pages/student/RoadmapPage.jsx';
import { TopicPage } from './pages/student/TopicPage.jsx';
import { AdminOverviewPage } from './pages/admin/AdminOverviewPage.jsx';
import { AdminCategoriesPage } from './pages/admin/AdminCategoriesPage.jsx';
import { AdminTopicsPage } from './pages/admin/AdminTopicsPage.jsx';
import { AdminTopicResourcesPage } from './pages/admin/AdminTopicResourcesPage.jsx';
import { PlaceholderPage } from './pages/PlaceholderPage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';

export function App() {
  return (
    <Routes>
      {/* Public routes */}
      <Route element={<PublicLayout />}>
        <Route path="/" element={<LandingPage />} />

        <Route element={<GuestOnlyRoute />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Route>

      {/* Protected student routes */}
      <Route element={<ProtectedRoute />}>
        <Route element={<StudentLayout />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/categories" element={<CategoriesPage />} />
          <Route path="/categories/:slug" element={<CategoryCareersPage />} />
          <Route path="/careers/:slug" element={<CareerOverviewPage />} />
          <Route path="/roadmaps/:careerSlug" element={<RoadmapPage />} />
          <Route path="/topics/:topicId" element={<TopicPage />} />
          <Route
            path="/interview/:careerSlug"
            element={
              <PlaceholderPage
                title="Interview Preparation"
                description="Career-specific MCQs and study Q&A."
                checkpointNote="Scheduled for Phase 9."
              />
            }
          />
        </Route>
      </Route>

      {/* Protected admin routes */}
      <Route element={<AdminRoute />}>
        <Route element={<AdminLayout />}>
          <Route path="/admin" element={<AdminOverviewPage />} />
          <Route path="/admin/categories" element={<AdminCategoriesPage />} />
          <Route path="/admin/topics" element={<AdminTopicsPage />} />
          <Route path="/admin/topics/:topicId" element={<AdminTopicResourcesPage />} />
          <Route
            path="/admin/interview"
            element={
              <PlaceholderPage
                title="Admin Interview Preparation"
                description="Create and manage career-level MCQs and study Q&A."
                checkpointNote="Scheduled for Phase 9."
              />
            }
          />
        </Route>
      </Route>
    </Routes>
  );
}

export default App;
