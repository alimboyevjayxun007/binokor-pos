import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { useAuth } from '@/features/auth/auth.store';
import { RequireRole } from './guards';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<div>LOGIN PAGE</div>} />
        <Route path="/superadmin" element={<RequireRole roles={['SUPERADMIN']}><div>PANEL</div></RequireRole>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => useAuth.setState({ user: null, initialized: true }));

describe('RequireRole', () => {
  it('sends a guest to the login page instead of a dead "no access" screen', () => {
    renderAt('/superadmin');
    expect(screen.getByText('LOGIN PAGE')).toBeInTheDocument();
  });

  it('still shows "no access" to a signed-in user with the wrong role', () => {
    useAuth.setState({ user: { id: 1, full_name: 'A', email: 'a@b.uz', role: 'SOTUVCHI', phone: null, is_active: true, created_at: '', updated_at: '' } });
    renderAt('/superadmin');
    expect(screen.getByText("Ruxsat yo'q")).toBeInTheDocument();
  });

  it('opens the page for the right role', () => {
    useAuth.setState({ user: { id: 1, full_name: 'A', email: 'a@b.uz', role: 'SUPERADMIN', phone: null, is_active: true, created_at: '', updated_at: '' } });
    renderAt('/superadmin');
    expect(screen.getByText('PANEL')).toBeInTheDocument();
  });
});
