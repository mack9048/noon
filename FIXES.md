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
- BUG-06: Currency picker shows names ("INR · Indian Rupee"), not a fee amount.
- BUG-34: Empty lessons show "Coming soon", are not numbered and cannot be opened.
- BUG-37: Image size hint shown once per class; abbreviations use 3 letters / initials (no duplicate "TH"); Delete already confirms.

## Not fixed / not verified
- BUG-38 (website Special Programmes cards): no such section exists in this repo's `website/` source; probably served from other content. Not touched.
- BUG-41 (game help modal): the help modal is not in this repo (probably inside uploaded game HTML). Close/X added to all app dialogs only.
- BUG-39 (student Back pressed twice), BUG-33 (lesson card overflow), BUG-36 (Madrasa subjects ↔ lessons), BUG-12 "Saving…" stuck state on every form, BUG-27 student profile join date display, remaining legacy `Modal`s without X: not done / not verified in a browser.
- Data cleanup script for the test data was NOT written or run (needs your approval first).
- Cleanup: `php artisan noon:cleanup-test-data` (dry run by default; --apply soft-deletes junk-named users, the rejected 'Arabic for Beginners' course, switches off test tenant 8XNJQ6; --guests also removes guests).
- PDF viewer: PDF.js inline viewer (zoom, page navigation, full screen, download) replaces the blank iframe; course-level free trial lessons now open without per-lesson Free Preview (player + file endpoint).

## Safwan's requests (Dec 13)
- Workbook PDFs: PDF.js inline viewer (zoom, page nav, full screen, download).
- Free trial: lessons inside the course's trial count open without per-lesson Free Preview (player and file endpoint).
- Admin: remove a student (soft delete), student/teacher photo upload, add/remove extra admins (Settings → System).
- Study tools: new "Activities" type for HTML tools (Writing Board, Scoreboard, Pick Wheel); stored privately, opened from a signed sandboxed link.
- Nooni button can be dragged; position remembered per device.
- Games: Share button (WhatsApp / system share); link noonlearn.com/g/<id> opens the game and signs people in as a guest.
- Live classes: date and time are now required (bulk "add N classes" goes weekly from the first date).
- Course player: lesson list narrower with a "Focus" toggle so the lesson takes the screen.
- Player: every video (incl. YouTube/Vimeo), PDF, HTML and image has a Full screen button; videos/images first fit the screen (video box follows the video's own shape, capped to the viewport height).
- Class-based access: students only see/open courses for their own class, board and syllabus (Course::visibleTo, enforced on list, detail, enroll, files); admins/teachers/super unchanged.
- Courses: students can filter by category (chips).
- Delete my account: POST /me/delete (password confirm; not super / last admin), screen /account/delete, linked from every role's settings (App Store rule 5.1.1(v)).
- Students inside a class see only 'Class N' and their lessons: board / syllabus / medium text hidden on course cards and course page (Safwan).
- Teacher 'Review work' no longer shows made-up students/scores: it opens Course management (real Student Work list).
- Removed dead 'coming soon' buttons found in a browser click-through: chat camera/menu/new-chat and empty Status/Calls tabs, Special Days, fake Campus life tiles, Switch student, teacher timetable/salary/test-time/quiet-hours/language, admin Subscription. Privacy policy now opens the website page. PDF first view fits the whole page.
- Student Active/Inactive (instead of Blocked) and a Removed-students recycle bin with Restore (admin → Students → Removed).
- Study tools: Slides and Forms removed; the super admin can add any new kind of tool (e.g. Writing board), HTML files allowed in every kind; custom kinds show as tiles for students.
- Shared game link: guests see a 'Get the app' bar (Play Store).

## Classroom structure (subjects → sections → chapters)
- Course items now have a `section` (textbook, workbook, audio, materials, test, activities, recordings) and a `folder` (Materials). Migration 003400.
- Student: course → My Classroom (subjects) → section tiles → chapters (done/current/locked); Materials grouped by folder.
- Builder: "Shows in" chips, folder field, PDF or HTML upload.

## Interactive HTML workbooks (send → mark → growth)
- Upload the school's review file (the one with the review bar) as a Workbook item. Noon reads the clean student workbook out of it, so students never receive the teacher's file.
- Student: opens the workbook inside Noon; "Save a copy" became "Send to teacher". The workbook resumes from their last/reviewed copy.
- Teacher: Student work → Workbooks → Review. The child's copy opens in the review file automatically; Save reviewed copy asks for marks, comment and redo.
- Marks are stored per student + lesson workbook (not per file), so deleting and re-uploading a workbook keeps all results. Shown in the student's Performance and in the admin's student profile → Academic.
- Backend: migration 003500, WorkbookController, Support/Workbook.php, test WorkbookTest. Needs server update 41.

## Classroom page rebuilt to the 3-screen design
- Classroom: name + class, Live Now/Join bar (or Continue with progress), MY SUBJECTS tiles (course subjects, madrasa subjects, Puzzle, Report).
- Subject: Live Class bar, Textbook, Workbook, Audio Book, Materials, Class Test, Activities, Recordings.
- Section: chapters done ✓ / current ▶ / locked 🔒 (open one after another); Materials by folder; workbook marks shown.

## Course folders (super admin Content)
- Content → Courses: "Add to folder" on each course card; folders show first as folder cards, open one to see its courses. Migration 003600 (courses.folder). Needs server update 42.
- Bottom menu: subject/section pages and the course player light up Classroom.

## Chapter-based course structure (Class → Subjects → Chapters → Contents)
- Classroom shows only the student's class subjects with a thin progress bar on each tile; extra tiles Games + Report; class-wide resources under "For the whole class".
- Subject page: progress ring + "X of Y learned · Z left", book-wide resource tiles (lessons flagged `resources`), chapter list — all chapters open (no lock), each with mini progress and pending-test chip.
- Chapter page (/courses/{id}/subject/{sid}/lesson/{lid}): progress strip, Take Exam banner, "Assessment pending" box, content rows.
- Builder: lesson switch "Subject resources (not a chapter)" → `course_lessons.resources` (migration 003700, server update 43).

## PDFs did not open anywhere (2026-12-14)
- Cause: the in-app PDF viewer loaded PDF.js from /pdfjs, but those files never reach the live Vercel site (404), so no PDF could be shown or downloaded.
- Fix: PdfViewer loads the same PDF.js 3.11.174 from cdnjs first (as the live room already does), with /pdfjs as fallback. The server side was fine (PDFs served as application/pdf).

## Course folders: full CRUD (2026-12-15)
- Content → Courses: "New folder" (name + pick courses), inside a folder: "Add courses", "Rename", "Delete folder" (courses are kept, they move back to the main list). Single-course "Add to folder / Move" sheet unchanged.
- API (super): POST/PUT/DELETE /super/course-folders. Server update 44.
- Fixed: leaving a folder set the URL param to "undefined" (now cleared with '').

## Activities (2026-12-15)
- New library like Games: super Content → Activities tab (+ Activity): HTML file (done in the app) and/or PDF (to print), subject, picture, which classes, live/draft. Tab chips: Published / Drafts / To check / Deleted.
- Students: Classroom row under Subjects → Activities · Study Tools · Games · Report. Activities list (To do / Waiting / Checked / Do it again). Activity page: the HTML runs with the Noon kit (✏️ pen, 8 colours, size, type words, eraser, undo, clear, ✋), "Send to teacher" (a finished copy: typed answers, colours, canvases and drawing kept, scripts removed), "Upload my work" (photo/PDF of paper), "Download PDF" / "Print / Save PDF".
- Teachers (Classes → Activities to check; admin More; super Content → Activities → To check): open the work, mark with the red pen, marks / out of, comment, voice note (recorded in the browser), Checked or Ask to redo. Photos open as a page the teacher can draw on.
- Which classes: games, study tools and activities can be limited to chosen classes (course_ids; empty = every class).
- Server: migration 003800, ActivityController, resources/kit/activity-kit.js (deploy zip must include resources/kit). Update 44.

## Madrasa Support retired; folders with a Recycle bin
- Madrasa Support (board / syllabus / class) is no longer offered: removed from the student record, admission form, course editor, Our Courses, the student start page, super More / Overview and Nooni shortcuts. Madrasa classes are now ordinary courses, grouped in course folders. Old data is kept.
- A course the student is enrolled in always shows, even if an older course still carries a board / class.
- Delete folder: the folder and all its courses go to the Recycle bin together (students cannot open them meanwhile). In the bin, open the folder → Restore folder (everything back as it was) or Delete folder for good.
- Delete for good (course, folder, game, resource) needs DELETE typed in; the server also checks `confirm=DELETE` for courses and folders.
- Computer: drag a course card onto a folder (or onto the folder chips / “No folder” bar that appears while dragging) to move it. Phone: the Move / Add to folder button.
- Phone / tablet: press and hold a course card (about half a second), then slide it onto a folder, or onto the folder bar that appears at the bottom, and let go. A normal swipe still scrolls.
- Folder pictures: open a folder → Add picture / Change picture / Remove picture (PNG/JPG/WebP, max 4 MB). Stored in `course_folders` (name, thumbnail_path); the picture follows a rename and is removed when the folder is deleted for good.

## Phone: page no longer slides sideways or bounces
- `public/index.html`: the page itself is fixed (`body { position: fixed; inset: 0 }`, `overscroll-behavior: none`), so only each screen's own list scrolls and the bottom menu stays put.
- Viewport `maximum-scale=1` and 16px text boxes on touch screens: iPhones zoomed into 15px text boxes and stayed zoomed, which made the page slide about.
- Checked ~95 phone screens (super, admin, teacher, student) at 360 and 390 px: nothing sticks out past the screen edge.

## Log in first; sign up with an institution code; change institution in Settings
- The app opens straight on Log in (old /welcome and /signup links go to Log in / the sign-up form). Log in has Sign up and Continue as guest.
- Sign-up form: optional "Institution code or name". The right code makes the new account a student there at once; picking from the list sends a join request the office approves. A wrong code keeps the new account and only retries the code.
- Student Settings → Institution → Change: new code moves the student at once (they leave the old institution's batches; courses and progress stay); picking from the list sends a request the new office approves. Staff and parents cannot use it.

## Brothers and sisters (several children on one phone / account)
- `users.family_id` (the first child's id). Sign-up with a number that already has an account → SMS code → "Add <name> as a new child" makes a new child account in the same family (the number stays on the first account); "No, log in to the existing account" keeps the old behaviour.
- Settings (student) / More (guest) → My family: every child in the family; tap to switch on this device; "Add a child" adds a brother or sister and opens their account. Institution students with the same parent account show as siblings too. Up to 12 children.
- API: GET/POST /auth/family, POST /auth/family/{id}/switch (only within the family).
