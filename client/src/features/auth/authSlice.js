import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { apiClient } from '../../services/api.js';

export const fetchCurrentUser = createAsyncThunk(
  'auth/fetchCurrentUser',
  async (_, { rejectWithValue }) => {
    try {
      const response = await apiClient.get('/auth/me');
      return response.data.data.user;
    } catch (err) {
      return rejectWithValue(err.status === 401 ? null : err.message);
    }
  }
);

export const signupCustomer = createAsyncThunk(
  'auth/signupCustomer',
  async (payload, { rejectWithValue }) => {
    try {
      const response = await apiClient.post('/auth/signup', payload);
      return response.data.data.user;
    } catch (err) {
      return rejectWithValue(err);
    }
  }
);

export const loginUser = createAsyncThunk(
  'auth/loginUser',
  async (payload, { rejectWithValue }) => {
    try {
      const response = await apiClient.post('/auth/login', payload);
      return response.data.data.user;
    } catch (err) {
      return rejectWithValue(err);
    }
  }
);

export const loginAdmin = createAsyncThunk(
  'auth/loginAdmin',
  async (payload, { rejectWithValue }) => {
    try {
      const response = await apiClient.post('/auth/admin/login', payload);
      return response.data.data.user;
    } catch (err) {
      return rejectWithValue(err);
    }
  }
);

export const loginWithGoogle = createAsyncThunk(
  'auth/loginWithGoogle',
  async (credential, { rejectWithValue }) => {
    try {
      const response = await apiClient.post('/auth/google', { credential });
      return response.data.data.user;
    } catch (err) {
      return rejectWithValue(err);
    }
  }
);

export const logoutUser = createAsyncThunk('auth/logoutUser', async () => {
  await apiClient.post('/auth/logout').catch(() => {});
  return null;
});

export const updateProfile = createAsyncThunk(
  'auth/updateProfile',
  async (payload, { rejectWithValue }) => {
    try {
      const response = await apiClient.patch('/auth/me', payload);
      return response.data.data.user;
    } catch (err) {
      return rejectWithValue(err);
    }
  }
);

const initialState = {
  user: null,
  status: 'idle', // idle | loading | authenticated | unauthenticated
  submitting: false,
  error: null,
  hydrated: false,
};

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    clearAuthError(state) {
      state.error = null;
    },
    clearSession(state) {
      state.user = null;
      state.status = 'unauthenticated';
      state.hydrated = true;
    },
    setUser(state, action) {
      state.user = action.payload;
      state.status = action.payload ? 'authenticated' : 'unauthenticated';
      state.hydrated = true;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchCurrentUser.pending, (state) => {
        state.status = 'loading';
      })
      .addCase(fetchCurrentUser.fulfilled, (state, action) => {
        state.user = action.payload;
        state.status = 'authenticated';
        state.hydrated = true;
      })
      .addCase(fetchCurrentUser.rejected, (state) => {
        state.user = null;
        state.status = 'unauthenticated';
        state.hydrated = true;
      })
      .addCase(signupCustomer.pending, (state) => {
        state.submitting = true;
        state.error = null;
      })
      .addCase(signupCustomer.fulfilled, (state, action) => {
        state.submitting = false;
        state.user = action.payload;
        state.status = 'authenticated';
        state.hydrated = true;
      })
      .addCase(signupCustomer.rejected, (state, action) => {
        state.submitting = false;
        state.error = action.payload?.message || 'Unable to create account';
      })
      .addCase(loginUser.pending, (state) => {
        state.submitting = true;
        state.error = null;
      })
      .addCase(loginUser.fulfilled, (state, action) => {
        state.submitting = false;
        state.user = action.payload;
        state.status = 'authenticated';
        state.hydrated = true;
      })
      .addCase(loginUser.rejected, (state, action) => {
        state.submitting = false;
        state.error = action.payload?.message || 'Invalid credentials';
      })
      .addCase(loginAdmin.pending, (state) => {
        state.submitting = true;
        state.error = null;
      })
      .addCase(loginAdmin.fulfilled, (state, action) => {
        state.submitting = false;
        state.user = action.payload;
        state.status = 'authenticated';
        state.hydrated = true;
      })
      .addCase(loginAdmin.rejected, (state, action) => {
        state.submitting = false;
        state.error = action.payload?.message || 'Admin sign-in failed';
      })
      .addCase(loginWithGoogle.pending, (state) => {
        state.submitting = true;
        state.error = null;
      })
      .addCase(loginWithGoogle.fulfilled, (state, action) => {
        state.submitting = false;
        state.user = action.payload;
        state.status = 'authenticated';
        state.hydrated = true;
      })
      .addCase(loginWithGoogle.rejected, (state, action) => {
        state.submitting = false;
        state.error = action.payload?.message || 'Google sign-in failed';
      })
      .addCase(logoutUser.fulfilled, (state) => {
        state.user = null;
        state.status = 'unauthenticated';
        state.hydrated = true;
      })
      .addCase(updateProfile.pending, (state) => {
        state.submitting = true;
        state.error = null;
      })
      .addCase(updateProfile.fulfilled, (state, action) => {
        state.submitting = false;
        state.user = action.payload;
      })
      .addCase(updateProfile.rejected, (state, action) => {
        state.submitting = false;
        state.error = action.payload?.message || 'Unable to update profile';
      });
  },
});

export const { clearAuthError, clearSession, setUser } = authSlice.actions;
export default authSlice.reducer;
