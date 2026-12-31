// frontend/e2e/classroom-dashboard.ts verifies the same role content and
// account identity after password and local provider sign-in.
import { expect, type Page } from '@playwright/test';

export type WorkspaceItem = { label: string; path: string; badgeSource: string | null };

// Independent of /me. The seeded workspaces share labels but have different
// destinations. A correct redirect must not conceal a foreign menu.
const destinations = {
  student: {
    Dashboard: 'dashboard', Assignments: 'assignments', 'NCE Path': 'nce',
    Grades: 'grades', Notifications: 'notifications', Profile: 'profile',
  },
  teacher: {
    Dashboard: 'dashboard', Courses: 'courses', Assignments: 'assignments',
    Submissions: 'submissions', Notifications: 'notifications', 'NCE Lessons': 'nce-lessons',
    Rubrics: 'rubrics', Analytics: 'analytics', Profile: 'profile',
  },
  admin: {
    Dashboard: 'dashboard', Users: 'users', Courses: 'courses', Enrollments: 'enrollments',
    'Audit Logs': 'logs', Content: 'content', Settings: 'settings', Profile: 'profile', Analytics: 'analytics',
  },
};

export function checkDestinations(
  role: keyof typeof destinations,
  items: (WorkspaceItem & { children: unknown[] })[],
) {
  const expected = Object.entries(destinations[role]).map(([label, suffix]) => ({
    label, path: '/' + role + '/' + suffix,
  }));
  expect(items).toHaveLength(expected.length);
  expect(items.map(({ label, path }) => ({ label, path }))).toEqual(expect.arrayContaining(expected));
  for (const item of items) expect(item.children).toEqual([]);
  return items.map(({ label, path, badgeSource }) => ({ label, path, badgeSource }));
}

export async function checkWorkspaceLinks(page: Page, items: WorkspaceItem[]) {
  const rows = page.locator('nav[aria-label="Workspace"] button[data-navigation-path]');
  await expect(rows).toHaveCount(items.length);
  for (const item of items) {
    const entry = page.locator('nav[aria-label="Workspace"] button[data-navigation-path="' + item.path + '"]');
    await expect(entry.locator('.truncate')).toHaveText(item.label);
  }
}

export async function checkDashboard(
  page: Page,
  user: { fullName: string; role: 'student' | 'teacher' | 'admin' },
) {
  const identity = page.locator('header button:has([data-slot="avatar"]) > div');
  await expect(identity.getByText(user.fullName, { exact: true })).toBeVisible();
  await expect(identity.getByText(user.role, { exact: true })).toBeVisible();

  const { role } = user;
  const marker = { student: 'Overall Progress', teacher: 'Recent Submissions', admin: 'Notification deliveries' };
  await expect(page.getByRole('heading', {
    name: role === 'admin' ? 'Admin Dashboard' : 'Dashboard', exact: true,
  })).toBeVisible();
  await expect(page.getByText(marker[role], { exact: true }).first()).toBeVisible();
  if (role === 'admin') {
    await expect(page.getByRole('button', { name: 'Refresh', exact: true }).first()).toBeEnabled();
    await expect(page.getByText('Unable to load dashboard data.')).toHaveCount(0);
    // The delivery panel loads independently from the dashboard summary.
    const refresh = page.getByRole('button', { name: 'Refresh deliveries', exact: true });
    await expect(refresh).toBeEnabled();
    const empty = page.getByText('No notification deliveries.', { exact: true });
    const rows = page.getByRole('button', { name: 'Resend delivery', exact: true });
    await expect(empty.or(rows).first()).toBeVisible();
    await expect(page.getByText('Unable to load deliveries. Refresh to retry.')).toHaveCount(0);
  }
}
