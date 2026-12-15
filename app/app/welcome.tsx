// The app opens on Log in now (sign up and guest are on that page); old /welcome links go there.
import { Redirect } from 'expo-router';

export default function Welcome() {
  return <Redirect href="/login" />;
}
