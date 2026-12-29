import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { apiClient } from '../../services/api.js';

export const fetchPlatformOverview = createAsyncThunk(
  'platform/fetchOverview',
  async (_, { rejectWithValue }) => {
    try {
      const response = await apiClient.get('/meta/overview');
      return response.data.data;
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

const initialState = {
  status: 'idle',
  error: null,
  databaseConnected: false,
  dataSource: 'unknown',
  stats: {
    livePoolCount: 0,
    verifiedSavingsPaise: 0,
    categoryCounts: {},
  },
  categories: [],
  extensibleCategories: [],
};

const platformSlice = createSlice({
  name: 'platform',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchPlatformOverview.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(fetchPlatformOverview.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.databaseConnected = Boolean(action.payload.databaseConnected);
        state.dataSource = action.payload.dataSource;
        state.stats = action.payload.stats ?? initialState.stats;
        state.categories = action.payload.categories ?? [];
        state.extensibleCategories = action.payload.extensibleCategories ?? [];
      })
      .addCase(fetchPlatformOverview.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.payload || 'Unable to load live platform overview';
      });
  },
});

export default platformSlice.reducer;
