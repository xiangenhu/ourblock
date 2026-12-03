import store from './store/gcs.js';
import {users} from './store/repo.js';
import {createStudioSessions} from './studioSessionCore.js';
import {validateStudioBinding,revokeStudioBinding} from './studioService.js';
export const {STUDIO_COOKIE,studioCookieOptions,issueStudioSession,attachStudioSession,revokeStudioSession,resolveStudioSession}=createStudioSessions({store,users,validateBinding:validateStudioBinding,revokeBinding:revokeStudioBinding});


