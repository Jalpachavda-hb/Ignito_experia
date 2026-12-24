import { createFileRoute, redirect } from '@tanstack/react-router'
import { AuthenticatedLayout } from '@/components/layout/authenticated-layout'
import { useAuthStore } from '@/stores/auth-store'
import { toast } from 'sonner'
import { hasPermission } from '@/lib/permissions'

const pathPermissions: Record<string, string> = {
  '/users': 'USER_MANAGEMENT',
  '/labs': 'LAB_MANAGEMENT',
  '/programs': 'PROGRAM_MANAGEMENT',
  '/courses': 'PROGRAM_MANAGEMENT',
  '/semesters': 'SEMESTER_MANAGEMENT',
  '/credits': 'CREDIT_MANAGEMENT',
  '/reports': 'REPORTS',
  '/settings': 'SETTINGS',
  '/sessions': 'SESSION_MONITORING',
  '/audit-logs': 'SETTINGS',
  '/transactions': 'CREDIT_MANAGEMENT',
  '/chemistry-review': 'LAB_MANAGEMENT'
}

export const Route = createFileRoute('/_authenticated')({
  beforeLoad: async ({ location }) => {
    let { accessToken, user } = useAuthStore.getState().auth

    // If user token is expired, clear user state
    if (user && user.exp && user.exp < Date.now()) {
      useAuthStore.getState().auth.reset()
      user = null
      accessToken = ''
    }

    // If we have an access token but no user (page refresh), try to restore the user state before deciding to redirect.
    if (accessToken && !user) {
      try {
        const { apiRequest } = await import('@/lib/apiClient')
        const data = await apiRequest('/auth/me', { auth: true })
        if (data?.user) {
          useAuthStore.getState().auth.setUser({
            ...data.user,
            userId: data.user.id || data.user.userId,
            fullName: data.user.fullName || data.user.name,
            exp: Date.now() + 24 * 60 * 60 * 1000,
          })
          user = useAuthStore.getState().auth.user
        } else {
          useAuthStore.getState().auth.reset()
          user = null
          accessToken = ''
        }
      } catch (err) {
        useAuthStore.getState().auth.reset()
        user = null
        accessToken = ''
      }
    }

    if (!accessToken || !user) {
      const slug = new URLSearchParams(window.location.search).get('slug') || undefined
      throw redirect({
        to: '/sign-in',
        search: {
          redirect: location.pathname,
          ...(slug ? { slug } : {}),
        },
      })
    }

    const userRole = (user.role || '').toLowerCase();
    const isStudent = userRole === 'student';
    const path = location.pathname;

    const isStudentPath = path.startsWith('/student');
    const isComputePath = path.startsWith('/admin/compute');

    if (isStudent) {
      if (path === '/') {
        throw redirect({ to: '/student/dashboard' })
      }
      if (!isStudentPath && !isComputePath && path !== '/403' && path !== '/404') {
        toast.error('Access Denied: You do not have permission to view that page.')
        throw redirect({ to: '/student/dashboard' })
      }
    } else {
      if (isStudentPath) {
        toast.error('Access Denied: You do not have permission to view that page.')
        throw redirect({ to: '/' })
      }

      // Dynamic permission guard for admin / faculty paths
      const matchedPrefix = Object.keys(pathPermissions).find(
        (prefix) => path === prefix || path.startsWith(prefix + '/')
      )

      if (matchedPrefix) {
        const requiredModule = pathPermissions[matchedPrefix]
        if (!hasPermission(requiredModule, 'read')) {
          toast.error('Access Denied: You do not have permission to view that page.')
          throw redirect({ to: '/403' })
        }
      }
    }
  },
  component: AuthenticatedLayout,
})

