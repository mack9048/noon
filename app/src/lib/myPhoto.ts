// Set or remove your own profile picture (any role). It then shows on your profile, the menu and in lists.
import { api, ApiError } from './api';
import { appendFile, pickImage } from './pickImage';
import { confirmBox, say } from './dialog';

export async function changeMyPhoto(hasPhoto: boolean, refresh: () => Promise<void>) {
  try {
    if (hasPhoto && await confirmBox('Remove your photo? Tap No to choose a new one instead.', { yes: 'Remove photo', danger: true })) {
      await api.post('/auth/photo', { remove: true });
      await refresh(); say('Photo removed.'); return;
    }
    const file = await pickImage(4);
    if (!file) return;
    const fd = new FormData();
    appendFile(fd, 'photo', file);
    await api.post('/auth/photo', fd);
    await refresh(); say('Photo saved.');
  } catch (e) {
    say(e instanceof ApiError ? e.friendly : e instanceof Error ? e.message : 'Could not save the photo.', 'error');
  }
}
