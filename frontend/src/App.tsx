import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ToastProvider } from './context/ToastContext'
import { AuthProvider } from './context/AuthContext'
import { NotificationProvider } from './context/NotificationContext'
import { Navbar } from './components/Navbar/Navbar'
import { Footer } from './components/Footer/Footer'
import { ProtectedRoute } from './components/Common/ProtectedRoute'

import { LandingPage } from './pages/Landing/LandingPage'
import { ExplorePage } from './pages/Landing/ExplorePage'
import { LoginPage } from './pages/Auth/LoginPage'
import { RegisterPage } from './pages/Auth/RegisterPage'
import { ForgotPasswordPage } from './pages/Auth/ForgotPasswordPage'
import { ResetPasswordPage } from './pages/Auth/ResetPasswordPage'
import { InvitePage } from './pages/Auth/InvitePage'
import { DashboardPage } from './pages/Dashboard/DashboardPage'
import { OpinionsPage } from './pages/Opinions/OpinionsPage'
import { OpinionFeedPage } from './pages/OpinionFeed/OpinionFeedPage'
import { WeeklyThoughtPage } from './pages/WeeklyThought/WeeklyThoughtPage'
import { StoryTimePage } from './pages/StoryTime/StoryTimePage'
import { StoryReaderPage } from './pages/StoryTime/StoryReaderPage'
import { StoryEditorPage } from './pages/StoryEditor/StoryEditorPage'
import { PagesArchivePage } from './pages/Pages/PagesArchivePage'
import { PageEditorPage } from './pages/Pages/PageEditorPage'
import { PageViewerPage } from './pages/Pages/PageViewerPage'
import { FriendsPage } from './pages/Friends/FriendsPage'
import { SharedPage } from './pages/Shared/SharedPage'
import { NotificationsPage } from './pages/Notifications/NotificationsPage'
import { ProfilePage } from './pages/Profile/ProfilePage'
import { PrivacyPolicyPage } from './pages/Privacy/PrivacyPolicyPage'

export function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <NotificationProvider>
            <div className="min-h-screen flex flex-col">
              <Navbar />
              <main className="flex-1">
                <Routes>
                  {/* Public */}
                  <Route path="/" element={<LandingPage />} />
                  <Route path="/explore" element={<ExplorePage />} />
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/register" element={<RegisterPage />} />
                  <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                  <Route path="/reset-password" element={<ResetPasswordPage />} />
                  <Route path="/invite/:token" element={<InvitePage />} />
                  <Route path="/privacy" element={<PrivacyPolicyPage />} />

                  {/* Authenticated Personal Space */}
                  <Route
                    path="/dashboard"
                    element={
                      <ProtectedRoute>
                        <DashboardPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/opinions"
                    element={
                      <ProtectedRoute>
                        <OpinionsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/opinions/feed"
                    element={
                      <ProtectedRoute>
                        <OpinionFeedPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/weekly-thought"
                    element={
                      <ProtectedRoute>
                        <WeeklyThoughtPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/stories"
                    element={
                      <ProtectedRoute>
                        <StoryTimePage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/stories/:storyId"
                    element={
                      <ProtectedRoute>
                        <StoryReaderPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/stories/:storyId/edit"
                    element={
                      <ProtectedRoute>
                        <StoryEditorPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/pages"
                    element={
                      <ProtectedRoute>
                        <PagesArchivePage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/pages/new"
                    element={
                      <ProtectedRoute>
                        <PageEditorPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/pages/:pageId"
                    element={
                      <ProtectedRoute>
                        <PageViewerPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/pages/:pageId/edit"
                    element={
                      <ProtectedRoute>
                        <PageEditorPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/friends"
                    element={
                      <ProtectedRoute>
                        <FriendsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/shared"
                    element={
                      <ProtectedRoute>
                        <SharedPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/notifications"
                    element={
                      <ProtectedRoute>
                        <NotificationsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/profile"
                    element={
                      <ProtectedRoute>
                        <ProfilePage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/u/:username"
                    element={
                      <ProtectedRoute>
                        <ProfilePage />
                      </ProtectedRoute>
                    }
                  />

                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </main>
              <Footer />
            </div>
          </NotificationProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}

export default App
