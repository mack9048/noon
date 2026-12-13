import { Redirect } from 'expo-router';

// One content list: Content has Courses, Games and Resources.
export default function Page() {
  return <Redirect href="/super/content?tab=resources" />;
}
