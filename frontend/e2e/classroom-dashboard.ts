// frontend/e2e/classroom-dashboard.ts verifies the same role content and
// account identity after password and local provider sign-in.
import { expect, type Page } from '@playwright/test';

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
  }
}
