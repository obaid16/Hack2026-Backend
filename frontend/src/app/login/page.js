import LoginClient from '@/components/auth/LoginClient';
import { isDemoModeEnabled } from '@/lib/serverAuth';

export default function LoginPage() {
  return <LoginClient demoEnabled={isDemoModeEnabled()} />;
}
