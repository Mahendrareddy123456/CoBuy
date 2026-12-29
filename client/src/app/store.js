import { configureStore } from '@reduxjs/toolkit';
import uiReducer from '../features/ui/uiSlice.js';
import platformReducer from '../features/platform/platformSlice.js';
import authReducer, { clearSession } from '../features/auth/authSlice.js';
import catalogReducer from '../features/catalog/catalogSlice.js';
import offerReducer from '../features/offers/offerSlice.js';
import poolReducer from '../features/pools/poolSlice.js';
import { registerSessionExpiredHandler } from '../services/api.js';

export const store = configureStore({
  reducer: {
    ui: uiReducer,
    platform: platformReducer,
    auth: authReducer,
    catalog: catalogReducer,
    offers: offerReducer,
    pools: poolReducer,
  },
});

registerSessionExpiredHandler(() => {
  store.dispatch(clearSession());
});
