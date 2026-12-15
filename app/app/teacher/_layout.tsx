import React from 'react';
import { AppShell, NavItem } from '@/components/AppShell';
import { RoleGate } from '@/components/RoleGate';

// Home · Classes · Attendance · Chat · Tests · Profile (same as students: photo, details, log out)
const items: NavItem[] = [
  { href: '/teacher', label: 'Home', icon: 'home-outline' },
  { href: '/teacher/classes', label: 'Classes', icon: 'book-outline', match: ['/teacher/course', '/teacher/review', '/teacher/assess', '/teacher/activities'] },
  { href: '/teacher/attendance', label: 'Attendance', icon: 'calendar-outline' },
  { href: '/teacher/chat', label: 'Chat', icon: 'chatbubble-outline' },
  { href: '/teacher/tests', label: 'Tests', icon: 'clipboard-outline' },
  { href: '/teacher/profile', label: 'Profile', icon: 'person-outline', match: ['/teacher/settings', '/teacher/leave', '/teacher/meetings', '/teacher/shop'] },
];

export default function Layout() {
  return (
    <RoleGate roles={['teacher']}>
      <AppShell items={items} />
    </RoleGate>
  );
}
