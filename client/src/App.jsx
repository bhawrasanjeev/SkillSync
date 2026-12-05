import { Route, Routes } from 'react-router-dom';
import { PublicLayout } from './layouts/PublicLayout/PublicLayout.jsx';
import { StudentLayout } from './layouts/StudentLayout/StudentLayout.jsx';
import { AdminLayout } from './layouts/AdminLayout/AdminLayout.jsx';
import { AdminRoute, GuestOnlyRoute, ProtectedRoute } from './routes/RouteGuards.jsx';
import { LandingPage } from './pages/public/LandingPage.jsx';
import { LoginPage } from './pages/auth/LoginPage.jsx';
import { SignupPage } from './pages/auth/SignupPage.jsx';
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
          <Route
            path="/dashboard"
            element={
              <PlaceholderPage
                title="Student Dashboard"
                description="Enrolled career paths, progress percentages, and Continue Learning."
                checkpointNote="Scheduled for Phase 5 and Phase 8."
              />
            }
          />
          <Route
            path="/categories"
            element={
              <PlaceholderPage
                title="Explore Categories"
                description="Browse published IT career categories."
                checkpointNote="Scheduled for Phase 5."
              />
            }
          />
          <Route
            path="/categories/:slug"
            element={
              <PlaceholderPage
                title="Category Career Roles"
                description="Explore published career roles within this category."
                checkpointNote="Scheduled for Phase 5."
              />
            }
          />
          <Route
            path="/careers/:slug"
            element={
              <PlaceholderPage
                title="Career Overview"
                description="Role summary, beginner onboarding guidance, approximate duration, and enrollment."
                checkpointNote="Scheduled for Phase 5."
              />
            }
          />
          <Route
            path="/roadmaps/:careerSlug"
            element={
              <PlaceholderPage
                title="Career Roadmap"
                description="Predefined connected roadmap nodes, branches, and manual progress tracking."
                checkpointNote="Scheduled for Phase 6."
              />
            }
          />
          <Route
            path="/topics/:topicId"
            element={
              <PlaceholderPage
                title="Topic Learning"
                description="Canonical topic overview, video lectures, study materials, and reference links."
                checkpointNote="Scheduled for Phase 8."
              />
            }
          />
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
          <Route
            path="/admin"
            element={
              <PlaceholderPage
                title="Admin Overview"
                description="Manage curated topic resources, publication status, and interview preparation."
                checkpointNote="Scheduled for Phase 7."
              />
            }
          />
          <Route
            path="/admin/categories"
            element={
              <PlaceholderPage
                title="Admin Categories & Careers"
                description="Read-only browsing of categories and career roadmaps with publication controls."
                checkpointNote="Scheduled for Phase 7."
              />
            }
          />
          <Route
            path="/admin/topics"
            element={
              <PlaceholderPage
                title="Admin Topic Library"
                description="Browse shared canonical topics and manage videos, materials, and external links."
                checkpointNote="Scheduled for Phase 7."
              />
            }
          />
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
