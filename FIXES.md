# Fixes — Day 1 bug report

- BUG-13: New course form no longer prefilled with demo data; validation added (description, category, lessons, price).
- BUG-15/05/28: Typed passwords are used (no silent default); StrongPassword rule on server + client; generated passwords avoid look-alike characters.
- BUG-04/17/24: Name, phone and tenant-name validation (server rules + client); PhoneInput with country picker.
- BUG-16: Credentials card is role-aware (Teacher/Parent/Student).
- BUG-18: Teacher edit / block / remove endpoints (soft delete).
- BUG-20: Employee ID is per tenant (`employee_no`).
- BUG-22: Super admin can block/remove users, bulk-remove guests, delete tenant (typed code confirm; refused if paid fees).
- BUG-23/25/27: Age no longer prefilled, "Let's learn" typo, Join date field (`joined_on`).
- BUG-12/42: Native alert() replaced by toast/confirm dialogs with X, Esc, backdrop.
- BUG-29/30: Duplicate back buttons removed on Edit course / Edit game.
- BUG-31/32/35: One Content page (courses, games, tools) with Rejected filter; old routes redirect; lesson/item counts consistent.
- BUG-24: Login placeholder mentions admission no.

Not yet done / unverified: see final report.
- BUG-07: Ask Nooni button hidden on game/course players and create/edit forms.
- BUG-08: Back buttons added (Students directory, Tenant detail); `Header back` now works. Login logo already links home.
- BUG-09: "OVERDUE" label; neutral card when zero.
- BUG-10: Duplicate "Mark attendance" button removed from the empty attendance card.
- BUG-11: Sidebar highlights only the most specific matching item.
- BUG-14: Admin can withdraw/delete their own unpublished course (soft delete; published courses refused).
- BUG-19: Phone numbers display as "+91 97464 87506".
- BUG-21: Institution info → Settings (school tab), Settings → System tab.
- BUG-01/02/03/04: Tenant form has autocomplete off / new-password and client name validation.
- BUG-40: Course detail no longer shows hardcoded rating / hours / certificate / learning points; shows real description and item count.
- BUG-26: Guest rows show phone, age and join date; bulk removal available.
- Tests: tests/Feature/BugReportDay1Test.php.
