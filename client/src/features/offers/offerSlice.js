import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { apiClient } from '../../services/api.js';

export const fetchAdminOffers = createAsyncThunk(
  'offers/fetchAdminOffers',
  async (params = {}, { rejectWithValue }) => {
    try {
      const res = await apiClient.get('/offers/admin/all', { params });
      return res.data.data;
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const verifyOfferAction = createAsyncThunk(
  'offers/verifyOffer',
  async ({ id, status, note = '' }, { rejectWithValue }) => {
    try {
      const res = await apiClient.patch(`/offers/${id}/verify`, { status, note });
      return res.data.data.offer;
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

export const createOfferAction = createAsyncThunk(
  'offers/createOffer',
  async (payload, { rejectWithValue }) => {
    try {
      const res = await apiClient.post('/offers', payload);
      return res.data.data.offer;
    } catch (err) {
      return rejectWithValue(err.message);
    }
  }
);

const initialState = {
  items: [],
  pagination: { page: 1, limit: 12, total: 0, totalPages: 1 },
  status: 'idle',
  error: null,
};

const offerSlice = createSlice({
  name: 'offers',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchAdminOffers.pending, (state) => {
        state.status = 'loading';
        state.error = null;
      })
      .addCase(fetchAdminOffers.fulfilled, (state, action) => {
        state.status = 'succeeded';
        state.items = action.payload.offers || [];
        state.pagination = action.payload.pagination || initialState.pagination;
      })
      .addCase(fetchAdminOffers.rejected, (state, action) => {
        state.status = 'failed';
        state.error = action.payload || 'Unable to load offers';
      })
      .addCase(verifyOfferAction.fulfilled, (state, action) => {
        const updated = action.payload;
        const idx = state.items.findIndex((o) => o._id === updated._id);
        if (idx !== -1) state.items[idx] = updated;
      })
      .addCase(createOfferAction.fulfilled, (state, action) => {
        state.items.unshift(action.payload);
      });
  },
});

export default offerSlice.reducer;
