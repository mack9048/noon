// Sign up goes straight to the free sign-up form (the old "choose how to join" page is gone).
import { Redirect } from 'expo-router';

export default function SignUp() {
  return <Redirect href="/join" />;
}
