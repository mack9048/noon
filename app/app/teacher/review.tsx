import { Redirect } from 'expo-router';

// Real student work (finished worksheets) is reviewed in Course management → Student Work.
export default function TeacherReview() {
  return <Redirect href="/teacher/manage" />;
}
