import React from 'react';
import { RoleGate } from '@/components/RoleGate';
import { DeleteAccountScreen } from '@/screens/deleteAccount';

export default function Page() {
  return <RoleGate roles={['student', 'parent', 'teacher', 'admin', 'guest']}><DeleteAccountScreen /></RoleGate>;
}
