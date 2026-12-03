import { studioConfig as config } from './studioConfig.js';
import * as storage from './studioStore.js';
import { createStudioService } from './studioCore.js';
export const {principal,aiContext,hash,fault,callback,seal,unseal,proxy,begin,consume,saveReceipt,handoff,completeAI,saveGrant,grant,setMode,disconnect,access,settings,select,routing,personalCompletion,withAIContext}=createStudioService({config,storage});

