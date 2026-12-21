import type { ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { AuthProvider, useAuth } from "./auth/AuthProvider";
import { Layout } from "./components/Layout";
import { Login } from "./pages/Login";
import { Home } from "./pages/Home";
import { CoursePage } from "./pages/CoursePage";
import { MaterialViewer } from "./pages/MaterialViewer";
import { AdminHome } from "./pages/admin/AdminHome";
import { AdminMaterials } from "./pages/admin/AdminMaterials";
import { AdminRoster } from "./pages/admin/AdminRoster";
import { AdminStaff } from "./pages/admin/AdminStaff";
import { AdminAssignments } from "./pages/admin/AdminAssignments";
import { AssignmentBuilder } from "./pages/admin/AssignmentBuilder";
import { AccessCodePage } from "./pages/admin/AccessCodePage";
import { AssignmentPage } from "./pages/AssignmentPage";
import { GradingPage } from "./pages/admin/GradingPage";
import { ChatExplorer } from "./pages/admin/ChatExplorer";
import { StudentsPage } from "./pages/admin/StudentsPage";
import { ExportsPage } from "./pages/admin/ExportsPage";
import { AuditLogPage } from "./pages/admin/AuditLogPage";
import { AiModelsPage } from "./pages/admin/AiModelsPage";
import { ExperimentsPage } from "./pages/admin/ExperimentsPage";
import type { Power } from "@platform/shared";
import { Skeleton } from "./components/Skeleton";

function RequireAuth({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth();
  if (loading) return <div className="mx-auto max-w-3xl p-10"><Skeleton lines={3} /></div>;
  return session ? <>{children}</> : <Navigate to="/login" replace />;
}

function RequireStaff({ children, power }: { children: ReactNode; power?: Power }) {
  const { session, can } = useAuth();
  const staff = session?.role === "admin" || session?.role === "ta";
  if (!staff || (power && !can(power))) return <p className="text-sm text-slate-600">You do not have access to this page.</p>;
  return <>{children}</>;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<RequireAuth><Layout /></RequireAuth>}>
            <Route index element={<Home />} />
            <Route path="courses/:courseId" element={<CoursePage />} />
            <Route path="courses/:courseId/materials/:materialId" element={<MaterialViewer />} />
            <Route path="courses/:courseId/assignments/:asgId" element={<AssignmentPage />} />
            <Route path="admin" element={<RequireStaff><AdminHome /></RequireStaff>} />
            <Route path="admin/staff" element={<RequireStaff power="manage_powers"><AdminStaff /></RequireStaff>} />
            <Route path="admin/courses/:courseId/materials" element={<RequireStaff power="publish_materials"><AdminMaterials /></RequireStaff>} />
            <Route path="admin/courses/:courseId/assignments" element={<RequireStaff power="edit_assignments"><AdminAssignments /></RequireStaff>} />
            <Route path="admin/courses/:courseId/assignments/:asgId" element={<RequireStaff power="edit_assignments"><AssignmentBuilder /></RequireStaff>} />
            <Route path="admin/courses/:courseId/assignments/:asgId/code" element={<RequireStaff power="edit_assignments"><AccessCodePage /></RequireStaff>} />
            <Route path="admin/courses/:courseId/assignments/:asgId/grading" element={<RequireStaff power="grade"><GradingPage /></RequireStaff>} />
            <Route path="admin/courses/:courseId/chats" element={<RequireStaff power="view_chats"><ChatExplorer /></RequireStaff>} />
            <Route path="admin/courses/:courseId/students" element={<RequireStaff><StudentsPage /></RequireStaff>} />
            <Route path="admin/courses/:courseId/exports" element={<RequireStaff power="export"><ExportsPage /></RequireStaff>} />
            <Route path="admin/courses/:courseId/experiments" element={<RequireStaff power="manage_experiments"><ExperimentsPage /></RequireStaff>} />
            <Route path="admin/ai-models" element={<RequireStaff power="manage_admins"><AiModelsPage /></RequireStaff>} />
            <Route path="admin/audit" element={<RequireStaff power="manage_admins"><AuditLogPage /></RequireStaff>} />
            <Route path="admin/courses/:courseId/roster" element={<RequireStaff power="manage_roster"><AdminRoster /></RequireStaff>} />
            <Route path="*" element={<p className="text-sm text-slate-600">Page not found.</p>} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
