import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import LoginPage from '@/app/login/page';
import RegisterPage from '@/app/register/page';

const mockLogin = vi.fn();
const mockRegister = vi.fn();
const mockRefreshSession = vi.fn();

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    loading: false,
    authenticated: false,
    login: mockLogin,
    register: mockRegister,
    refreshSession: mockRefreshSession,
  }),
}));

vi.mock('@/context/ToastContext', () => ({
  useToast: () => ({
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  }),
}));

describe('Authentication pages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('submits login credentials and handles backend failure cleanly', async () => {
    mockLogin.mockRejectedValueOnce(new Error('Invalid email or password'));
    render(<LoginPage />);

    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'ops@exportmate.test' },
    });
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: 'StrongPass1!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith({
        email: 'ops@exportmate.test',
        password: 'StrongPass1!',
        rememberMe: true,
      });
      expect(screen.getByText('Invalid email or password')).toBeInTheDocument();
    });
  });

  it('validates password complexity and confirmation match on RegisterPage', async () => {
    render(<RegisterPage />);

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Test User' } });
    fireEvent.change(screen.getByLabelText(/Work Email/i), { target: { value: 'test@exportmate.test' } });
    fireEvent.change(screen.getByLabelText(/^Password$/i), { target: { value: 'weak' } });
    fireEvent.change(screen.getByLabelText(/Confirm Password/i), { target: { value: 'weak' } });
    fireEvent.click(screen.getByRole('button', { name: /Create Account/i }));

    expect(await screen.findByText(/Password must be 8\+ chars/i)).toBeInTheDocument();
    expect(mockRegister).not.toHaveBeenCalled();
  });
});
