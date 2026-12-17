import React, { useEffect, useRef, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DataProvider } from './context/DataContext';
import { LoginPortal } from './components/LoginPortal';
import { LayoutShell } from './components/LayoutShell';
import { DashboardView } from './components/DashboardView';
import { StudentRegistrationView } from './components/StudentRegistrationView';
import { RegistrationRecordsView } from './components/RegistrationRecordsView';
import { CourseFormView, CoursesView } from './components/CoursesViews';
import { AttendanceListView, AttendanceMarkView, AttendanceRecordsView } from './components/AttendanceViews';
import { PaymentFormView, PaymentListView, PaymentRecordsView, PaymentsOverviewView } from './components/PaymentsViews';
import { OutreachProgramView } from './components/OutreachProgramView';
import { PrintListView, ReportsView } from './components/ReportsAndPrintViews';
import { ActivityLogsView, BackupRestoreView, ProfileView, StaffManagementView } from './components/AdminAndStaffViews';
import { OfflineIndicator } from './components/PWAInstallButton';
import type { Course, ModuleId, StaffRole, Student } from './types/institute';

function AuthenticatedWorkspace() {
  const { firebaseUser, staffProfile, sharedGateMeta, authLoading, needsMemberSelection, canAccessModule } = useAuth();

  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [paymentStudentId, setPaymentStudentId] = useState<string | null>(null);
  const [paymentProgramType, setPaymentProgramType] = useState<'vocational' | 'outreach'>('vocational');
  const [preselectedStaffRole, setPreselectedStaffRole] = useState<StaffRole | null>(null);
  const didAutoRouteToSharedSetup = useRef(false);

  useEffect(() => {
    if (!staffProfile) {
      didAutoRouteToSharedSetup.current = false;
      return;
    }
    if (!canAccessModule(activeModule)) {
      setActiveModule('dashboard');
      return;
    }
    if (
      !didAutoRouteToSharedSetup.current &&
      !sharedGateMeta &&
      staffProfile.role === 'SuperAdmin' &&
      canAccessModule('staff-management')
    ) {
      didAutoRouteToSharedSetup.current = true;
      setActiveModule('staff-management');
    }
  }, [staffProfile, sharedGateMeta, activeModule, canAccessModule]);

  if (authLoading || !firebaseUser || !staffProfile || staffProfile.status !== 'Active' || needsMemberSelection) {
    return <LoginPortal />;
  }

  const navigateTo = (moduleId: ModuleId) => {
    if (!canAccessModule(moduleId)) {
      setActiveModule('dashboard');
      return;
    }
    if (moduleId !== 'student-registration') {
      setEditingStudent(null);
    }
    setActiveModule(moduleId);
  };

  return (
    <LayoutShell activeModule={activeModule} onNavigate={navigateTo}>
      {activeModule === 'dashboard' && (
        <DashboardView
          onNavigate={navigateTo}
          onAssignManagementRole={(targetRole) => {
            setPreselectedStaffRole(targetRole);
            setActiveModule('staff-management');
          }}
        />
      )}

      {activeModule === 'student-registration' && (
        <StudentRegistrationView
          editingStudent={editingStudent}
          onCancelEdit={() => setEditingStudent(null)}
          onNavigate={navigateTo}
          onSavedStudentForPayment={(stuId) => {
            setPaymentProgramType('vocational');
            setPaymentStudentId(stuId);
          }}
        />
      )}

      {activeModule === 'registration-records' && (
        <RegistrationRecordsView
          onEditStudent={(stu) => {
            setEditingStudent(stu);
            setActiveModule('student-registration');
          }}
          onNavigate={navigateTo}
          onSelectStudentForPayment={(stuId) => {
            setPaymentProgramType('vocational');
            setPaymentStudentId(stuId);
          }}
        />
      )}

      {activeModule === 'courses' && (
        <CoursesView
          onEditCourse={(course) => {
            setEditingCourse(course);
            setActiveModule('course-form');
          }}
          onNavigate={navigateTo}
        />
      )}

      {activeModule === 'course-form' && (
        <CourseFormView
          selectedCourse={editingCourse}
          onSelectCourse={(course) => setEditingCourse(course)}
          onNavigate={navigateTo}
        />
      )}

      {activeModule === 'attendance' && <AttendanceMarkView onNavigate={navigateTo} />}

      {activeModule === 'attendance-records' && <AttendanceRecordsView onNavigate={navigateTo} />}

      {activeModule === 'attendance-list' && <AttendanceListView />}

      {activeModule === 'payments' && (
        <PaymentsOverviewView
          onNavigate={navigateTo}
          onSelectStudentForPayment={(stuId, progType) => {
            setPaymentProgramType(progType);
            setPaymentStudentId(stuId);
          }}
        />
      )}

      {activeModule === 'payment-form' && (
        <PaymentFormView
          preselectedStudentId={paymentStudentId}
          preselectedProgramType={paymentProgramType}
          onNavigate={navigateTo}
        />
      )}

      {activeModule === 'payment-records' && <PaymentRecordsView onNavigate={navigateTo} />}

      {activeModule === 'payment-list' && <PaymentListView />}

      {activeModule === 'reports' && <ReportsView />}

      {activeModule === 'outreach' && (
        <OutreachProgramView
          onNavigate={navigateTo}
          onSelectOutreachForPayment={(outId) => {
            setPaymentProgramType('outreach');
            setPaymentStudentId(outId);
          }}
        />
      )}

      {activeModule === 'print-list' && <PrintListView />}

      {activeModule === 'staff-management' && (
        <StaffManagementView
          preselectedRole={preselectedStaffRole}
          onClearPreselectedRole={() => setPreselectedStaffRole(null)}
          onNavigateToDashboard={() => setActiveModule('dashboard')}
        />
      )}

      {activeModule === 'activity-logs' && <ActivityLogsView />}

      {activeModule === 'backup-restore' && <BackupRestoreView />}

      {activeModule === 'profile' && <ProfileView />}
    </LayoutShell>
  );
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected application error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h1 className="text-base font-bold text-slate-900">Mfumo umepata hitilafu ndogo</h1>
            <p className="text-xs text-slate-600 leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-[#820d14] text-white text-xs font-semibold rounded-lg hover:bg-red-900 cursor-pointer"
            >
              Reload / Fungua Upya
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <AuthProvider>
        <DataProvider>
          <AuthenticatedWorkspace />
          <OfflineIndicator />
        </DataProvider>
      </AuthProvider>
    </AppErrorBoundary>
  );
}
